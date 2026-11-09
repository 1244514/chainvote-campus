import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const state=JSON.parse(fs.readFileSync('data/host-demo-state.json','utf8'));
const files=['index.html','recovery.html','contract.json','deployment.conflux.json',...fs.readdirSync('dist/assets').filter(n=>/^[\w.-]+\.(js|css)$/.test(n)).map(n=>'assets/'+n)];
const hash=data=>createHash('sha256').update(data).digest('hex');
const results=await Promise.all(files.map(async file=>{const response=await fetch(state.publicUrl+'/'+file,{signal:AbortSignal.timeout(20000)});assert.equal(response.status,200);const data=Buffer.from(await response.arrayBuffer());assert.equal(hash(data),hash(fs.readFileSync('dist/'+file)));return {file,bytes:data.length,sha256:hash(data),matches:true};}));
fs.writeFileSync('docs/host-backend-20261102/public-build.json',JSON.stringify({at:new Date().toISOString(),origin:state.publicUrl,files:results},null,2));console.log(JSON.stringify({matchedFiles:results.length,url:state.publicUrl}));
