import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JsonRpcProvider,Contract} from 'ethers';
import {auditElection,matchesRuntime} from '../../src/chain.js';
const f=JSON.parse(fs.readFileSync('test-results/role-system-20261101/fixture.json','utf8'));
const a=JSON.parse(fs.readFileSync('docs/role-system-20261101/actors.json','utf8'));
const artifact=JSON.parse(fs.readFileSync('public/contract.json','utf8'));
const p=new JsonRpcProvider(f.rpc,undefined,{cacheTimeout:-1,batchMaxCount:1});
try{
 const c=new Contract(a.contract,artifact.abi,p);
 assert(matchesRuntime(await p.getCode(a.contract),artifact));
 assert.equal((await c.admin()).toLowerCase(),a.admin.toLowerCase());
 assert.equal(await c.organizers(a.organizer),false);
 assert.equal(await c.eligible(1,a.voter),true);assert.equal(await c.hasVoted(1,a.voter),true);
 assert.equal(await c.eligible(1,a.admin),false);
 const audit=await auditElection(c,p,1);assert(audit.ok);assert.deepEqual(audit.counts,[1,0]);
 const vote=await p.getTransaction(audit.logs[0].transactionHash);
 const result={at:new Date().toISOString(),scope:'LOCAL GANACHE EVM ONLY; actual browser-created wallets and transactions',runtimeMatched:true,admin:a.admin,organizerRevoked:true,voterEligible:true,voterHasVoted:true,adminHasNoVoteEligibility:true,voteNonce:vote.nonce,audit};
 fs.writeFileSync('docs/role-system-20261101/local-chain-verified.json',JSON.stringify(result,null,2));console.log(JSON.stringify({ok:true,block:audit.snapshotBlock,counts:audit.counts}));
}finally{p.destroy();}
