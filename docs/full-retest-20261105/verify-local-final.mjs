import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JsonRpcProvider,Contract} from 'ethers';
import {auditElection,matchesRuntime} from '../../src/chain.js';
const actors=JSON.parse(fs.readFileSync('docs/full-retest-20261105/actors.json'));
const fixture=JSON.parse(fs.readFileSync('test-results/full-retest-20261105/local-environment.json'));
const downloads=JSON.parse(fs.readFileSync('docs/full-retest-20261105/download-paths.json'));
const artifact=JSON.parse(fs.readFileSync('public/contract.json'));
const p=new JsonRpcProvider(fixture.rpc,undefined,{cacheTimeout:-1,batchMaxCount:1});
try{
 assert.equal(Number((await p.getNetwork()).chainId),31337);
 const c=new Contract(actors.contract,artifact.abi,p);assert(matchesRuntime(await p.getCode(actors.contract),artifact));
 assert.equal((await c.admin()).toLowerCase(),actors.admin.toLowerCase());assert.equal(await c.organizers(actors.organizer),false);
 assert.equal(await c.eligible(1,actors.admin),false);assert.equal(await c.eligible(1,actors.organizer),false);assert.equal(await c.eligible(1,actors.voter),true);
 assert.equal(await c.hasVoted(1,actors.voter),true);assert.equal(Number(await c.getPhase(1)),3);
 const audit=await auditElection(c,p,1);assert(audit.ok);assert.deepEqual(audit.counts,[1,0]);
 const receipt=JSON.parse(fs.readFileSync(downloads.receipt));assert.equal(receipt.transactionHash,audit.logs[0].transactionHash);assert.equal(receipt.voter.toLowerCase(),actors.voter.toLowerCase());
 const savedAudit=JSON.parse(fs.readFileSync(downloads.audit));assert(savedAudit.ok);assert.deepEqual(savedAudit.counts,[1,0]);
 const tx=await p.getTransaction(audit.logs[0].transactionHash);assert.equal(tx.from.toLowerCase(),actors.voter.toLowerCase());
 fs.copyFileSync(downloads.receipt,'docs/full-retest-20261105/downloaded-receipt.json');fs.copyFileSync(downloads.audit,'docs/full-retest-20261105/downloaded-local-audit.json');
 const result={at:new Date().toISOString(),scope:'Isolated Ganache EVM; browser-generated wallets and signed transactions; test-only network adapter',chainId:31337,runtimeMatched:true,organizerRevoked:true,creatorAndAdminNotEligible:true,voterVoted:true,electionEnded:true,receiptAndAuditDownloadsMatchChain:true,voteHash:tx.hash,voteNonce:tx.nonce,audit};
 fs.writeFileSync('docs/full-retest-20261105/local-final.json',JSON.stringify(result,null,2));console.log(JSON.stringify({ok:true,scope:result.scope,counts:audit.counts,block:audit.snapshotBlock,voteHash:tx.hash}));
}finally{p.destroy();}
