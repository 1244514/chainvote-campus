import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Contract} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
import {checkFisco} from '../../src/networks.js';
import {matchesRuntime,auditElection,readElection} from '../../src/chain.js';
const artifact=JSON.parse(fs.readFileSync('public/contract.json'));
const deployment=JSON.parse(fs.readFileSync('public/deployment.fisco.json'));
const providers=[18545,18546,18547,18548].map(port=>new ManagedRpcProvider('http://127.0.0.1:'+port,undefined,{cacheTimeout:-1}));
try{
 const nodes=await Promise.all(providers.map(async(p,index)=>{const version=await checkFisco(p);const n=Number(BigInt(await p.send('eth_blockNumber',[])));const block=await p.getBlock(n);return {port:18545+index,version,block:n,hash:block.hash};}));
 assert(nodes.every(node=>node.block===nodes[0].block&&node.hash===nodes[0].hash));
 const c=new Contract(deployment.address,artifact.abi,providers[1]);assert(matchesRuntime(await providers[1].getCode(deployment.address),artifact));
 assert.equal((await c.admin()).toLowerCase(),deployment.admin.toLowerCase());
 const count=Number(await c.electionCount()),election=await readElection(c,2),audit=await auditElection(c,providers[1],2);assert(audit.ok);
 const result={at:new Date().toISOString(),scope:'Real WSL FISCO BCOS 3.16.4 read-only verification; no fresh deployment or vote transaction',chainId:20200,nodes,runtimeMatched:true,admin:deployment.admin,electionCount:count,election2:election,audit};
 fs.writeFileSync('docs/full-retest-20261105/fisco-live.json',JSON.stringify(result,null,2));console.log(JSON.stringify({ok:true,chainId:20200,nodeCount:nodes.length,synchronizedBlock:nodes[0].block,counts:audit.counts}));
}finally{providers.forEach(p=>p.destroy());}
