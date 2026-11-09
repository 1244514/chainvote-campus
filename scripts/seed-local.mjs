import fs from 'node:fs';
import {JsonRpcProvider,Contract} from 'ethers';
import {auditElection} from '../src/chain.js';
const provider=new JsonRpcProvider('http://127.0.0.1:8545',undefined,{cacheTimeout:-1,batchMaxCount:1});provider.pollingInterval=40;
try {
  if((await provider.getNetwork()).chainId!==31337n)throw Error('Seed is only allowed on local chain 31337');
  const d=JSON.parse(fs.readFileSync('deployments/local.json')),a=JSON.parse(fs.readFileSync('artifacts/CampusVoting.json'));
  const signers=await Promise.all(Array.from({length:8},(_,i)=>provider.getSigner(i)));
  const c=new Contract(d.address,a.abi,signers[0]);if(Number(await c.electionCount())!==0)throw Error('Seed skipped: contract already contains elections');
  const addresses=await Promise.all(signers.map(s=>s.getAddress()));
  const now=async()=>{await provider.send('evm_mine',[]);return Number((await provider.getBlock('latest')).timestamp);};
  const advance=async n=>{await provider.send('evm_increaseTime',[n]);await provider.send('evm_mine',[]);};
  const votes=[];
  const create=async(title,description,options,start,end,publish=true)=>{await(await c.createElection(title,description,options,start,end)).wait();const id=Number(await c.electionCount());await(await c.setEligibility(id,addresses,true)).wait();if(publish)await(await c.publishElection(id)).wait();return id;};
  let t=await now();let id=await create('校园公共空间改造方案','本地链演示活动。全部票数来自真实 EVM 交易，仅用于课程测试。',['阅读与自习区','社团共享空间','运动休闲区'],t+10,t+80);
  await advance(11);for(let i=1;i<=5;i++){const r=await(await c.connect(signers[i]).vote(id,i%3)).wait();votes.push({electionId:id,voter:addresses[i],transactionHash:r.hash,blockNumber:r.blockNumber});}await advance(70);
  t=await now();id=await create('校园文化节主题，由你决定','选择你最期待的文化节主题。每个已登记地址一票，选择公开记录在本地测试链。',['城市与自然','科技与想象','传统与新生'],t+10,t+7*86400);
  await advance(11);for(let i=1;i<=4;i++){const r=await(await c.connect(signers[i]).vote(id,i%3)).wait();votes.push({electionId:id,voter:addresses[i],transactionHash:r.hash,blockNumber:r.blockNumber});}
  t=await now();await create('下一场技术分享，你来选题','本地链演示：活动尚未开始，合约会拒绝提前投票。',['智能合约入门','Web3 全栈实践','密码学与隐私'],t+3600,t+3*86400);
  t=await now();await create('社团年度活动计划','本地链演示草稿。组织方核对名单后才能发布，草稿状态不能投票。',['开源项目共创','技术交流沙龙','校园创意挑战'],t+3600,t+5*86400,false);
  const report=await auditElection(c,provider,2);
  fs.mkdirSync('docs',{recursive:true});fs.writeFileSync('docs/LOCAL_VERIFICATION.json',JSON.stringify({scope:'LOCAL EVM ONLY — NOT SEPOLIA',chainId:31337,deployment:d,transactions:votes,audit:report},null,2));
  console.log('Seeded 4 on-chain elections and 9 actual vote transactions. Audit passed:',report.ok);
}finally{provider.destroy();}
