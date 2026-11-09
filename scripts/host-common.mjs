import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp} from '../server/app.mjs';
import {backupDatabase} from '../server/backup.mjs';
export const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export async function startHost({demo=false}={}){
  const directory=path.join(project,'data'),configPath=path.join(directory,'host-config.json');
  const config=fs.existsSync(configPath)?JSON.parse(fs.readFileSync(configPath,'utf8')):{};
  const origin=config.origin||'https://chainvote-campus-2026.pages.dev';
  const port=Number(config.port||8787);
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local API port');
  const dbPath=path.join(directory,demo?'host-demo.sqlite':'app.sqlite');
  fs.mkdirSync(directory,{recursive:true});
  const backupPath=await backupDatabase(dbPath,path.join(directory,'backups'));
  const dist=path.join(project,'dist');
  const build=JSON.parse(fs.readFileSync(path.join(dist,'release-policy.json'),'utf8'));
  if(build.official!==true)throw Error('Only an official build may be served through the host entry');
  const app=createApp({dbPath,origin,origins:config.extraOrigins||[],trustCloudflare:true,staticDir:dist,dataScope:demo?'demo':'host'});
  await new Promise((resolve,reject)=>{app.once('error',reject);app.listen(port,'127.0.0.1',resolve);});
  return {app,origin,port,dbPath,backupPath};
}
