import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {qrImage} from '../src/applications.js';

const policy=JSON.parse(fs.readFileSync('dist/release-policy.json','utf8'));
if(policy.mode!=='production'||!policy.official)throw Error('Expected production build');
const stage='releases/pages-clients-'+Date.now();
const download=stage+'/download';
fs.mkdirSync(download,{recursive:true});
const assets=fs.readdirSync('dist/assets');
if(!assets.every(file=>/^[a-zA-Z0-9_-]+\.(js|css)$/.test(file)))throw Error('Unexpected asset');
for(const item of ['index.html','recovery.html','contract.json','deployment.conflux.json','assets']){
  fs.cpSync('dist/'+item,stage+'/'+item,{recursive:true});
}
const files={apk:'ChainVote-2.0.0-android.apk',exe:'ChainVote-2.0.0-win-x64.exe'};
let html=fs.readFileSync('clients/download.html','utf8');
let sum='',headers='';
for(const [ext,name] of Object.entries(files)){
  const bytes=fs.readFileSync('releases/clients/'+name);
  if((ext==="exe"&&bytes.length>25*1024*1024)||bytes.subarray(0,2).toString()!==(ext==='apk'?'PK':'MZ'))throw Error('Check '+name);
  const digest=createHash('sha256').update(bytes).digest('hex');
  html=html.replace('{{'+ext+'}}',name).replace('{{'+ext+'Size}}',(bytes.length/1048576).toFixed(1)+' MiB')
    .replace('{{'+ext+'Hash}}',digest);
  sum+=digest+'  '+name+'\n';
  if(ext==='apk'){
    const size=20*1024*1024,parts=[];
    for(let i=0;i<bytes.length;i+=size){
      const file='android-'+digest.slice(0,16)+'-'+parts.length+'.bin';
      const chunk=bytes.subarray(i,i+size);
      fs.writeFileSync(path.join(download,file),chunk);
      parts.push({file,size:chunk.length});
    }
    fs.writeFileSync('clients/apk-manifest.json',JSON.stringify({name,digest,length:bytes.length,parts},null,2));
    continue;
  }
  headers+=`/download/${name}\n  Content-Type: ${ext==='apk'?'application/vnd.android.package-archive':'application/octet-stream'}\n  Content-Disposition: attachment; filename="${name}"\n  X-Content-Type-Options: nosniff\n  Cache-Control: public, max-age=300\n`;
  fs.writeFileSync(path.join(download,name),bytes);
}
if(html.includes('{{'))throw Error('Missing download metadata');
fs.writeFileSync(stage+'/_headers',headers);
fs.writeFileSync(download+'/index.html',html);
fs.writeFileSync(download+'/SHA256SUMS.txt',sum);
fs.writeFileSync(download+'/qr.gif',Buffer.from(qrImage('https://chainvote-campus-2026.pages.dev/download/').split(',')[1],'base64'));
console.log(stage);
