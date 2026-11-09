import fs from 'node:fs';
import {Contract} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
import {auditElection} from '../../src/chain.js';
const plan=JSON.parse(fs.readFileSync(new URL('plan.json',import.meta.url),'utf8'));
const provider=new ManagedRpcProvider('https://evmtestnet.confluxrpc.com');
try{
 const artifact=JSON.parse(fs.readFileSync(new URL('../../public/contract.json',import.meta.url),'utf8'));
 const report={source:'Direct read-only RPC verification, not a browser download',at:new Date().toISOString(),chainId:71,contract:plan.contract,...await auditElection(new Contract(plan.contract,artifact.abi,provider),provider,2)};
 fs.writeFileSync(new URL('final-audit-rpc.json',import.meta.url),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));if(!report.ok)process.exitCode=1;
}finally{provider.destroy();}
