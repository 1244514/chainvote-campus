import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ganache from 'ganache';
import {BrowserProvider,Contract,ContractFactory,Wallet,ZeroAddress} from 'ethers';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../server/app.mjs';
import {createRosterAuthority,ROSTER_AUTHORITY_ABI} from '../server/roster.mjs';
import {backupDatabase} from '../server/backup.mjs';
import {RosterSelection,RosterController,filterPeople} from '../src/roster.js';
import {partition} from '../src/ui-state.js';
import {accessView} from '../src/access.js';
import {navigationItems,canVisit} from '../src/role-ui.js';
import gateway from '../workers/host-gateway.mjs';

const origin='https://vote.example';let engine,provider,contract,signers,wallets;
before(async()=>{
  engine=ganache.provider({chain:{chainId:71},wallet:{totalAccounts:6},logging:{quiet:true}});
  provider=new BrowserProvider(engine,undefined,{cacheTimeout:-1});provider.pollingInterval=30;
  signers=await Promise.all(Array.from({length:6},(_,i)=>provider.getSigner(i)));
  wallets=Object.values(engine.getInitialAccounts()).map(a=>new Wallet(a.secretKey));
  const artifact=JSON.parse(fs.readFileSync('artifacts/CampusVoting.json'));
  contract=await new ContractFactory(artifact.abi,artifact.bytecode,signers[0]).deploy();await contract.waitForDeployment();
  await(await contract.setOrganizer(wallets[1].address,true)).wait();
});
after(async()=>{provider?.destroy();await engine?.disconnect();});

async function fixture(action,options={}){
  const app=createApp({dbPath:':memory:',origin,rosterAuthority:createRosterAuthority({contract,chainId:71}),...options});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
  const request=async(url,{method='GET',body,token,site=origin}={})=>{
    const response=await fetch(base+url,{method,headers:{Origin:site,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,headers:response.headers,data:await response.json()};
  };
  const login=async(wallet=wallets[0])=>{
    const c=await request('/api/auth/challenge',{method:'POST',body:{address:wallet.address}});
    const r=await request('/api/auth/verify',{method:'POST',body:{nonce:c.data.nonce,signature:await wallet.signMessage(c.data.message)}});
    assert.equal(r.status,200);return r.data.token;
  };
  try{return await action({request,login,app});}finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
}
const person=(i=2,extra={})=>({name:'测试人员'+i,group:'软件一班',address:wallets[i].address,...extra});

test('名册需要签名登录和链上管理权限，不接受客户端伪造管理员或owner',async()=>fixture(async({request,login})=>{
  assert.equal((await request('/api/roster')).status,401);
  const token=await login(wallets[2]);
  assert.equal((await request('/api/roster?owner='+wallets[0].address,{token})).status,403);
  assert.equal((await request('/api/roster',{method:'POST',token,body:{...person(),admin:true,owner:wallets[0].address}})).status,403);
}));

test('姓名、地址、分组保存并按账户隔离；昵称不能替换核实姓名',async()=>fixture(async({request,login})=>{
  const a=await login(),b=await login(wallets[1]);
  const created=await request('/api/roster',{method:'POST',token:a,body:{...person(),owner:wallets[1].address}});assert.equal(created.status,201);
  assert.equal(created.data.person.name,'测试人员2');assert.equal(created.data.person.address,wallets[2].address);
  assert.equal((await request('/api/roster',{token:b})).data.people.length,0);
  assert.equal((await request('/api/roster/'+created.data.person.id,{method:'PUT',token:b,body:{...person(),version:1}})).status,404);
  assert.equal((await request('/api/roster/'+created.data.person.id+'?version=1',{method:'DELETE',token:b})).status,404);
  await request('/api/profile',{method:'PUT',token:a,body:{displayName:'自行设置的昵称'}});
  const list=await request('/api/roster',{token:a});assert.equal(list.data.people[0].name,'测试人员2');assert.equal(list.headers.get('cache-control'),'no-store');
}));

test('同名不同地址允许；同一地址大小写重复、零地址及无效字段拒绝',async()=>fixture(async({request,login})=>{
  const token=await login();
  assert.equal((await request('/api/roster',{method:'POST',token,body:person(2,{name:'同名'})})).status,201);
  assert.equal((await request('/api/roster',{method:'POST',token,body:person(3,{name:'同名'})})).status,201);
  assert.equal((await request('/api/roster',{method:'POST',token,body:person(2,{address:wallets[2].address.toLowerCase()})})).status,409);
  for(const extra of [{name:''},{name:'x'.repeat(41)},{name:'a\nb'},{group:'x'.repeat(61)},{group:{}},{address:ZeroAddress},{address:'not-an-address'}])assert.equal((await request('/api/roster',{method:'POST',token,body:person(4,extra)})).status,400);
}));

test('编辑、地址变更、删除具备版本检查，过期页面不能覆盖新资料',async()=>fixture(async({request,login})=>{
  const token=await login();let row=(await request('/api/roster',{method:'POST',token,body:person()})).data.person;
  const url='/api/roster/'+row.id;
  const updated=await request(url,{method:'PUT',token,body:person(3,{name:'核实后的姓名',version:row.version})});assert.equal(updated.status,200);assert.equal(updated.data.person.version,2);
  assert.equal((await request(url,{method:'PUT',token,body:{...person(),version:1}})).status,409);
  assert.equal((await request(url+'?version=1',{method:'DELETE',token})).status,409);
  assert.equal((await request(url+'?version=2',{method:'DELETE',token})).status,200);
  assert.equal((await request('/api/roster',{token})).data.people.length,0);
}));

test('会话撤销、跨来源请求和不支持的方法不能操作名册',async()=>fixture(async({request,login})=>{
  const token=await login();assert.equal((await request('/api/roster',{token,site:'https://evil.example'})).status,403);
  assert.equal((await request('/api/roster',{token,method:'PUT',body:person()})).status,405);
  for(const electionId of ['0','-1','NaN','9007199254740992'])assert.equal((await request('/api/roster?electionId='+electionId,{token})).status,400);
  await request('/api/session',{method:'DELETE',token});assert.equal((await request('/api/roster',{token})).status,401);
}));

test('权限RPC故障失败关闭，不泄露内部异常或返回任何名册',async()=>fixture(async({request,login})=>{
  const token=await login(),r=await request('/api/roster',{token});assert.equal(r.status,503);assert(!JSON.stringify(r.data).includes('internal-secret'));
},{rosterAuthority:async()=>{throw Error('internal-secret');}}));

test('权限核对期间退出会话，等待中的名册读取也被拒绝',async()=>{
  let reached,release;const waiting=new Promise(r=>reached=r),gate=new Promise(r=>release=r);
  await fixture(async({request,login})=>{
    const token=await login(),pending=request('/api/roster',{token});await waiting;
    await request('/api/session',{method:'DELETE',token});release();assert.equal((await pending).status,401);
  },{rosterAuthority:async()=>{reached();await gate;return {chainId:71,contract:await contract.getAddress()};}});
});

test('重启和在线备份保留名册，旧资料数据库可自动增加名册表',async()=>{
  fs.mkdirSync('test-results',{recursive:true});const dir=fs.mkdtempSync(path.resolve('test-results','roster-')),dbPath=path.join(dir,'app.sqlite');
  const old=new DatabaseSync(dbPath);old.exec('CREATE TABLE profiles(address TEXT PRIMARY KEY,display_name TEXT NOT NULL,updated_at INTEGER NOT NULL)');old.prepare('INSERT INTO profiles VALUES(?,?,?)').run(wallets[0].address.toLowerCase(),'旧资料',Date.now());old.close();
  await fixture(async({request,login})=>{const token=await login();assert.equal((await request('/api/profile',{token})).data.displayName,'旧资料');assert.equal((await request('/api/roster',{method:'POST',token,body:person()})).status,201);const backup=await backupDatabase(dbPath,path.join(dir,'backups'));const db=new DatabaseSync(backup,{readOnly:true});assert.equal(db.prepare('SELECT name FROM roster_people').get().name,'测试人员2');db.close();},{dbPath});
  await fixture(async({request,login})=>{const token=await login();assert.equal((await request('/api/roster',{token})).data.people[0].name,'测试人员2');},{dbPath});
});

test('名册与链上完整流程：两场活动独立勾选、登记、移除、发布冻结、投票与改名不改资格',async()=>fixture(async({request,login})=>{
  const token=await login(),rows=[];
  for(const i of [2,3,4])rows.push((await request('/api/roster',{method:'POST',token,body:person(i)})).data.person);
  const now=Number((await provider.getBlock('latest')).timestamp),first=Number(await contract.electionCount())+1;
  for(const title of ['一班活动','跨班活动'])await(await contract.createElection(title,'名册选择集成验证',['方案甲','方案乙'],now+600,now+3600)).wait();
  const choices=new RosterSelection();choices.choose(first,rows.slice(0,2),true);choices.choose(first+1,rows.slice(1),true);
  const live=(await request('/api/roster',{token})).data.people;
  for(const id of [first,first+1])for(const batch of partition(choices.validate(id,live).map(p=>p.address)))await(await contract.setEligibility(id,batch,true)).wait();
  assert.equal(await contract.eligible(first,wallets[2].address),true);assert.equal(await contract.eligible(first+1,wallets[2].address),false);
  await(await contract.setEligibility(first,[wallets[3].address],false)).wait();assert.equal(await contract.eligible(first,wallets[3].address),false);
  await(await contract.publishElection(first)).wait();await assert.rejects(()=>contract.setEligibility(first,[wallets[4].address],true));
  const row=rows[0];await request('/api/roster/'+row.id,{method:'PUT',token,body:person(5,{name:'更换地址',version:row.version})});
  await request('/api/roster/'+rows[1].id+'?version=1',{method:'DELETE',token});
  assert.equal(await contract.eligible(first,wallets[2].address),true);assert.equal(await contract.eligible(first,wallets[5].address),false);assert.equal(await contract.eligible(first+1,wallets[3].address),true);
  await provider.send('evm_increaseTime',[601]);await provider.send('evm_mine',[]);
  await(await contract.connect(signers[2]).vote(first,0)).wait();await assert.rejects(()=>contract.connect(signers[2]).vote(first,1));await assert.rejects(()=>contract.connect(signers[4]).vote(first,0));
  assert.equal((await contract.getResults(first))[1][0],1n);
}));

test('超过150人真实分批登记，部分完成后重试仍然去重',async()=>{
  const now=Number((await provider.getBlock('latest')).timestamp),id=Number(await contract.electionCount())+1;
  await(await contract.createElection('批次验证','151个测试地址',['是','否'],now+600,now+3600)).wait();
  const addresses=Array.from({length:151},(_,i)=>'0x'+(10000+i).toString(16).padStart(40,'0')),batches=partition(addresses);
  assert.deepEqual(batches.map(b=>b.length),[150,1]);
  await(await contract.setEligibility(id,batches[0],true)).wait();assert.equal((await contract.getElection(id)).eligibleCount,150n);
  for(const batch of batches)await(await contract.setEligibility(id,batch,true)).wait();assert.equal((await contract.getElection(id)).eligibleCount,151n);
});

test('组织方撤销后可用自己的旧活动证明管理权，不能借他人活动访问',async()=>{
  const now=Number((await provider.getBlock('latest')).timestamp),id=Number(await contract.electionCount())+1;
  await(await contract.connect(signers[1]).createElection('旧草稿','保留创建者管理权',['是','否'],now+600,now+3600)).wait();await(await contract.setOrganizer(wallets[1].address,false)).wait();
  const minimal=new Contract(await contract.getAddress(),ROSTER_AUTHORITY_ABI,provider);
  try{await fixture(async({request,login})=>{const token=await login(wallets[1]);assert.equal((await request('/api/roster',{token})).status,403);assert.equal((await request('/api/roster?electionId='+id,{token})).status,200);assert.equal((await request('/api/roster?electionId=1',{token})).status,403);},{rosterAuthority:createRosterAuthority({contract:minimal})});}
  finally{await(await contract.setOrganizer(wallets[1].address,true)).wait();}
});

test('筛选、跨活动勾选和资料变更处理保留正确人员，不把姓名当唯一标识',()=>{
  const rows=[{id:'a',name:'同名',group:'一班',address:wallets[2].address,version:1},{id:'b',name:'同名',group:'二班',address:wallets[3].address,version:1}];
  assert.deepEqual(filterPeople(rows,'同名','二班').map(p=>p.id),['b']);assert.equal(filterPeople(rows,wallets[2].address.toLowerCase()).length,1);
  const s=new RosterSelection();s.choose(1,rows,true);s.choose(2,[rows[1]],true);s.choose(1,[rows[0]],false);assert.equal(s.selected(1).size,1);assert.equal(s.selected(2).size,1);
  assert.throws(()=>s.validate(1,[rows[0],{...rows[1],version:2}]),/已变化/);assert.equal(s.reconcile([rows[0],{...rows[1],version:2}]),2);assert.equal(s.selected(2).size,0);
});

test('界面转义姓名、防止错网络名册和旧账户异步结果回填',async()=>{
  let context={owner:wallets[0].address,chainId:71,contract:await contract.getAddress(),token:'one',canManage:true,canSelect:true,electionId:1,available:true},release;
  const c=new RosterController({context:()=>context,api:()=>new Promise(r=>release=r),render:()=>{},toast:()=>{}});
  const pending=c.load();context={...context,owner:wallets[1].address,token:'two'};c.sync();release({owner:wallets[0].address,authority:{chainId:71,contract:await contract.getAddress()},people:[person()]});await pending;assert.deepEqual(c.people,[]);
  c.api=async()=>({owner:context.owner,authority:{chainId:20200,contract:context.contract},people:[]});await c.load();assert.match(c.error,/不一致/);assert.equal(c.loaded,false);
  c.people=[{id:'a',name:'<script>alert(1)</script>',group:'<b>班</b>',address:wallets[2].address,version:1}];c.loaded=true;
  const html=c.markup({picker:true});assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert(html.includes('尚未核对'));assert(html.includes('取消勾选不会撤销'));
});

test('人员名册导航按管理权限显示，普通账户不能直接进入',()=>{
  const voter=accessView({wallet:wallets[2].address,ready:true}),org=accessView({wallet:wallets[1].address,ready:true,organizer:true});
  assert(!canVisit('roster',voter));assert(canVisit('roster',org));assert(navigationItems(org).some(i=>i[0]==='roster'));assert(!navigationItems(voter).some(i=>i[0]==='roster'));
});

test('删除或修改最后一个分组成员后，筛选退回全部，不留下看不见的筛选条件',()=>{
  const context={owner:wallets[0].address,chainId:71,contract:'test',token:'session'};
  const c=new RosterController({context:()=>context,render:()=>{},toast:()=>{}});c.sync();c.group='旧分组';
  c.acceptPeople([{id:'a',name:'同学',group:'新分组',address:wallets[2].address,version:2}]);
  assert.equal(c.group,'');assert.equal(filterPeople(c.people,c.query,c.group).length,1);
});

test('提交前离开活动页面会终止资格操作，不弹出签名也不发送交易',async()=>{
  let context={owner:wallets[0].address,chainId:71,contract:await contract.getAddress(),token:'session',page:'detail',canManage:true,canSelect:true,electionId:1},release,sent=0;
  const c=new RosterController({context:()=>context,api:()=>new Promise(r=>release=r),render:()=>{},toast:()=>{},submit:()=>sent++});
  c.sync();c.selections.choose(1,[{id:'a',...person(),version:1}],true);
  const pending=c.apply(true);context={...context,page:'roster'};release({owner:context.owner,authority:{chainId:71,contract:context.contract},people:[]});
  await assert.rejects(()=>pending,/已切换/);assert.equal(sent,0);assert.equal(c.busy,false);
});

test('公网网关允许名册CRUD与预检，保留身份头并拒绝非白名单路径',async()=>{
  const id='12345678-1234-1234-1234-123456789abc',site='https://chainvote-campus-2026.pages.dev';let seen;
  const env={HOST_API:{fetch:async r=>{seen=r;return new Response('{}');}}};
  for(const [url,method] of [['/api/roster','GET'],['/api/roster','POST'],['/api/roster/'+id,'PUT'],['/api/roster/'+id+'?version=1','DELETE']]){
    const r=await gateway.fetch(new Request('https://gateway.example'+url,{method,headers:{Origin:site,Authorization:'Bearer test'}}),env);assert.equal(r.status,200);assert.equal(seen.headers.get('authorization'),'Bearer test');
  }
  assert.equal((await gateway.fetch(new Request('https://gateway.example/api/roster/'+id,{method:'OPTIONS',headers:{Origin:site}}),env)).status,204);
  assert.equal((await gateway.fetch(new Request('https://gateway.example/api/roster/not-a-record',{headers:{Origin:site}}),env)).status,404);
});
