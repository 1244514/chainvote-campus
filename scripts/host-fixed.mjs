import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {project,startHost} from './host-common.mjs';
const statePath=path.join(project,'data','host-fixed-state.json');
const action=process.argv[2]||'start';
async function controlRequest(state,route,method='GET'){
 return fetch('http://127.0.0.1:'+state.controlPort+route,{method,headers:{Authorization:'Bearer '+state.controlToken},signal:AbortSignal.timeout(5000)});
}

if(action==='stop'||action==='status'){
  if(!fs.existsSync(statePath)){console.log('Fixed host is not running.');process.exit(0);}
  const state=JSON.parse(fs.readFileSync(statePath,'utf8'));
  if(action==='status'){const {controlToken,controlPort,...safe}=state;try{if(state.status==='running'&&!(await controlRequest(state,'/status')).ok)safe.status='unavailable';}catch{safe.status='not-running';}console.log(JSON.stringify(safe,null,2));process.exit(0);}
  if(state.status!=='running'){console.log('Fixed host is stopped.');process.exit(0);}
  const response=await controlRequest(state,'/stop','POST');
  if(!response.ok)throw Error('Unable to stop the fixed host');console.log('Fixed host stopped. Database retained.');process.exit(0);
}
if(action!=='start')throw Error('Use start, status or stop');
if(fs.existsSync(statePath)){
 const previous=JSON.parse(fs.readFileSync(statePath,'utf8'));
 try{if(previous.status==='running'&&(await controlRequest(previous,'/status')).ok){console.log('Fixed host is already running: '+previous.publicUrl);process.exit(0);}}catch{}
}
const executable=path.join(project,'tools','cloudflared','cloudflared.exe');
if(!fs.existsSync(executable))throw Error('Install the verified Cloudflare cloudflared binary in tools/cloudflared first');
if(!fs.existsSync(path.join(project,'data','host-fixed-token.txt')))throw Error('Fixed tunnel credential file is missing');
const fixedConfig=JSON.parse(fs.readFileSync(path.join(project,'data','host-fixed.json'),'utf8'));
const configuredUrl=new URL(fixedConfig.publicUrl);
if(configuredUrl.protocol!=='https:'||!configuredUrl.hostname.endsWith('.workers.dev')||configuredUrl.username||configuredUrl.password||configuredUrl.pathname!=='/'||configuredUrl.search||configuredUrl.hash)throw Error('Invalid fixed gateway URL');
// Bind the loopback API first: a tunnel must never accidentally target an
// unrelated program already listening on this port.
const {app,port,dbPath}=await startHost();
const tunnel=spawn(executable,['tunnel','--no-autoupdate','run','--token-file',path.join(project,'data','host-fixed-token.txt')],{cwd:project,windowsHide:true,stdio:['ignore','pipe','pipe']});
let closing=false,publicUrl=configuredUrl.origin,logTail='',ready=false;
const controlToken=randomBytes(32).toString('hex');
const state={status:'starting',pid:process.pid,port,dbPath,startedAt:new Date().toISOString(),temporary:false};
const control=http.createServer((req,res)=>{
  if(req.headers.origin||req.headers.authorization!=='Bearer '+controlToken){res.writeHead(403);res.end();return;}
  if(req.method==='GET'&&req.url==='/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({service:'chainvote-host-control',pid:process.pid,status:state.status}));return;}
  if(req.method!=='POST'||req.url!=='/stop'){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}',()=>void stop());
});
await new Promise(resolve=>control.listen(0,'127.0.0.1',resolve));
function save(){fs.writeFileSync(statePath,JSON.stringify({...state,publicUrl,controlPort:control.address()?.port,controlToken},null,2));}
save();
async function stop(code=0){
  if(closing)return;closing=true;
  clearTimeout(timeout);tunnel.kill();app.closeAllConnections();control.closeAllConnections();
  await Promise.all([new Promise(r=>app.close(r)),new Promise(r=>control.close(r))]);
  fs.writeFileSync(statePath,JSON.stringify({...state,status:'stopped',publicUrl,stoppedAt:new Date().toISOString()},null,2));process.exit(code);
}
function onLog(bytes){
  const message=bytes.toString();logTail=(logTail+message).slice(-16000);
  process.stderr.write(message);
  const match=logTail.match(/Registered tunnel connection/);
  if(match&&!ready){
    ready=true;state.status='running';save();clearTimeout(timeout);
    console.log('\nFixed API address: '+publicUrl+'\nHost database: data/app.sqlite\nStop: npm run fixed:stop');
  }
}
const timeout=setTimeout(()=>{console.error('Named tunnel did not connect within 60 seconds.');void stop(1);},60000);
tunnel.stdout.on('data',onLog);tunnel.stderr.on('data',onLog);
tunnel.on('error',error=>{console.error(error.message);void stop(1);});
tunnel.on('exit',code=>{if(!closing)void stop(code||1);});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>void stop());
process.on('uncaughtException',error=>{console.error(error.message);void stop(1);});
process.on('unhandledRejection',error=>{console.error(error?.message||'Unexpected host error');void stop(1);});
process.on('exit',()=>{if(!tunnel.killed)tunnel.kill();});
