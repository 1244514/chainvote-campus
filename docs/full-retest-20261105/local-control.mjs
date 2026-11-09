import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JsonRpcProvider,parseEther,Contract} from 'ethers';
const fixture=JSON.parse(fs.readFileSync('test-results/full-retest-20261105/local-environment.json'));
assert.equal(new URL(fixture.rpc).hostname,'127.0.0.1');
const provider=new JsonRpcProvider(fixture.rpc,undefined,{batchMaxCount:1,cacheTimeout:-1});provider.pollingInterval=30;
const actors=JSON.parse(fs.readFileSync('docs/full-retest-20261105/actors.json'));
const command=process.argv[2];
try{
 assert.equal(Number((await provider.getNetwork()).chainId),31337);
 if(command==='fund'){
  const faucet=await provider.getSigner(0);
  for(const key of process.argv.slice(3)){const address=actors[key];assert(address);const receipt=await(await faucet.sendTransaction({to:address,value:parseEther('5')})).wait();console.log(JSON.stringify({actor:key,address,localFundingBlock:receipt.blockNumber}));}
 }else if(['start','end'].includes(command)){
  const artifact=JSON.parse(fs.readFileSync('public/contract.json'));
  const contract=new Contract(actors.contract,artifact.abi,provider),election=await contract.getElection(1);
  const target=Number(command==='start'?election.startsAt:election.endsAt)+1;
  const now=Number((await provider.getBlock('latest')).timestamp);
  if(target>now)await provider.send('evm_increaseTime',[target-now]);await provider.send('evm_mine',[]);
  console.log(JSON.stringify({phase:command,timestamp:Number((await provider.getBlock('latest')).timestamp),scope:'Local isolated chain clock only'}));
 }else throw Error('Use fund actor... / start / end');
}finally{provider.destroy();}
