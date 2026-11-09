import {spawn} from 'node:child_process';
import fs from 'node:fs';
const npm=process.platform==='win32'?'npm.cmd':'npm';
const run=(args)=>spawn(process.execPath,args,{stdio:'inherit'});
const chain=run(['scripts/local-chain.mjs']);
const wait=async(url)=>{for(let i=0;i<40;i++){try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]})});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw Error('Local chain did not start');};
await wait('http://127.0.0.1:8545');
const {JsonRpcProvider}=await import('ethers');const p=new JsonRpcProvider('http://127.0.0.1:8545');
let valid=false;try{const d=JSON.parse(fs.readFileSync('deployments/local.json'));valid=(await p.getCode(d.address))!=='0x';}catch{}
await p.destroy();
if(!valid){const deploy=run(['scripts/deploy.mjs','--local']);await new Promise((resolve,reject)=>deploy.on('exit',c=>c===0?resolve():reject(Error('Deploy failed'))));}
const backend=run(['server/index.mjs']);
const frontend=run(['node_modules/vite/bin/vite.js','--host','127.0.0.1']);
const children=[chain,backend,frontend];
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{children.forEach(c=>c.kill());process.exit();});
