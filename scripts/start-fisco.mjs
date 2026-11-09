import {spawn} from 'node:child_process';
// Start BCOS nodes separately. Never substitute Ganache for FISCO BCOS.
const children=[['server/index.mjs'],['node_modules/vite/bin/vite.js','--host','127.0.0.1']]
  .map(args=>spawn(process.execPath,args,{stdio:'inherit'}));
console.log('Frontend: select Conflux eSpace Testnet (71) for public testing, or start your own BCOS nodes for FISCO (20200).');
let closing=false;
function stop(code=0){if(closing)return;closing=true;children.forEach(c=>c.kill());process.exitCode=code;}
for(const c of children){c.on('error',e=>{console.error(e.message);stop(1);});c.on('exit',code=>stop(code??0));}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>stop());
