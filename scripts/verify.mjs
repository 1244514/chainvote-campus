import fs from 'node:fs';
import {Contract,JsonRpcProvider} from 'ethers';
import {auditElection,matchesRuntime} from '../src/chain.js';
const [address,idText]=process.argv.slice(2);const rpc=process.env.RPC_URL??'http://127.0.0.1:18545';
if(!address||!idText)throw Error('Usage: npm run verify -- CONTRACT_ADDRESS ELECTION_ID (optional RPC_URL env)');
const artifact=JSON.parse(fs.readFileSync('artifacts/CampusVoting.json'));
const provider=new JsonRpcProvider(rpc,undefined,{batchMaxCount:1});
try{if(!matchesRuntime(await provider.getCode(address),artifact))throw Error('Runtime bytecode mismatch');const contract=new Contract(address,artifact.abi,provider);const report=await auditElection(contract,provider,Number(idText));console.log(JSON.stringify({chainId:Number((await provider.getNetwork()).chainId),contract:address,...report},null,2));if(!report.ok)process.exitCode=1;}finally{provider.destroy();}
