import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ganache from 'ganache';
import {BrowserProvider,ContractFactory} from 'ethers';
import {systemPolicy} from '../src/system-policy.js';
import {accessView,ballotAccess,readRoles,assertRequestAccess,assertAdmin} from '../src/access.js';
import {navigationItems,canVisit,adminMarkup,officialMaintenanceMarkup} from '../src/role-ui.js';
const official=JSON.parse(fs.readFileSync('public/deployment.conflux.json','utf8'));
const policy=systemPolicy(official);
const other='0x'+'11'.repeat(20),user='0x'+'22'.repeat(20);

test('正式站忽略旧网络、合约、节点和后端配置，保留其他存储键',()=>{
 const saved={network:'fisco',rpc:'http://127.0.0.1:18545',address:other,apiBase:'https://untrusted.example'};
 const {config}=policy.resolve(saved);assert.equal(config.address.toLowerCase(),official.address.toLowerCase());assert.equal(config.rpc,new URL(official.rpc).href);assert.equal(config.apiBase,'');assert.equal(saved.address,other);
});
test('替换链接中的任一网络、合约或节点参数均不能切换正式系统',()=>{
 for(const query of ['network=fisco','contract='+other,'rpc=https://untrusted.example','rpc=javascript:alert(1)','contract=bad']){
   const r=policy.resolve(null,new URLSearchParams(query));assert(r.warning);assert.equal(r.config.address.toLowerCase(),official.address.toLowerCase());assert.equal(r.config.rpc,new URL(official.rpc).href);
 }
});
test('旧版正式分享链接仍兼容，新分享链接只含活动编号且不携带钱包地址',()=>{
 const old=new URLSearchParams({network:'conflux',rpc:official.rpc,contract:official.address.toLowerCase(),election:'2'});
 const result=policy.resolve(null,old);assert.equal(result.warning,'');
 assert.equal(policy.share('https://vote.example/?contract='+other,2,result.config),'https://vote.example/?election=2');
 assert.equal(policy.share('https://vote.example/',undefined,result.config),'https://vote.example/');
});
test('读取、签名与回执恢复策略拒绝非正式目标；相同字节码的新合约也不能接入',()=>{
 const config=policy.resolve().config;assert.doesNotThrow(()=>policy.assert(config));
 assert.throws(()=>policy.assert({...config,address:other}),/不可由访问者更换/);
 assert.throws(()=>policy.assert({...config,rpc:'https://untrusted.example'}),/不可由访问者更换/);
 assert.throws(()=>policy.assertRecovery(config,other),/不属于正式系统/);
 assert.doesNotThrow(()=>policy.assertRecovery(config,official.address));
});
test('开发维护必须显式启用，测试配置和分享独立于正式站',()=>{
 const testPolicy=systemPolicy(official,{maintenance:true});
 const {config}=testPolicy.resolve(null,new URLSearchParams({network:'conflux',rpc:'http://127.0.0.1:1234',contract:other}));
 assert.equal(config.address,other);assert.doesNotThrow(()=>testPolicy.assert(config));
 assert(new URL(testPolicy.share('http://127.0.0.1:5173',1,config)).searchParams.has('contract'));
});
test('访客和身份读取失败时不显示管理员/组织方/部署入口',()=>{
 for(const state of [{},{wallet:user,ready:false,admin:true,organizer:true}]){
   const access=accessView(state),items=navigationItems(access).map(x=>x[0]);
   assert(!items.includes('admin'));assert(!items.includes('organizer'));assert(!items.includes('maintenance'));
   assert(!canVisit('admin',access));assert(!canVisit('maintenance',access));
 }
});
test('管理员、组织方、普通账户菜单各自独立；管理员资格不等于投票资格',()=>{
 const admin=accessView({wallet:user,ready:true,admin:true,organizer:true});
 const org=accessView({wallet:user,ready:true,organizer:true});
 const voter=accessView({wallet:user,ready:true});
 assert(navigationItems(admin).some(x=>x[0]==='admin'));assert(navigationItems(admin).some(x=>x[0]==='maintenance'));
 assert(navigationItems(org).some(x=>x[0]==='organizer'));assert(!navigationItems(org).some(x=>x[0]==='admin'));
 assert(navigationItems(voter).some(x=>x[0]==='participation'));assert(!navigationItems(voter).some(x=>x[0]==='organizer'));
 assert.equal(ballotAccess({organizer:user,published:true,phase:2},user,{eligible:false,voted:false}).canVote,false);
});
test('组织方撤销后保留原草稿入口，切换账户或锁定后旧身份不能复用',()=>{
 const elections=[{organizer:user}];
 const revoked=accessView({wallet:user,ready:true,organizer:false,elections});assert(revoked.canManage);assert(!revoked.canCreate);
 const switched=accessView({wallet:other,ready:true,elections});assert(!switched.canManage);
 const locked=accessView({wallet:'',ready:true,admin:true,organizer:true,elections});assert(!locked.admin);assert(!locked.canCreate);
});
test('投票按钮按每场资格、时间、是否已投票和身份读取状态决定',()=>{
 const e={organizer:other,published:true,phase:2},v={eligible:true,voted:false};
 assert(ballotAccess(e,user,v).canVote);
 assert(!ballotAccess(e,user,{...v,eligible:false}).canVote);
 assert(!ballotAccess(e,user,{...v,voted:true}).canVote);
 assert(!ballotAccess(e,user,v,false).canVote);
 assert(!ballotAccess(e,'',v).canVote);
 for(const phase of [0,1,3])assert(!ballotAccess({...e,phase},user,v).canVote);
});
test('资格管理只向原创建者显示，发布后任何身份都没有编辑入口',()=>{
 const draft={organizer:user,published:false,phase:0};
 assert(ballotAccess(draft,user,null).canManage);assert(!ballotAccess(draft,other,null).canManage);
 assert(!ballotAccess({...draft,published:true},user,null).canManage);
 assert(!ballotAccess(draft,user,null,false).canManage);
});
test('管理员表单与备用部署即使被直接渲染，也对非管理员返回空内容',()=>{
 const access=accessView({wallet:user,ready:true});
 assert.equal(adminMarkup({access},{}),'');assert.equal(officialMaintenanceMarkup({access},{}),'');
});
test('真实EVM：授权、撤销、创建者保留、资格冻结及投票前权限复查',async()=>{
 const engine=ganache.provider({chain:{chainId:71},wallet:{totalAccounts:3},logging:{quiet:true}});
 const provider=new BrowserProvider(engine,undefined,{cacheTimeout:-1});
 try{
   const [admin,org,voter]=await Promise.all([0,1,2].map(i=>provider.getSigner(i)));
   const [a,o,v]=await Promise.all([admin,org,voter].map(s=>s.getAddress()));
   const artifact=JSON.parse(fs.readFileSync('public/contract.json','utf8'));
   const c=await new ContractFactory(artifact.abi,artifact.bytecode,admin).deploy();await c.waitForDeployment();
   assert.deepEqual(await readRoles(c,o),{admin:false,organizer:false});await assert.rejects(()=>assertAdmin(c,o),/仅系统管理员/);
   await(await c.setOrganizer(o,true)).wait();assert.equal((await readRoles(c,o)).organizer,true);
   const time=(await provider.getBlock('latest')).timestamp;
   const request=await c.createElection.populateTransaction('角色验收','独立测试',['A','B'],time+600,time+3600);
   await assertRequestAccess(c,request,o);await(await org.sendTransaction({...request,to:await c.getAddress()})).wait();
   await(await c.setOrganizer(o,false)).wait();assert.equal((await readRoles(c,o)).organizer,false);
   await assert.rejects(()=>assertRequestAccess(c,request,o),/没有创建活动/);
   const eligibility=await c.setEligibility.populateTransaction(1,[v],true);
   await assertRequestAccess(c,eligibility,o);await assert.rejects(()=>assertRequestAccess(c,eligibility,a),/只有本场/);
   await(await c.connect(org).setEligibility(1,[v],true)).wait();await(await c.connect(org).publishElection(1)).wait();
   await assert.rejects(()=>assertRequestAccess(c,eligibility,o),/已冻结/);
   const vote=await c.vote.populateTransaction(1,1);
   await assert.rejects(()=>assertRequestAccess(c,vote,a),/未获得/);
   await assert.rejects(()=>assertRequestAccess(c,vote,v),/不在投票时间/);
   await provider.send('evm_increaseTime',[605]);await provider.send('evm_mine',[]);
   await assertRequestAccess(c,vote,v);await(await c.connect(voter).vote(1,1)).wait();
   await assert.rejects(()=>assertRequestAccess(c,vote,v),/不能重复/);
 }finally{provider.destroy();await engine.disconnect();}
});
