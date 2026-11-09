import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet} from 'ethers';
import {createApp} from '../server/app.mjs';
let app,base;const origin='https://vote.example';
before(async()=>{app=createApp({dbPath:':memory:',origin});await new Promise(r=>app.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${app.address().port}`;});
after(async()=>{app.closeAllConnections();await new Promise(r=>app.close(r));});
async function request(path,body,token){return fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});}
test('资料服务健康检查，不保存投票权威数据',async()=>{const r=await request('/api/health');assert.equal(r.status,200);assert.equal((await r.json()).votingAuthority,'smart-contract');});
test('匿名请求不能读写钱包资料',async()=>{assert.equal((await request('/api/profile')).status,401);});
test('跨域请求被拒绝',async()=>{const r=await fetch(base+'/api/health',{headers:{Origin:'https://evil.example'}});assert.equal(r.status,403);});
test('钱包归属签名登录、SQLite 昵称保存及一次性 nonce 防重放',async()=>{const w=Wallet.createRandom();const challenge=await(await request('/api/auth/challenge',{address:w.address})).json();assert(challenge.message.includes(origin));const signature=await w.signMessage(challenge.message);const r=await request('/api/auth/verify',{nonce:challenge.nonce,signature});assert.equal(r.status,200);const {token}=await r.json();const put=await fetch(base+'/api/profile',{method:'PUT',headers:{'Content-Type':'application/json',Origin:origin,Authorization:'Bearer '+token},body:JSON.stringify({displayName:'测试投票者'})});assert.equal(put.status,200);assert.equal((await(await request('/api/profile',null,token)).json()).displayName,'测试投票者');assert.equal((await request('/api/auth/verify',{nonce:challenge.nonce,signature})).status,401);});
test('错误钱包签名不能登录其他地址',async()=>{const w=Wallet.createRandom(),other=Wallet.createRandom();const c=await(await request('/api/auth/challenge',{address:w.address})).json();const signature=await other.signMessage(c.message);assert.equal((await request('/api/auth/verify',{nonce:c.nonce,signature})).status,401);});
test('请求体大小限制',async()=>{const r=await request('/api/auth/challenge',{address:'x'.repeat(9000)});assert.equal(r.status,413);});
