import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Wallet} from 'ethers';
const phase=process.argv[2];
if(!['before','after','offline'].includes(phase))throw Error('Use before, after or offline');
const origin=JSON.parse(fs.readFileSync('data/host-fixed.json','utf8')).publicUrl.replace(/\/$/,'');
const site='https://chainvote-campus-2026.pages.dev';
const request=(route,{method='GET',body,token,source=site}={})=>fetch(origin+route,{method,headers:{Origin:source,...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
if(phase==='offline'){
 const response=await request('/api/health');assert.equal(response.status,503);assert.equal(response.headers.get('access-control-allow-origin'),site);
 fs.writeFileSync('docs/fixed-gateway-20261102/offline.json',JSON.stringify({at:new Date().toISOString(),publicUrl:origin,status:503,allowedOrigin:site,ok:true},null,2));
 console.log('Host-offline response and CORS verified.');process.exit(0);
}
const healthResponse=await request('/api/health');assert.equal(healthResponse.status,200);
const health=await healthResponse.json();assert.equal(health.dataScope,'host');assert.equal(health.storage,'sqlite');
assert.equal(healthResponse.headers.get('access-control-allow-origin'),site);
assert.equal((await request('/api/profile')).status,401);
assert.equal((await request('/api/health',{source:'https://untrusted.example'})).status,403);
for(const route of ['/data/app.sqlite','/.env','/server/app.mjs','/api/local/fund'])assert.equal((await request(route)).status,404);
const fixturePath='test-results/fixed-gateway-20261102/remote-client-keystore.json';
const password='Disposable-fixed-api-fixture-20261102!';
let wallet;
if(fs.existsSync(fixturePath))wallet=await Wallet.fromEncryptedJson(fs.readFileSync(fixturePath,'utf8'),password);
else{wallet=Wallet.createRandom();fs.writeFileSync(fixturePath,await wallet.encrypt(password));}
const login=async wallet=>{
 const challengeResponse=await request('/api/auth/challenge',{method:'POST',body:{address:wallet.address}});assert.equal(challengeResponse.status,200);
 const challenge=await challengeResponse.json();assert(challenge.message.startsWith('ChainVote wallet profile sign-in\nOrigin: '+site));
 const proof={nonce:challenge.nonce,signature:await wallet.signMessage(challenge.message)};
 const verified=await request('/api/auth/verify',{method:'POST',body:proof});assert.equal(verified.status,200);
 const {token}=await verified.json();assert.equal((await request('/api/auth/verify',{method:'POST',body:proof})).status,401);return token;
};
const token=await login(wallet),nickname='固定入口重启持久化验收';
if(phase==='before')assert.equal((await request('/api/profile',{method:'PUT',body:{displayName:nickname},token})).status,200);
const profile=await(await request('/api/profile',{token})).json();assert.equal(profile.address,wallet.address.toLowerCase());assert.equal(profile.displayName,nickname);
const other=Wallet.createRandom(),otherToken=await login(other);
const otherProfile=await(await request('/api/profile',{token:otherToken})).json();assert.equal(otherProfile.address,other.address.toLowerCase());assert.equal(otherProfile.displayName,'');
await request('/api/session',{method:'DELETE',token:otherToken});
assert.equal((await request('/api/session',{method:'DELETE',token})).status,200);assert.equal((await request('/api/profile',{token})).status,401);
const result={at:new Date().toISOString(),phase,publicUrl:origin,site,health,ok:true,wallet:wallet.address,profile,anonymousDenied:true,untrustedOriginDenied:true,privateFilesDenied:true,replayDenied:true,accountIsolation:true,logoutRevoked:true,persistentAfterRestart:phase==='after',scope:'Public HTTPS from administrator computer through Cloudflare; no independent second-device test'};
fs.writeFileSync('docs/fixed-gateway-20261102/api-'+phase+'.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({phase,ok:true,publicUrl:origin,persistentAfterRestart:phase==='after'}));
