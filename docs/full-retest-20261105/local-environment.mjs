import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import ganache from 'ganache';
import {createServer} from 'vite';
import {createApp} from '../../server/app.mjs';
const root=process.cwd(),folder=path.join(root,'test-results/full-retest-20261105');
const chain=ganache.server({chain:{chainId:31337,hardfork:'shanghai'},wallet:{deterministic:true,totalAccounts:3},logging:{quiet:true}});
await chain.listen(0,'127.0.0.1');
const rpc='http://127.0.0.1:'+chain.address().port;
const backend=createApp({dbPath:path.join(folder,'profiles.sqlite'),origin:'http://127.0.0.1:5187'});await new Promise(r=>backend.listen(0,'127.0.0.1',r));
// Test-only Vite adapter: add an explicitly named disposable network. The
// production source and public deployment configuration are not modified.
const testNetwork={name:'full-retest-disposable-network',transform(code,id){if(id.replaceAll('\\','/').split('?')[0].endsWith('/src/networks.js'))return code.replace('export const NETWORKS = {',`export const NETWORKS = {\nlocal:{chainId:31337,name:'隔离 Ganache EVM 验收环境',hex:'0x7a69',rpc:'${rpc}',explorer:'',currency:'本地测试 ETH'},`);}};
const app=await createServer({root,mode:'maintenance',plugins:[testNetwork],server:{host:'127.0.0.1',port:5187,strictPort:true,proxy:{'/api':'http://127.0.0.1:'+backend.address().port}}});await app.listen();
const control=http.createServer((req,res)=>{if(req.headers.origin||req.method!=='POST'||req.url!=='/stop'){res.writeHead(403);return res.end();}res.end('stopping',()=>void shutdown());});await new Promise(r=>control.listen(0,'127.0.0.1',r));
let stopped=false;async function shutdown(){if(stopped)return;stopped=true;await app.close();await chain.close();backend.closeAllConnections();backend.close();control.close(()=>process.exit(0));}
const state={pid:process.pid,rpc,chainId:31337,app:'http://127.0.0.1:5187',url:'http://127.0.0.1:5187/?network=local&rpc='+encodeURIComponent(rpc),controlPort:control.address().port,scope:'Disposable local Ganache chain and explicit maintenance Vite frontend; no public chain writes'};
fs.writeFileSync(path.join(folder,'local-environment.json'),JSON.stringify(state,null,2));console.log(JSON.stringify(state));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>void shutdown());
