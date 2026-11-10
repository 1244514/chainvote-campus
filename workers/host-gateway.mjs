const routes=new Map([
  ['/api/health',['GET']],
  ['/api/auth/challenge',['POST']],
  ['/api/auth/verify',['POST']],
  ['/api/profile',['GET','PUT']],
  ['/api/session',['DELETE']],
  ['/api/roster',['GET','POST']]
]);
const maximumBody=8192;
const response=(status,data,origin)=>{
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
  if(origin){headers['Access-Control-Allow-Origin']=origin;headers.Vary='Origin';}
  return new Response(JSON.stringify(data),{status,headers});
};

export default {
  async fetch(request,env){
    const url=new URL(request.url),site=env.FRONTEND_ORIGIN||'https://chainvote-campus-2026.pages.dev';
    let origin;
    try{const parsed=new URL(site);if(parsed.origin!==site||parsed.protocol!=='https:'||parsed.username||parsed.password)throw Error();origin=parsed.origin;}catch{return response(503,{error:'Gateway origin configuration is invalid'});}
    const incomingOrigin=request.headers.get('Origin');
    if(incomingOrigin&&incomingOrigin!==origin)return response(403,{error:'Origin not allowed'});
    const cors=incomingOrigin||undefined;
    if(url.protocol!=='https:')return response(400,{error:'HTTPS is required'},cors);
    if(url.pathname==='/'&&request.method==='GET')return response(200,{service:'chainvote-host-gateway',backendHealth:'/api/health'},cors);
    const methods=routes.get(url.pathname)||(/^\/api\/roster\/[a-f0-9-]{36}$/.test(url.pathname)?['PUT','DELETE']:undefined);
    if(!methods)return response(404,{error:'Not found'},cors);
    if(request.method==='OPTIONS'){
      return new Response(null,{status:204,headers:{...(cors?{'Access-Control-Allow-Origin':cors,Vary:'Origin'}:{}),'Access-Control-Allow-Methods':methods.join(',')+',OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Max-Age':'600'}});
    }
    if(!methods.includes(request.method))return response(405,{error:'Method not allowed'},cors);
    if(!env.HOST_API||typeof env.HOST_API.fetch!=='function')return response(503,{error:'Administrator host service is not connected'},cors);
    if(Number(request.headers.get('Content-Length')||0)>maximumBody)return response(413,{error:'Request too large'},cors);
    let body;
    if(request.body){
      const reader=request.body.getReader(),chunks=[];let length=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maximumBody){await reader.cancel();return response(413,{error:'Request too large'},cors);}chunks.push(value);}}
      catch{return response(400,{error:'Unable to read request'},cors);}
      body=new Uint8Array(length);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
    }
    const headers=new Headers();
    for(const name of ['Accept','Content-Type','Authorization','Origin'])if(request.headers.has(name))headers.set(name,request.headers.get(name));
    if(request.headers.has('CF-Connecting-IP'))headers.set('CF-Connecting-IP',request.headers.get('CF-Connecting-IP'));
    headers.set('X-Forwarded-Proto','https');
    // The VPC Service binding fixes the destination to one approved host/port.
    // Neither request paths nor query parameters can select another service.
    const target='http://chainvote-host.internal'+url.pathname+url.search;
    try{
      const forwarded=new Request(target,{method:request.method,headers,body,redirect:'manual'});
      const upstream=await env.HOST_API.fetch(forwarded);
      const resultHeaders=new Headers(upstream.headers);resultHeaders.set('Cache-Control','no-store');resultHeaders.set('X-Content-Type-Options','nosniff');
      if(cors){resultHeaders.set('Access-Control-Allow-Origin',cors);resultHeaders.set('Vary','Origin');}
      return new Response(upstream.body,{status:upstream.status,headers:resultHeaders});
    }catch{return response(503,{error:'Administrator host is temporarily unavailable'},cors);}
  }
};
