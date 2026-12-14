import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Contract, FetchRequest, JsonRpcProvider, getAddress} from 'ethers';
import {ROSTER_AUTHORITY_ABI, RosterError} from './roster.mjs';

const fail=(status,message)=>{throw new RosterError(status,message);};
function field(value,max,required=false){
  if(typeof value!=='string'||(required&&!value.trim())||[...value.trim()].length>max||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) fail(400,'请检查称呼、班级或审核说明');
  return value.trim();
}

// Only the server chooses the deployment. Election 0 is the campus pre-registration
// list, visible to the contract administrator only. No voting rights live here.
export function createApplications(db,now,contract){
  let provider;
  if(!contract){
    const deployment=JSON.parse(readFileSync(new URL('../public/deployment.conflux.json',import.meta.url)));
    if(deployment.chainId!==71)throw Error('报名服务网络配置无效');
    const request=new FetchRequest(deployment.rpc);
    request.timeout=8000;
    provider=new JsonRpcProvider(request,71,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});
    contract=new Contract(deployment.address,[...ROSTER_AUTHORITY_ABI,
      'function eligible(uint256,address) view returns (bool)'],provider);
  }
  const scope='71:'+getAddress(contract.target).toLowerCase();
  db.exec(`CREATE TABLE IF NOT EXISTS applications (
    scope TEXT NOT NULL, election INTEGER NOT NULL, address TEXT NOT NULL,
    name TEXT NOT NULL, class_name TEXT NOT NULL, status TEXT NOT NULL,
    note TEXT NOT NULL, version TEXT NOT NULL, updated INTEGER NOT NULL,
    PRIMARY KEY(scope,election,address))`);
  const fields='election,address,name,class_name AS className,status,note,version,updated';
  const mine=db.prepare('SELECT '+fields+' FROM applications WHERE scope=? AND election=? AND address=?');
  const list=db.prepare('SELECT '+fields+' FROM applications WHERE scope=? AND election=? ORDER BY updated DESC');
  const save=db.prepare(`INSERT INTO applications VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(scope,election,address) DO UPDATE SET name=excluded.name,class_name=excluded.class_name,
    status=excluded.status,note=excluded.note,version=excluded.version,updated=excluded.updated`);
  async function handle({method,query,body,session,valid}){
    const id=query.get('electionId'), address=session.address;
    if(!/^(0|[1-9]\d*)$/.test(id)||!Number.isSafeInteger(Number(id)))fail(400,'活动编号无效');
    const election=Number(id);
    const action=method==='GET'?query.get('view'):body.action;
    const review=method==='GET'?action==='review':action==='approve'||action==='reject';
    if(!review&&!(method==='GET'?action==='mine':['apply','withdraw'].includes(action)))fail(400,'无效的报名操作');
    if(method==='POST'&&!review&&body.address!==undefined)fail(400,'申请地址由登录钱包确定');
    const target=review&&method==='POST'?getAddress(body.address).toLowerCase():address;
    let event,admin,eligible=false;
    try{
      if(election)event=await contract.getElection(election);
      if(review){
        if(!event||event.organizer.toLowerCase()===address)admin=(await contract.admin()).toLowerCase();
        if((event?.organizer.toLowerCase()??admin)!==address)fail(403,'仅本场创建者或对应预报名管理员可以审核');
      }
      if(election&&(!review||method==='POST'))eligible=await contract.eligible(election,target);
    }catch(error){
      if(error instanceof RosterError)throw error;
      if(error.reason==='UnknownElection')fail(404,'活动不存在');
      fail(503,'暂时无法核对链上报名状态，请稍后重试');
    }
    if(!valid())fail(401,'请重新签名登录');
    const open=!event||(!event.published&&Number(event.startsAt)*1000>now());
    const row=mine.get(scope,election,target);
    if(method==='GET'){
      if(!review){
        const history=election?[]:db.prepare('SELECT election,version FROM applications WHERE scope=? AND address=? AND election>0 ORDER BY updated DESC').all(scope,address);
        return {election,open,eligible,application:row??null,history};
      }
      const applications=list.all(scope,election);
      // An election-specific decision takes precedence over a campus approval.
      if(election&&admin===address){
        const specific=new Set(applications.map(a=>a.address));
        applications.push(...list.all(scope,0).filter(a=>a.status==='approved'&&!specific.has(a.address)));
      }
      return {election,open,applications};
    }
    if(action==='withdraw'){
      if(!row||row.version!==body.version)fail(409,'申请已变化，请刷新');
      db.prepare('DELETE FROM applications WHERE scope=? AND election=? AND address=?').run(scope,election,address);
      return {ok:true};
    }
    if(!open||eligible)fail(409,eligible?'该地址已登记本场资格':'活动已发布或开始，名单不能再变更');
    if(review){
      if(!row||row.version!==body.version||row.status!=='pending')fail(409,'申请已处理或已变化，请刷新');
      save.run(scope,election,target,row.name,row.className,action==='approve'?'approved':'rejected',
        action==='reject'?field(body.note??'',100):'',randomUUID(),now());
    }else{
      if(body.consent!==true)fail(400,'请确认报名信息的用途');
      if(row&&(row.status!=='rejected'||row.version!==body.version))fail(409,'已存在申请或状态已变化，请刷新');
      if(!row&&body.version)fail(409,'申请已撤回，请刷新');
      save.run(scope,election,address,field(body.name,40,true),field(body.className??'',60),'pending','',randomUUID(),now());
    }
    return {ok:true};
  }
  handle.close=()=>provider?.destroy();
  return handle;
}
