import fs from 'node:fs';
import {Contract,VoidSigner} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
import {readElection} from '../../src/chain.js';
const [mode,idText='2']=process.argv.slice(2),id=Number(idText);
const address='0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD',owner='0x7c876574e1a062D943d8AcD94edc56E9441BfE17',qa='0x1D0E0506C9Cc86A5b9803b3f38B131de84Ed8d68';
const provider=new ManagedRpcProvider('https://evmtestnet.confluxrpc.com',undefined,{cacheTimeout:-1});
const artifact=JSON.parse(fs.readFileSync(new URL('../../public/contract.json',import.meta.url),'utf8'));
const contract=new Contract(address,artifact.abi,provider),own=contract.connect(new VoidSigner(owner,provider)),outsider=contract.connect(new VoidSigner(qa,provider));
const checks=[];
async function rejected(label,fn,reason){try{await fn();checks.push({label,ok:false,expected:reason,actual:'call succeeded'});}catch(e){const detail=[e.reason,e.shortMessage,e.message,e.info?.error?.message].filter(Boolean).join(' ');checks.push({label,ok:detail.includes(reason),expected:reason,actual:e.reason||e.shortMessage||e.message});}}
try{
 const chainId=Number((await provider.getNetwork()).chainId);if(chainId!==71)throw Error('Wrong network');
 if(mode==='draft'){
  await rejected('未发布活动不能投票（eth_call）',()=>own.vote.staticCall(id,0),'NotPublished');
  await rejected('空名单不能发布（eth_call）',()=>own.publishElection.staticCall(id),'NoVoters');
 }
 if(mode==='scheduled'){
  await rejected('发布后不能修改名单（eth_call）',()=>own.setEligibility.staticCall(id,[owner],false),'RulesFrozen');
  await rejected('开始前不能投票（eth_call）',()=>own.vote.staticCall(id,0),'VotingClosed');
 }
 if(mode==='active'){
  await rejected('无资格地址不能投票（eth_call）',()=>outsider.vote.staticCall(id,0),'NotEligible');
  await rejected('无效选项不能投票（eth_call）',()=>own.vote.staticCall(id,99),'InvalidOption');
 }
 if(mode==='voted'){
  await rejected('同场重复投票被拒绝（eth_call）',()=>own.vote.staticCall(id,1),'AlreadyVoted');
  await rejected('无资格地址仍被拒绝（eth_call）',()=>outsider.vote.staticCall(id,0),'NotEligible');
 }
 if(mode==='ended')await rejected('截止后不能投票（eth_call）',()=>own.vote.staticCall(id,0),'VotingClosed');
 const report={at:new Date().toISOString(),network:chainId,scope:'read-only eth_call on real Conflux testnet; no rejected transaction was broadcast',mode,election:await readElection(contract,id),checks};
 fs.writeFileSync(new URL(`checks-${mode}.json`,import.meta.url),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(checks.some(c=>!c.ok))process.exitCode=1;
}finally{provider.destroy();}
