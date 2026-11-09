import {test} from 'node:test';
import assert from 'node:assert/strict';
import gateway from '../workers/host-gateway.mjs';
const site='https://chainvote-campus-2026.pages.dev',base='https://gateway.example.workers.dev';
const request=(path,options={})=>new Request(base+path,{...options,headers:{Origin:site,...options.headers}});
test('固定入口在未绑定服务时明确503，不伪装数据库已在线',async()=>{
 const root=await gateway.fetch(request('/'),{});assert.equal(root.status,200);assert.equal((await root.json()).service,'chainvote-host-gateway');
 const health=await gateway.fetch(request('/api/health'),{});assert.equal(health.status,503);
});
test('未知路径、本机资金接口与错误方法不进入私有服务',async()=>{
 let calls=0;const env={HOST_API:{fetch:()=>{calls++;throw Error('Must not route');}}};
 for(const path of ['/data/app.sqlite','/server/app.mjs','/api/local/fund','/api/unknown'])assert.equal((await gateway.fetch(request(path),env)).status,404);
 assert.equal((await gateway.fetch(request('/api/profile',{method:'POST'}),env)).status,405);assert.equal(calls,0);
});
test('只接受可信网页来源，预检由入口处理而不访问主机',async()=>{
 const denied=await gateway.fetch(request('/api/health',{headers:{Origin:'https://untrusted.example'}}),{});assert.equal(denied.status,403);
 const preflight=await gateway.fetch(request('/api/profile',{method:'OPTIONS'}),{});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),site);
});
test('代理保留签名请求和身份头，过滤Cookie与用户伪造转发头',async()=>{
 let seen;const env={HOST_API:{fetch:async r=>{seen=r;return new Response('{"ok":true}',{status:200,headers:{'Content-Type':'application/json'}});}}};
 const result=await gateway.fetch(request('/api/auth/verify',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer disposable',Cookie:'private=not-forwarded','X-Forwarded-For':'fake'},body:'{"nonce":"test","signature":"test"}'}),env);
 assert.equal(result.status,200);assert.equal(seen.url,'http://chainvote-host.internal/api/auth/verify');assert.equal(await seen.text(),'{"nonce":"test","signature":"test"}');assert.equal(seen.headers.get('authorization'),'Bearer disposable');assert.equal(seen.headers.get('cookie'),null);assert.equal(seen.headers.get('x-forwarded-for'),null);assert.equal(result.headers.get('cache-control'),'no-store');
});
test('转发目标固定，查询参数不能指定其他地址',async()=>{
 let target;const result=await gateway.fetch(request('/api/profile?target=http://other.local:9999'),{HOST_API:{fetch:async r=>{target=new URL(r.url);return new Response('{}');}}});
 assert.equal(result.status,200);assert.equal(target.hostname,'chainvote-host.internal');
});
test('超长固定和流式请求均被限制在8KiB以内',async()=>{
 const env={HOST_API:{fetch:()=>assert.fail('Oversized body forwarded')}};
 assert.equal((await gateway.fetch(request('/api/auth/verify',{method:'POST',headers:{'Content-Length':'9000'},body:'x'}),env)).status,413);
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(4096));c.enqueue(new Uint8Array(4097));c.close();}});
 const streamed=new Request(base+'/api/auth/verify',{method:'POST',headers:{Origin:site},body:stream,duplex:'half'});
 assert.equal((await gateway.fetch(streamed,env)).status,413);
});
test('主机断开后返回可读503，并保留允许来源的CORS响应',async()=>{
 const result=await gateway.fetch(request('/api/health'),{HOST_API:{fetch:()=>{throw Error('Internal address detail');}}});
 assert.equal(result.status,503);assert.equal(result.headers.get('access-control-allow-origin'),site);assert(!(await result.text()).includes('Internal address'));
});
test('错误的正式来源配置失败关闭，不能扩大来源范围',async()=>{
 for(const FRONTEND_ORIGIN of ['http://example.com','https://user:pass@example.com','https://example.com/path'])assert.equal((await gateway.fetch(request('/api/health'),{FRONTEND_ORIGIN})).status,503);
});
