import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Contract,VoidSigner,formatEther} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
import {readElection,queryLogs,auditElection} from '../../src/chain.js';
import {waitForReceipt} from '../../src/receipt.js';
const folder='docs/mobile-public-20261105/';
const deployment=JSON.parse(fs.readFileSync('public/deployment.conflux.json'));
const artifact=JSON.parse(fs.readFileSync('public/contract.json'));
const plan=JSON.parse(fs.readFileSync(folder+'plan.json'));
const preparation=JSON.parse(fs.readFileSync(folder+'published.json'));
const p=new ManagedRpcProvider(deployment.rpc,undefined,{cacheTimeout:-1});
try{
 assert.equal(Number((await p.getNetwork()).chainId),71);
 const c=new Contract(deployment.address,artifact.abi,p),id=3;
 const snapshot=Number(BigInt(await p.send('eth_blockNumber',[])));
 const election=await readElection(c,id,snapshot),vote=await c.getVote(id,plan.phone,{blockTag:snapshot});assert.equal(vote[0],true);
 const from=preparation.actions.find(row=>row.action==='created').block;
 const logs=await queryLogs(c,c.filters.VoteCast(id),from,snapshot);assert.equal(logs.length,1);
 const log=logs[0];assert.equal(log.args.voter.toLowerCase(),plan.phone.toLowerCase());assert.equal(Number(log.args.optionId),Number(vote[1]));
 assert.equal(election.totalVotes,1);assert.deepEqual(election.counts,[1,0]);assert.equal(Number(vote[1]),0);
 assert(Number(log.args.timestamp)>=election.startsAt&&Number(log.args.timestamp)<election.endsAt);
 const receipt=await waitForReceipt(p,log.transactionHash),transaction=await p.getTransaction(log.transactionHash);assert.equal(receipt.status,1);
 assert.equal(transaction.from.toLowerCase(),plan.phone.toLowerCase());assert.equal(transaction.to.toLowerCase(),deployment.address.toLowerCase());
 const parsed=c.interface.parseTransaction({data:transaction.data});assert.equal(parsed.name,'vote');assert.equal(Number(parsed.args[0]),id);assert.equal(Number(parsed.args[1]),0);
 const raw=receipt.raw;assert(raw.logs.some(entry=>entry.address.toLowerCase()===deployment.address.toLowerCase()));
 let repeatDenied=false;
 try{await c.connect(new VoidSigner(plan.phone,p)).vote.staticCall(id,1);}
 catch(error){const detail=[error.reason,error.message,error.shortMessage,error.info?.error?.message].join(' ');assert(detail.includes('AlreadyVoted'));repeatDenied=true;}
 assert(repeatDenied);
 const quick={verifiedAt:new Date().toISOString(),scope:'Independent read-only RPC confirmation of phone-reported public-testnet vote',chainId:71,contract:deployment.address,electionId:id,phone:plan.phone,optionIndex:0,optionText:election.options[0],transactionHash:log.transactionHash,receiptStatus:receipt.status,blockNumber:receipt.blockNumber,blockHash:receipt.blockHash,voteTimestamp:Number(log.args.timestamp),confirmationsAtSnapshot:snapshot-receipt.blockNumber+1,chainCounts:election.counts,chainTotal:election.totalVotes,eventCount:logs.length,repeatVoteDeniedByReadOnlyCall:repeatDenied,gasUsed:String(BigInt(raw.gasUsed)),gasPrice:String(BigInt(raw.effectiveGasPrice)),gasUsedTimesGasPriceCFX:formatEther(BigInt(raw.gasUsed)*BigInt(raw.effectiveGasPrice)),snapshotBlock:snapshot,explorer:'https://evmtestnet.confluxscan.org/tx/'+log.transactionHash};
 fs.writeFileSync(folder+'vote-confirmed.json',JSON.stringify(quick,null,2));console.log(JSON.stringify({phoneVoteConfirmed:true,transactionHash:quick.transactionHash,block:quick.blockNumber,option:quick.optionText,counts:quick.chainCounts,repeatDenied}));
 let lastProgress=0;
 const audit=await auditElection(c,p,id,(done,total)=>{if(done-lastProgress>=100000||done===total){console.log(JSON.stringify({auditProgress:done,to:total}));lastProgress=done;}});
 assert(audit.ok);assert.deepEqual(audit.counts,[1,0]);assert.equal(audit.logs.length,1);assert.equal(audit.logs[0].transactionHash,quick.transactionHash);
 fs.writeFileSync(folder+'final-public-audit.json',JSON.stringify({verifiedAt:new Date().toISOString(),scope:'Full scan from contract deployment block using project auditElection against real Conflux public testnet',...audit},null,2));
 console.log(JSON.stringify({fullAuditOk:true,snapshot:audit.snapshotBlock,counts:audit.counts,uniqueVoters:audit.uniqueVoters}));
}finally{p.destroy();}
