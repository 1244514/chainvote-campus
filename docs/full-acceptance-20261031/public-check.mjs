import fs from 'node:fs';
import {Contract} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
import {auditElection,matchesRuntime,readElection} from '../../src/chain.js';
const p=new ManagedRpcProvider('https://evmtestnet.confluxrpc.com');
try{
 const a=JSON.parse(fs.readFileSync('public/contract.json','utf8')),address='0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD',c=new Contract(address,a.abi,p);
 const chainId=Number((await p.getNetwork()).chainId);if(chainId!==71)throw Error('wrong chain');
 const report={at:new Date().toISOString(),scope:'Fresh read-only queries against actual public Conflux testnet',chainId,address,runtimeMatched:matchesRuntime(await p.getCode(address),a),admin:await c.admin(),electionCount:Number(await c.electionCount()),election1:await readElection(c,1),election2:await readElection(c,2)};
 fs.writeFileSync('docs/full-acceptance-20261031/public-read.json',JSON.stringify(report,null,2));
 report.audit2=await auditElection(c,p,2);fs.writeFileSync('docs/full-acceptance-20261031/public-read.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({chainId,admin:report.admin,runtimeMatched:report.runtimeMatched,auditOk:report.audit2.ok,snapshot:report.audit2.snapshotBlock,counts:report.audit2.counts}));
}finally{p.destroy();}
