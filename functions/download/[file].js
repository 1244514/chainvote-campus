import release from '../../clients/apk-manifest.json';

// Pages limits individual assets to 25 MiB. Stream the original signed APK
// without materializing it in the Worker or asking users to join files.
export async function onRequest({request,env,params,next}) {
  if(params.file!==release.name)return next();
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
  const headers=new Headers({
    'Content-Type':'application/vnd.android.package-archive',
    'Content-Disposition':'attachment; filename="'+release.name+'"',
    'Cache-Control':'public, max-age=300, no-transform',
    'X-Content-Type-Options':'nosniff',
    'Accept-Ranges':'bytes',
    'ETag':'"'+release.digest+'"'
  });
  let start=0,end=release.length-1,status=200;
  const range=request.headers.get('range');
  if(range&&(!request.headers.has('if-range')||request.headers.get('if-range')===headers.get('etag'))){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(match&&match[1]){start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
    else if(match&&match[2])start=Math.max(0,release.length-Number(match[2]));
    else start=release.length;
    if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+release.length}});
    status=206;
    headers.set('Content-Range','bytes '+start+'-'+end+'/'+release.length);
  }
  headers.set('Content-Length',String(end-start+1));
  if(request.method==='HEAD')return new Response(null,{status,headers});
  const stream=new FixedLengthStream(end-start+1);
  async function send(){
    let offset=0;
    for(const part of release.parts){
      const from=Math.max(0,start-offset),to=Math.min(part.size-1,end-offset);
      offset+=part.size;
      if(from>to)continue;
      const partial=from>0||to<part.size-1;
      const url=new URL('/download/'+part.file,request.url);
      const response=await env.ASSETS.fetch(new Request(url,{headers:partial?{Range:'bytes='+from+'-'+to}:{}}));
      if(!response.ok)throw Error('Asset unavailable');
      if(partial&&response.status===200){
        const writer=stream.writable.getWriter();
        try{await writer.write(new Uint8Array(await response.arrayBuffer(),from,to-from+1));}
        finally{writer.releaseLock();}
      }else await response.body.pipeTo(stream.writable,{preventClose:true});
    }
    await stream.writable.close();
  }
  send().catch(()=>stream.writable.abort().catch(()=>{}));
  return new Response(stream.readable,{status,headers});
}
