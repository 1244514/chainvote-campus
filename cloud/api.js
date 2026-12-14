import {getAddress,ZeroAddress,verifyMessage} from 'ethers';
import {compactKeystore,normalizeUsername} from '../src/account-format.js';
import {readContract,contractAddress,scope} from './authority.js';

const site='https://chainvote-campus-2026.pages.dev';
const encode=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const random=size=>hex(crypto.getRandomValues(new Uint8Array(size)));
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',encode.encode(value)));
const respond=(status,obj)=>Response.json(obj,{status,headers:{'cache-control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
class ApiError extends Error {constructor(status,message){super(message);this.status=status;}}
function fail(status,message){throw new ApiError(status,message);}
function text(value,max,required=false){
  if(typeof value!=='string'||(required&&!value.trim())||[...value.trim()].length>max||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value))
    fail(400,'请检查必填信息、长度和字符');
  return value.trim();
}
function address(input){
  try{const a=getAddress(input);if(a!==ZeroAddress)return a.toLowerCase();}catch{}
  fail(400,'请填写有效钱包地址');
}
async function bodyOf(req){
  if(!req.body)return {};
  if(Number(req.headers.get('Content-Length'))>8192)fail(413,'请求过大');
  const reader=req.body.getReader(),bytes=new Uint8Array(8192);
  let size=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    if(size+value.length>8192){await reader.cancel();fail(413,'请求过大');}
    bytes.set(value,size);size+=value.length;
  }
  try{
    const result=JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)));
    if(result&&typeof result==='object'&&!Array.isArray(result))return result;
  }catch{}
  fail(400,'请求格式无效');
}
async function rateLimit(db,key,max){
  const now=Date.now(),bucket=await hash(key);
  const row=await db.prepare(`INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET
    hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END,
    expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING hits`)
    .bind(bucket,now+60000,now,now).first();
  if(row.hits>max)fail(429,'请求过于频繁，请稍后再试');
}

// PBKDF2 is run in the browser, including the original random database
// salt. D1 stores a one-way digest, not a replayable login credential.
async function account({db,body,ip,session,valid}){
  let username;
  try{username=normalizeUsername(body.username);}catch(e){fail(400,e.message);}
  const find=()=>db.prepare('SELECT * FROM wallet_accounts WHERE username=?').bind(username).first();
  if(!session&&body.action==='account-salt'){
    const row=await find();
    return {salt:row?.salt??random(24),version:2};
  }
  if(!session)await rateLimit(db,'login:'+ip+':'+username,8);
  if(!/^0x[a-f0-9]{64}$/.test(body.proof)||typeof body.proof!=='string')
    fail(400,'请刷新页面后重新登录');
  const verifier=await hash('chainvote/v2/'+body.proof);
  if(!session){
    const row=await find();
    const equal=crypto.subtle.timingSafeEqual(encode.encode(verifier),encode.encode(row?.verifier??'0'.repeat(64)));
    if(!equal||!row)fail(403,'用户名或密码不正确');
    return {username,address:row.address,keystore:JSON.parse(row.keystore)};
  }
  if(!/^[a-f0-9]{48}$/.test(body.salt)||typeof body.salt!=='string')fail(400,'注册参数错误');
  let stored;
  try{stored=compactKeystore(body.keystore);}catch{fail(400,'钱包数据格式无效');}
  if(stored.address.toLowerCase()!==session)fail(403,'钱包地址不匹配');
  await valid();
  const saved=await db.prepare('INSERT OR IGNORE INTO wallet_accounts VALUES(?,?,?,?,?,?)')
    .bind(username,session,body.salt,verifier,JSON.stringify(stored.keystore),Date.now()).run();
  if(saved.meta.changes!==1)fail(409,'用户名已注册或钱包已绑定，请登录或更换用户名');
  return {username,address:session};
}
async function authorization({db,body,ip,path}){
  const now=Date.now();
  if(path==='/api/auth/challenge'){
    if(['unlock-account','account-salt'].includes(body.action))return account({db,body,ip});
    const owner=address(body.address),nonce=random(24),expires=now+300000;
    const message=`ChainVote wallet profile sign-in\nOrigin: ${site}\nAddress: ${owner}\nNonce: ${nonce}\nExpires: ${new Date(expires).toISOString()}\nThis signature does not cast a vote or grant election eligibility.`;
    await db.batch(['challenges','sessions','limits'].map(table=>db.prepare(
      'DELETE FROM '+table+' WHERE '+(table==='limits'?'expires':'expires_at')+'<=?').bind(now))
      .concat(db.prepare('INSERT INTO challenges VALUES(?,?,?,?,?)').bind(nonce,owner,message,expires,site)));
    return {nonce,message};
  }
  if(!/^[a-f0-9]{48}$/.test(body.nonce)||typeof body.signature!=='string')fail(401,'登录验证无效');
  const row=await db.prepare('SELECT * FROM challenges WHERE nonce=? AND expires_at>? AND origin=?').bind(body.nonce,now,site).first();
  if(!row)fail(401,'登录验证已过期');
  let recovered;
  try{recovered=verifyMessage(row.message,body.signature).toLowerCase();}catch{}
  if(recovered!==row.address)fail(401,'签名不匹配');
  const token=random(32),digest=await hash(token);
  // A competing verification must not create another session for this nonce.
  const [insert]=await db.batch([
    db.prepare('INSERT INTO sessions SELECT ?,address,?,origin FROM challenges WHERE nonce=? AND origin=? AND expires_at>?')
      .bind(digest,now+3600000,body.nonce,site,Date.now()),
    db.prepare('DELETE FROM challenges WHERE nonce=?').bind(body.nonce)
  ]);
  if(insert.meta.changes!==1)fail(401,'登录验证已使用');
  return {token,address:row.address};
}

async function roster({db,session,valid,chain,election,method,member,query,body}){
  const admin=(await chain('admin')).toLowerCase();
  if(admin!==session&&!await chain('organizers',session)&&
    (!election||(await chain('getElection',election)).organizer.toLowerCase()!==session))fail(403,'无名册管理权限');
  await valid();
  const fields='id,name,group_name AS "group",address,version,updated_at AS updatedAt';
  if(method==='GET'){
    const {results}=await db.prepare('SELECT '+fields+' FROM roster_people WHERE owner=? ORDER BY group_name,name,id').bind(session).all();
    return {owner:session,authority:{chainId:71,contract:contractAddress},people:results.map(p=>({...p,address:getAddress(p.address)}))};
  }
  if(method==='DELETE'){
    const deleted=await db.prepare('DELETE FROM roster_people WHERE owner=? AND id=? AND version=?')
      .bind(session,member,Number(query.get('version'))).run();
    if(!deleted.meta.changes)fail(409,'名册已变化，请刷新');
    return {ok:true};
  }
  const args=[text(body.name,40,true),text(body.group??'',60),address(body.address),Date.now()];
  const stmt=member?
    db.prepare('UPDATE OR IGNORE roster_people SET name=?,group_name=?,address=?,updated_at=?,version=version+1 WHERE owner=? AND id=? AND version=? RETURNING '+fields)
      .bind(...args,session,member,body.version??0):
    db.prepare('INSERT OR IGNORE INTO roster_people(id,owner,name,group_name,address,updated_at) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM roster_people WHERE owner=?)<10000 RETURNING '+fields)
      .bind(crypto.randomUUID(),session,...args,session);
  const person=await stmt.first();
  if(!person)fail(409,'地址重复、名册已变化或人数已达上限');
  return {person:{...person,address:getAddress(person.address)}};
}

async function applications({db,session,valid,chain,election,method,query,body}){
  const action=method==='GET'?query.get('view'):body.action;
  const review=method==='GET'?action==='review':action==='approve'||action==='reject';
  if(!review&&!(method==='GET'?action==='mine':['apply','withdraw'].includes(action)))fail(400,'无效报名操作');
  if(method==='POST'&&!review&&body.address!==undefined)fail(400,'申请地址由钱包确定');
  const target=review&&method==='POST'?address(body.address):session;
  const event=election?await chain('getElection',election):null;
  if(review&&event&&event.organizer.toLowerCase()!==session)fail(403,'仅本场创建者可以审核');
  const admin=review?(await chain('admin')).toLowerCase():null;
  if(review&&!event&&admin!==session)fail(403,'仅平台管理员可以审核预报名');
  const eligible=!!election&&(!review||method==='POST')&&await chain('eligible',election,target);
  await valid();
  const open=!event||(!event.published&&Number(event.startsAt)*1000>Date.now());
  const fields='election,address,name,class_name AS className,status,note,version,updated';
  const args=[scope,election,target];
  if(method==='GET'){
    if(review){
      const extra=election&&session===admin?` OR (a.scope=? AND a.election=0 AND a.status='approved' AND NOT EXISTS(
        SELECT 1 FROM applications b WHERE b.scope=a.scope AND b.election=? AND b.address=a.address))`:'';
      const {results}=await db.prepare('SELECT '+fields+' FROM applications a WHERE (scope=? AND election=?)'+extra+' ORDER BY election DESC, updated DESC')
        .bind(scope,election,...(extra?[scope,election]:[])).all();
      return {election,open,applications:results};
    }
    const application=await db.prepare('SELECT '+fields+' FROM applications WHERE scope=? AND election=? AND address=?').bind(...args).first();
    const history=election?[]:(await db.prepare('SELECT election,version FROM applications WHERE scope=? AND address=? AND election>0 ORDER BY updated DESC').bind(scope,session).all()).results;
    return {election,open,eligible,application,history};
  }
  let stmt;
  const ver=body.version??'';
  if(action==='withdraw'){
    stmt=db.prepare('DELETE FROM applications WHERE scope=? AND election=? AND address=? AND version=?').bind(...args,ver);
  }else{
    if(!open||eligible)fail(409,eligible?'本场资格已登记':'本场报名已截止');
    const change=[crypto.randomUUID(),Date.now()];
    if(review){
      stmt=db.prepare("UPDATE applications SET status=?,note=?,version=?,updated=? WHERE scope=? AND election=? AND address=? AND version=? AND status='pending'")
        .bind(action==='approve'?'approved':'rejected',action==='approve'?'':text(body.note??'',100),...change,...args,ver);
    }else{
      if(body.consent!==true)fail(400,'请确认报名资料用途');
      const name=text(body.name,40,true),group=text(body.className??'',60);
      stmt=ver?db.prepare("UPDATE applications SET name=?,class_name=?,status='pending',note='',version=?,updated=? WHERE scope=? AND election=? AND address=? AND version=? AND status='rejected'")
        .bind(name,group,...change,...args,ver):
        db.prepare("INSERT OR IGNORE INTO applications VALUES(?,?,?,?,?,'pending','',?,?)").bind(...args,name,group,...change);
    }
  }
  if((await stmt.run()).meta.changes!==1)fail(409,'已存在申请或状态已变化，请刷新');
  return {ok:true};
}

export async function cloudRequest(request,db,read=readContract){
  const url=new URL(request.url),path=url.pathname,method=request.method,query=url.searchParams;
  const origin=request.headers.get('Origin');
  if((origin&&origin!==site)||url.origin!==site)return respond(403,{error:'Origin not allowed'});
  if(!db)return respond(503,{error:'云数据库未连接'});
  try{
    if(method==='GET'&&path==='/api/health'){
      await db.prepare('SELECT 1 FROM profiles LIMIT 1').first();
      return respond(200,{ok:true,service:'chainvote-profile-api',storage:'d1',dataScope:'cloud',votingAuthority:'smart-contract'});
    }
    const member=path.match(/^\/api\/roster\/([0-9a-f-]{36})$/)?.[1];
    const allowed=member?['PUT','DELETE']:({
      '/api/profile':['GET','PUT'],'/api/session':['DELETE'],'/api/roster':['GET','POST'],
      '/api/auth/challenge':['POST'],'/api/auth/verify':['POST']
    })[path];
    if(!allowed)fail(404,'Not found');
    if(!allowed.includes(method))fail(405,'Method not allowed');
    const ip=request.headers.get('CF-Connecting-IP')||'local';
    await rateLimit(db,'api:'+ip,180);
    const body=['POST','PUT'].includes(method)?await bodyOf(request):{};
    if(path.startsWith('/api/auth/'))return respond(200,await authorization({db,body,path,ip}));
    const token=request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if(!token)fail(401,'请先登录');
    const digest=await hash(token);
    const valid=async()=>{
      const row=await db.prepare('SELECT address FROM sessions WHERE token=? AND origin=? AND expires_at>?')
        .bind(digest,site,Date.now()).first();
      if(!row)fail(401,'请重新登录');
      return row.address;
    };
    const session=await valid();
    if(path==='/api/session'){
      await db.prepare('DELETE FROM sessions WHERE token=?').bind(digest).run();
      return respond(200,{ok:true});
    }
    if(path==='/api/profile'){
      if(method==='PUT'&&body.action==='register-account')return respond(201,await account({db,body,ip,session,valid}));
      if(method==='PUT'){
        const name=text(body.displayName,40,true);
        await db.prepare('INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(address) DO UPDATE SET display_name=excluded.display_name,updated_at=excluded.updated_at')
          .bind(session,name,Date.now()).run();
      }
      const profile=await db.prepare('SELECT display_name AS displayName,updated_at AS updatedAt FROM profiles WHERE address=?').bind(session).first();
      return respond(200,{address:session,displayName:profile?.displayName??'',updatedAt:profile?.updatedAt??null});
    }
    const app=!member&&query.get('resource')==='applications';
    const id=query.get('electionId');
    if((app||id!==null)&&(!/^(0|[1-9]\d*)$/.test(id)||!Number.isSafeInteger(Number(id))||(!app&&id==='0')))fail(400,'活动编号无效');
    const chain=async(...args)=>{
      try{return await read(...args);}catch(e){fail(503,'无法核对链上权限或活动状态，请稍后重试（'+(e.reasonCode||'setup')+'）');}
    };
    const ctx={db,session,valid,chain,method,member,query,body,election:Number(id)};
    if(app)return respond(200,await applications(ctx));
    return respond(method==='POST'?201:200,await roster(ctx));
  }catch(e){
    if(e instanceof ApiError)return respond(e.status,{error:e.message});
    return respond(503,{error:'云服务暂时不可用，请稍后重试'});
  }
}
