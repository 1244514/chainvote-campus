import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Contract,formatEther} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
import {readElection,matchesRuntime} from '../../src/chain.js';
const deployment=JSON.parse(fs.readFileSync('public/deployment.conflux.json'));
const artifact=JSON.parse(fs.readFileSync('public/contract.json'));
const plan=JSON.parse(fs.readFileSync('docs/mobile-public-20261105/plan.json'));
const provider=new ManagedRpcProvider(deployment.rpc,undefined,{cacheTimeout:-1});
try{
 assert.equal(Number((await provider.getNetwork()).chainId),71);
 const contract=new Contract(deployment.address,artifact.abi,provider);assert(matchesRuntime(await provider.getCode(deployment.address),artifact));
 const id=Number(process.argv[2]||3),election=await readElection(contract,id);
 assert.equal(election.title,plan.title);assert.equal(election.organizer.toLowerCase(),deployment.admin.toLowerCase());
 assert.equal(election.startsAt,plan.startsAt);assert.equal(election.endsAt,plan.endsAt);assert.deepEqual(election.options,plan.options);
 assert.equal(election.published,true);assert.equal(election.eligibleCount,1);assert.equal(await contract.eligible(id,plan.phone),true);
 const vote=await contract.getVote(id,plan.phone);
 const snapshot=Number(BigInt(await provider.send('eth_blockNumber',[])));
 const creationBlock=267050280;
 const actions=[];
 for(const [name,filter] of [['created',contract.filters.ElectionCreated(id)],['eligibility',contract.filters.EligibilityChanged(id)],['published',contract.filters.ElectionPublished(id)]]){
  const logs=await contract.queryFilter(filter,creationBlock,snapshot);
  assert(logs.length>0);for(const log of logs)actions.push({action:name,transactionHash:log.transactionHash,block:log.blockNumber});
 }
 const result={at:new Date().toISOString(),chainId:71,contract:deployment.address,phone:plan.phone,phoneBalanceCFX:formatEther(await provider.getBalance(plan.phone)),election,phoneEligible:true,phoneHasVoted:vote[0],phoneChoice:vote[0]?Number(vote[1]):null,actions,link:'https://chainvote-campus-2026.pages.dev/?election='+id};
 fs.writeFileSync('docs/mobile-public-20261105/published.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{provider.destroy();}
