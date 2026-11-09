import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Contract,VoidSigner} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
const provider=new ManagedRpcProvider('https://evmtestnet.confluxrpc.com');
const deployed=JSON.parse(fs.readFileSync('public/deployment.conflux.json','utf8'));
const artifact=JSON.parse(fs.readFileSync('public/contract.json','utf8'));
const base=new Contract(deployed.address,artifact.abi,provider);
const outsiderAddress='0x938aFD15de6BfEf8972150DCCcC74Ea4102e8D26';
const outsider=base.connect(new VoidSigner(outsiderAddress,provider));
const creator=base.connect(new VoidSigner(deployed.admin,provider));
const checks=[];
async function reject(label,fn,expected){
 try{await fn();assert.fail('Call unexpectedly accepted');}
 catch(error){const text=[error.reason,error.shortMessage,error.message,error.info?.error?.message].filter(Boolean).join(' ');assert(text.includes(expected),text);checks.push({label,expected,denied:true});}
}
try{
 assert.equal(Number((await provider.getNetwork()).chainId),71);
 await reject('Ordinary account cannot grant organizer role',()=>outsider.setOrganizer.staticCall(outsiderAddress,true),'NotAdmin');
 await reject('Published eligibility is frozen',()=>creator.setEligibility.staticCall(2,[outsiderAddress],true),'RulesFrozen');
 await reject('Ended election rejects new vote',()=>creator.vote.staticCall(2,0),'VotingClosed');
 await reject('Ordinary account cannot publish another creator election',()=>outsider.publishElection.staticCall(2),'NotCreator');
 const result={at:new Date().toISOString(),scope:'Read-only eth_call on public testnet; no transaction broadcast',contract:deployed.address,checks,ok:true};
 fs.writeFileSync('docs/full-retest-20261105/read-guards.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{provider.destroy();}
