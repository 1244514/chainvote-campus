import fs from 'node:fs';
import {Contract,VoidSigner} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
const stage=process.argv[2]||'draft',fixture=JSON.parse(fs.readFileSync('test-results/full-acceptance-20261031/fixture.json','utf8')),actors=JSON.parse(fs.readFileSync('docs/full-acceptance-20261031/actors.json','utf8'));
const p=new ManagedRpcProvider(fixture.rpc,undefined,{cacheTimeout:-1}),artifact=JSON.parse(fs.readFileSync('public/contract.json','utf8')),c=new Contract(actors.contract,artifact.abi,p),as=who=>c.connect(new VoidSigner(actors[who],p));
const checks=[];
async function reject(label,fn,reason){try{await fn();checks.push({label,ok:false,expected:reason,actual:'call succeeded'});}catch(e){const text=[e.reason,e.shortMessage,e.message].join(' ');checks.push({label,ok:text.includes(reason),expected:reason,actual:e.reason||e.shortMessage||e.message});}}
async function allow(label,fn){try{await fn();checks.push({label,ok:true});}catch(e){checks.push({label,ok:false,error:e.reason||e.shortMessage||e.message});}}
try{
 const t=(await p.getBlock('latest')).timestamp;
 if(stage==='draft'){
  await reject('管理员不能修改别人活动的资格',()=>as('admin').setEligibility.staticCall(1,[actors.voter],true),'NotCreator');
  await reject('投票者不能创建活动',()=>as('voter').createElection.staticCall('x','d',['a','b'],t+600,t+3600),'NotOrganizer');
  await reject('空名单不能发布',()=>as('organizer').publishElection.staticCall(1),'NoVoters');
  await reject('草稿不能投票',()=>as('voter').vote.staticCall(1,0),'NotPublished');
  await reject('资格批次不能超过150',()=>as('organizer').setEligibility.staticCall(1,Array(151).fill(actors.voter),true),'InvalidBatch');
  await reject('资格不能使用零地址',()=>as('organizer').setEligibility.staticCall(1,['0x'+'00'.repeat(20)],true),'ZeroAddress');
 }
 if(stage==='revoked'){
  checks.push({label:'撤销后不能创建新活动',ok:!(await c.organizers(actors.organizer))});
  await reject('撤销组织方后创建被合约拒绝',()=>as('organizer').createElection.staticCall('x','d',['a','b'],t+600,t+3600),'NotOrganizer');
  await allow('原创建者仍可管理自己的未发布活动',()=>as('organizer').setEligibility.staticCall(1,[actors.voter],true));
 }
 if(stage==='active'){
  await reject('发布后名单冻结',()=>as('organizer').setEligibility.staticCall(1,[actors.voter],false),'RulesFrozen');
  await reject('管理员没有自动投票资格',()=>as('admin').vote.staticCall(1,0),'NotEligible');
  await reject('创建者没有自动投票资格',()=>as('organizer').vote.staticCall(1,0),'NotEligible');
  await reject('无效选项拒绝',()=>as('voter').vote.staticCall(1,99),'InvalidOption');
 }
 if(stage==='voted'){
  await reject('重复投票拒绝',()=>as('voter').vote.staticCall(1,1),'AlreadyVoted');
  const vote=await c.getVote(1,actors.voter);checks.push({label:'选票读取与选择一致',ok:vote[0]&&Number(vote[1])===0});
 }
 if(stage==='ended')await reject('截止后投票拒绝',()=>as('voter').vote.staticCall(1,0),'VotingClosed');
 const report={at:new Date().toISOString(),scope:'ISOLATED LOCAL EVM, NOT PUBLIC TESTNET; read-only eth_call checks',stage,checks};fs.writeFileSync(`docs/full-acceptance-20261031/chain-${stage}.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(checks.some(r=>!r.ok))process.exitCode=1;
}finally{p.destroy();}
