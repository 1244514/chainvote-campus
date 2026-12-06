import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {Wallet} from 'ethers';
import {createApp} from '../server/app.mjs';
import {clientAddress,sessionDigest,normalizeOrigin} from '../server/security.mjs';
import {backupDatabase} from '../server/backup.mjs';
import {profileMarkup} from '../src/profile-ui.js';
import {systemPolicy} from '../src/system-policy.js';
const origin='https://vote.example',temporary='https://demo.trycloudflare.com';
const fixtureDir=()=>{fs.mkdirSync('test-results',{recursive:true});return fs.mkdtempSync(path.resolve('test-results','host-api-'));};
async function fixture(action,options={}){
 const app=createApp({dbPath:':memory:',origin,...options});await new Promise(r=>app.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.address().port;
 const request=(url,{method='GET',body,token,site=origin,headers={}}={})=>fetch(base+url,{method,headers:{...(site?{Origin:site}:{}),...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
 const login=async(wallet,site=origin)=>{const challenge=await(await request('/api/auth/challenge',{method:'POST',body:{address:wallet.address},site})).json();const response=await request('/api/auth/verify',{method:'POST',body:{nonce:challenge.nonce,signature:await wallet.signMessage(challenge.message)},site});assert.equal(response.status,200);return (await response.json()).token;};
 try{await action({app,request,login,base});}finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
}
test('隧道只信任显式启用的回环代理地址，不信任普通转发头',()=>{
 const req={socket:{remoteAddress:'127.0.0.1'},headers:{'cf-connecting-ip':'203.0.113.7','x-forwarded-for':'evil'}};
 assert.equal(clientAddress(req), '127.0.0.1');assert.equal(clientAddress(req,true),'203.0.113.7');
 assert.equal(clientAddress({...req,socket:{remoteAddress:'198.51.100.3'}},true),'198.51.100.3');
 assert.equal(clientAddress({...req,headers:{'cf-connecting-ip':'203.0.113.1, 203.0.113.2'}},true),'127.0.0.1');
});
test('允许来源必须是完整HTTPS来源，不能有账号、查询参数或路径',()=>{
 assert.equal(normalizeOrigin(origin+'/'),origin);assert.equal(normalizeOrigin('http://127.0.0.1:5173'),'http://127.0.0.1:5173');
 for(const value of ['http://example.com','https://u:p@example.com','https://example.com/path','https://example.com/?token=x'])assert.throws(()=>normalizeOrigin(value));
});
test('代理后的访客按各自IP限流，不能把全部访客当成同一回环地址',async()=>fixture(async({request})=>{
 for(let i=0;i<120;i++)assert.equal((await request('/api/health',{headers:{'cf-connecting-ip':'203.0.113.10'}})).status,200);
 assert.equal((await request('/api/health',{headers:{'cf-connecting-ip':'203.0.113.10'}})).status,429);
 assert.equal((await request('/api/health',{headers:{'cf-connecting-ip':'203.0.113.11'}})).status,200);
},{trustCloudflare:true}));
test('会话退出立即失效，资料只能按登录钱包读取和修改',async()=>fixture(async({request,login})=>{
 const a=Wallet.createRandom(),b=Wallet.createRandom(),ta=await login(a),tb=await login(b);
 assert.equal((await request('/api/profile',{method:'PUT',token:ta,body:{displayName:'A昵称',address:b.address}})).status,200);
 assert.equal((await(await request('/api/profile',{token:ta})).json()).address,a.address.toLowerCase());
 assert.equal((await(await request('/api/profile',{token:tb})).json()).displayName,'');
 assert.equal((await request('/api/session',{method:'DELETE',token:ta})).status,200);
 assert.equal((await request('/api/profile',{token:ta})).status,401);assert.equal((await request('/api/profile',{token:tb})).status,200);
}));
test('同一个验证请求并发重放只能创建一个会话',async()=>fixture(async({request})=>{
 const wallet=Wallet.createRandom(),challenge=await(await request('/api/auth/challenge',{method:'POST',body:{address:wallet.address}})).json();
 const body={nonce:challenge.nonce,signature:await wallet.signMessage(challenge.message)};
 const responses=await Promise.all([request('/api/auth/verify',{method:'POST',body}),request('/api/auth/verify',{method:'POST',body})]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,401]);
}));
test('不同网页来源不能交叉使用登录挑战和会话',async()=>fixture(async({request,login})=>{
 const wallet=Wallet.createRandom(),challenge=await(await request('/api/auth/challenge',{method:'POST',body:{address:wallet.address}})).json();
 assert.equal((await request('/api/auth/verify',{method:'POST',site:temporary,body:{nonce:challenge.nonce,signature:await wallet.signMessage(challenge.message)}})).status,401);
 const token=await login(wallet);assert.equal((await request('/api/profile',{token,site:temporary})).status,401);
},{origins:[temporary]}));
test('同源GET没有Origin头时，可信隧道Host仍定位正确的会话来源',async()=>fixture(async({base,login})=>{
 const token=await login(Wallet.createRandom(),temporary);
 const status=await new Promise((resolve,reject)=>{const req=http.get(base+'/api/profile',{headers:{Host:'demo.trycloudflare.com',Authorization:'Bearer '+token}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);});assert.equal(status,200);
},{origins:[temporary],trustCloudflare:true}));
test('昵称验证拒绝非字符串和控制字符，返回内容为不缓存的JSON',async()=>fixture(async({request,login})=>{
 const token=await login(Wallet.createRandom());
 for(const displayName of [{},'bad\nname','x'.repeat(41)])assert.equal((await request('/api/profile',{method:'PUT',token,body:{displayName}})).status,400);
 const response=await request('/api/profile',{method:'PUT',token,body:{displayName:'<b>仅文字</b>'}});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 assert.equal((await response.json()).displayName,'<b>仅文字</b>');
}));
test('隧道模式禁止本机资金接口，即使伪造localhost来源',async()=>fixture(async({request})=>{
 assert.equal((await request('/api/local/fund',{method:'POST',site:'http://127.0.0.1:5173',body:{address:Wallet.createRandom().address}})).status,403);
},{origin:'http://127.0.0.1:5173',trustCloudflare:true}));
test('会话仅保存摘要，旧数据库资料保留且旧会话可安全迁移',async()=>{
 const dir=fixtureDir(),file=path.join(dir,'legacy.sqlite'),db=new DatabaseSync(file),token='a'.repeat(64),wallet=Wallet.createRandom();
 db.exec('CREATE TABLE profiles(address TEXT PRIMARY KEY,display_name TEXT NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE sessions(token TEXT PRIMARY KEY,address TEXT NOT NULL,expires_at INTEGER NOT NULL);');
 db.prepare('INSERT INTO profiles VALUES(?,?,?)').run(wallet.address.toLowerCase(),'旧昵称',Date.now());db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token,wallet.address.toLowerCase(),Date.now()+60000);db.close();
 await fixture(async({request,login})=>{
   assert.equal((await(await request('/api/profile',{token})).json()).displayName,'旧昵称');assert.equal((await request('/api/profile',{token,site:temporary})).status,401);const fresh=await login(wallet);
   const check=new DatabaseSync(file,{readOnly:true});const rows=check.prepare('SELECT token FROM sessions').all();assert(rows.every(r=>r.token.startsWith('sha256:')));assert(rows.some(r=>r.token===sessionDigest(fresh)));assert(!rows.some(r=>r.token===fresh));check.close();
 },{dbPath:file,origins:[temporary]});
 await fixture(async({request,login})=>{const current=await login(wallet);assert.equal((await(await request('/api/profile',{token:current})).json()).displayName,'旧昵称');},{dbPath:file});
});
test('在线备份包含WAL中已确认数据，备份可独立打开',async()=>{
 const dir=fixtureDir(),source=path.join(dir,'source.sqlite'),db=new DatabaseSync(source);db.exec('PRAGMA journal_mode=WAL;CREATE TABLE example(value TEXT);');db.prepare('INSERT INTO example VALUES(?)').run('persisted');
 const destination=await backupDatabase(source,path.join(dir,'backups')),copy=new DatabaseSync(destination,{readOnly:true});assert.equal(copy.prepare('SELECT value FROM example').get().value,'persisted');copy.close();db.close();
});
test('公开网页白名单不泄露数据库、源码、环境文件或维护标记',async()=>{
 const dir=fixtureDir(),dist=path.join(dir,'dist');fs.mkdirSync(path.join(dist,'assets'),{recursive:true});
 for(const file of ['index.html','recovery.html','contract.json','deployment.conflux.json'])fs.writeFileSync(path.join(dist,file),'public');
 fs.writeFileSync(path.join(dist,'assets','main-hash.js'),'public-js');fs.writeFileSync(path.join(dist,'app.sqlite'),'private');fs.writeFileSync(path.join(dist,'.env'),'private');fs.writeFileSync(path.join(dist,'release-policy.json'),'private');
 await fixture(async({request})=>{
   for(const url of ['/','/assets/main-hash.js','/contract.json'])assert.equal((await request(url)).status,200);
   for(const url of ['/app.sqlite','/.env','/release-policy.json','/data/app.sqlite','/server/app.mjs','/../data/app.sqlite','/assets/../app.sqlite'])assert.equal((await request(url)).status,404);
 },{staticDir:dist});
});
test('资料界面不把HTML昵称当标签，未解锁和离线时禁用登录',()=>{
 const html=profileMarkup({unlocked:true,available:true,loggedIn:true,displayName:'"><script>x</script>',status:'<b>name</b>',demo:true});assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert(html.includes('独立演示数据库'));
 const disabled=profileMarkup({unlocked:false,available:true});assert.match(disabled,/id="profile-login" disabled/);
});
test('正式后端地址只能由可信配置指定，拒绝HTTP、凭证和路径',()=>{
 const deployment=JSON.parse(fs.readFileSync('public/deployment.conflux.json','utf8'));
 for(const apiBase of ['http://example.com','https://user:pass@example.com','https://example.com/path'])assert.throws(()=>systemPolicy({...deployment,apiBase}));
 const policy=systemPolicy({...deployment,apiBase:'https://api.example.com/'});assert.equal(policy.resolve({apiBase:'https://evil.example'}).config.apiBase,'https://api.example.com');
});
test('备用资料服务入口同样只能由可信配置指定，并与主入口去重',()=>{
 const deployment=JSON.parse(fs.readFileSync('public/deployment.conflux.json','utf8'));
 for(const apiFallbacks of [['http://example.com'],['https://user:pass@example.com'],['https://example.com/path']])assert.throws(()=>systemPolicy({...deployment,apiFallbacks}));
 const config=systemPolicy({...deployment,apiBase:'https://api.example.com',apiFallbacks:['https://api.example.com/','https://fallback.example','https://fallback.example/']}).resolve(null).config;
 assert.equal(config.apiBase,'https://api.example.com');assert.deepEqual([...config.apiFallbacks],['https://fallback.example']);
 const sameOrigin=systemPolicy({...deployment,apiBase:'',apiFallbacks:['https://fallback.example']}).resolve(null).config;
 assert.equal(sameOrigin.apiBase,'');assert.deepEqual([...sameOrigin.apiFallbacks],['https://fallback.example']);
 assert.deepEqual([...systemPolicy({...deployment,apiBase:''}).resolve(null).config.apiFallbacks],[]);
});
