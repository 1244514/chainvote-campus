// Runtime contract of the same-origin Pages Function relay:
// origin enforcement, header/IP forwarding, body limits, error mapping.
import test from 'node:test';
import assert from 'node:assert/strict';

const ORIGIN_OK='https://chainvote-campus-2026.pages.dev';
const TARGET='https://chainvote-host-api.1163557278.workers.dev';
const onRequest=(await import('../workers/legacy-pages-relay.mjs')).onRequest;

function upstream(){const calls=[];const impl=async input=>{const req=input instanceof Request?input:new Request(input);calls.push(req);return new Response(JSON.stringify({ok:true,echo:true}),{status:200,headers:{'Content-Type':'application/json'}});};impl.calls=calls;return impl;}

test('same-origin relay rejects foreign browser origins',async()=>{
  const res=await onRequest({request:new Request('https://site.pages.dev/api/health',{headers:{Origin:'https://evil.example'}}),env:{}});
  assert.equal(res.status,403);
});

test('same-origin relay rewrites Origin, forwards client IP and preserves path',async()=>{
  const up=upstream();
  const res=await onRequest({request:new Request('https://site.pages.dev/api/health',{headers:{Origin:ORIGIN_OK,'CF-Connecting-IP':'203.0.113.7'}}),env:{HOST_API_WORKER:{fetch:up}}});
  const body=await res.json();
  assert.equal(res.status,200);assert.equal(body.echo,true);
  const req=up.calls[0];
  assert.equal(new URL(req.url).origin,TARGET);
  assert.equal(new URL(req.url).pathname,'/api/health');
  assert.equal(req.headers.get('Origin'),ORIGIN_OK);
  assert.equal(req.headers.get('CF-Connecting-IP'),'203.0.113.7');
  assert.equal(res.headers.get('Cache-Control'),'no-store');
  assert.equal(res.headers.get('X-Content-Type-Options'),'nosniff');
});

test('same-origin relay keeps no-Origin callers and forwards Authorization',async()=>{
  const up=upstream();
  const res=await onRequest({request:new Request('https://site.pages.dev/api/profile'),env:{HOST_API_WORKER:{fetch:up}}});
  assert.equal(res.status,200);
  const auth=upstream();
  await onRequest({request:new Request('https://site.pages.dev/api/profile',{headers:{Authorization:'Bearer t0k'}}),env:{HOST_API_WORKER:{fetch:auth}}});
  assert.equal(auth.calls[0].headers.get('Authorization'),'Bearer t0k');
});

test('same-origin relay moves POST bodies and query strings intact',async()=>{
  const up=upstream();
  const res=await onRequest({request:new Request('https://site.pages.dev/api/auth/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({a:1})}),env:{HOST_API_WORKER:{fetch:up}}});
  assert.equal((await up.calls[0].json()).a,1);assert.equal(res.status,200);
  const query=upstream();
  await onRequest({request:new Request('https://site.pages.dev/api/roster?page=2&x=1'),env:{HOST_API_WORKER:{fetch:query}}});
  assert.equal(new URL(query.calls[0].url).search,'?page=2&x=1');
});

test('same-origin relay enforces the 8192-byte limit before relaying',async()=>{
  const big=await onRequest({request:new Request('https://site.pages.dev/api/auth/verify',{method:'POST',headers:{'Content-Length':String(8193)},body:'x'.repeat(8193)}),env:{}});
  assert.equal(big.status,413);
  const edge=upstream();
  const ok=await onRequest({request:new Request('https://site.pages.dev/api/auth/verify',{method:'POST',headers:{'Content-Length':'8192'},body:'x'.repeat(8192)}),env:{HOST_API_WORKER:{fetch:edge}}});
  assert.equal(ok.status,200);
});

test('same-origin relay degrades to JSON 503 and passes upstream statuses through',async()=>{
  const down=await onRequest({request:new Request('https://site.pages.dev/api/health'),env:{HOST_API_WORKER:{fetch:async()=>{throw new Error('down');}}}});
  const body=await down.json();
  assert.equal(down.status,503);assert.equal(typeof body.error,'string');
  assert.match(down.headers.get('Content-Type')||'',/application\/json/);
  const denied=await onRequest({request:new Request('https://site.pages.dev/api/profile'),env:{HOST_API_WORKER:{fetch:async()=>new Response(JSON.stringify({error:'nope'}),{status:401})}}});
  assert.equal(denied.status,401);
});

test('same-origin relay works without a service binding via plain fetch',async()=>{
  const up=upstream();const real=globalThis.fetch;globalThis.fetch=up;
  try{const res=await onRequest({request:new Request('https://site.pages.dev/api/health'),env:{}});assert.equal(res.status,200);assert.equal(up.calls.length,1);}
  finally{globalThis.fetch=real;}
});
