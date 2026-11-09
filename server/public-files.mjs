import fs from 'node:fs';
import path from 'node:path';

// Only the accepted public build is exposed. Never serve a project directory.
export function publishedFiles(directory){
  if(!directory)return ()=>false;
  const root=fs.realpathSync(directory),files=new Map();
  function add(url,relative){
    const absolute=fs.realpathSync(path.join(root,relative));
    if(!absolute.startsWith(root+path.sep)||!fs.lstatSync(path.join(root,relative)).isFile())throw Error('Invalid public build file');
    const extension=path.extname(relative),type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'}[extension];
    files.set(url,{data:fs.readFileSync(absolute),type,asset:url.startsWith('/assets/')});
  }
  for(const name of ['index.html','recovery.html','contract.json','deployment.conflux.json'])add('/'+name,name);
  for(const file of fs.readdirSync(path.join(root,'assets'),{withFileTypes:true}))if(file.isFile()&&/^[\w.-]+\.(js|css)$/.test(file.name))add('/assets/'+file.name,path.join('assets',file.name));
  files.set('/',files.get('/index.html'));
  return (req,res,url)=>{
    if(!['GET','HEAD'].includes(req.method)||!files.has(url))return false;
    const file=files.get(url);res.writeHead(200,{'Content-Type':file.type,'Content-Length':file.data.length,'Cache-Control':file.asset?'public, max-age=31536000, immutable':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});
    res.end(req.method==='HEAD'?undefined:file.data);return true;
  };
}
