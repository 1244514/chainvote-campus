import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { getAddress, verifyMessage } from 'ethers';
import { fundLocalAccount } from './local-faucet.mjs';
import {normalizeOrigin,clientAddress,sessionDigest,loopback} from './security.mjs';
import {publishedFiles} from './public-files.mjs';
import {createRosterStore,createRosterAuthority,RosterError} from './roster.mjs';
import {createApplications} from './applications.mjs';
import {accountStore} from './accounts.mjs';

export function createApp({dbPath='data/app.sqlite',origin='http://127.0.0.1:5173',origins=[],trustCloudflare=false,staticDir,dataScope='host',now=()=>Date.now(),rosterAuthority=createRosterAuthority(),applicationContract}={}) {
  origin=normalizeOrigin(origin);
  const allowed=new Set([origin,...origins.map(normalizeOrigin)]),servePublished=publishedFiles(staticDir);
  const db=new DatabaseSync(dbPath);
  const roster=createRosterStore(db,now);
  const applications=createApplications(db,now,applicationContract);
  const accounts=accountStore(db,now);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS profiles(address TEXT PRIMARY KEY, display_name TEXT NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS challenges(nonce TEXT PRIMARY KEY, address TEXT NOT NULL, message TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, address TEXT NOT NULL, expires_at INTEGER NOT NULL);`);
  for(const table of ['challenges','sessions'])if(!db.prepare(`PRAGMA table_info(${table})`).all().some(c=>c.name==='origin'))db.exec(`ALTER TABLE ${table} ADD COLUMN origin TEXT`);
  for(const table of ['challenges','sessions'])db.prepare(`UPDATE ${table} SET origin=? WHERE origin IS NULL`).run(origin);
  db.prepare('DELETE FROM challenges WHERE expires_at < ?').run(now());
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
  // One-time, idempotent migration of existing live sessions. No plaintext
  // bearer tokens are kept in new or migrated session records.
  db.exec('BEGIN IMMEDIATE');
  try{for(const row of db.prepare('SELECT token FROM sessions').all())if(/^[a-f0-9]{64}$/.test(row.token))db.prepare('UPDATE sessions SET token=? WHERE token=?').run(sessionDigest(row.token),row.token);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');db.close();throw e;}
  const limits=new Map();
  let faucetQueue=Promise.resolve();
  const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});res.end(JSON.stringify(data));};
  const server=http.createServer(async(req,res)=>{
    const reqOrigin=req.headers.origin;
    if(reqOrigin&&!allowed.has(reqOrigin)) return send(res,403,{error:'Origin not allowed'});
    const forwardedOrigin=trustCloudflare&&loopback(req.socket.remoteAddress)?'https://'+req.headers.host:'';
    const requestOrigin=reqOrigin||(allowed.has(forwardedOrigin)?forwardedOrigin:origin);
    if(reqOrigin) {res.setHeader('Access-Control-Allow-Origin',reqOrigin);res.setHeader('Vary','Origin');}
    if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Cache-Control':'no-store'});return res.end();}
    const path=new URL(req.url,'http://localhost').pathname;
    if(!path.startsWith('/api/')){if(servePublished(req,res,path))return;return send(res,404,{error:'Not found'});}
    const ip=clientAddress(req,trustCloudflare);const old=limits.get(ip);
    if(!old&&limits.size>=10000){for(const [k,v] of limits)if(v.until<=now())limits.delete(k);if(limits.size>=10000)return send(res,429,{error:'Too many requests'});}
    const rate=old&&old.until>now()?old:{count:0,until:now()+60000};rate.count++;limits.set(ip,rate);
    if(rate.count>120)return send(res,429,{error:'Too many requests'});
    try {
      let body={};
      if(['POST','PUT'].includes(req.method)) {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>8192)return send(res,413,{error:'Request too large'});chunks.push(chunk);}
        body=JSON.parse(Buffer.concat(chunks).toString()||'{}');
        if(!body||typeof body!=='object'||Array.isArray(body))return send(res,400,{error:'Invalid request'});
      }
      if(req.method==='GET'&&path==='/api/health')return send(res,200,{ok:true,service:'chainvote-profile-api',storage:'sqlite',votingAuthority:'smart-contract',dataScope});
      if(req.method==='POST'&&path==='/api/local/fund') {
        const url=new URL(origin);
        if(trustCloudflare||url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||!loopback(req.socket.remoteAddress))return send(res,403,{error:'仅支持本机测试环境'});
        const address=getAddress(body.address);
        const job=faucetQueue.then(()=>fundLocalAccount(address));
        faucetQueue=job.catch(()=>{});
        try{return send(res,200,await job);}catch(err){return send(res,400,{error:err.message});}
      }
      if(req.method==='POST'&&path==='/api/auth/challenge') {
        if(body.action==='unlock-account')return send(res,200,await accounts(body,ip));
        const address=getAddress(body.address).toLowerCase(),nonce=randomBytes(24).toString('hex'),expires=now()+300000;
        const message=`ChainVote wallet profile sign-in\nOrigin: ${requestOrigin}\nAddress: ${address}\nNonce: ${nonce}\nExpires: ${new Date(expires).toISOString()}\nThis signature does not cast a vote or grant election eligibility.`;
        db.prepare('DELETE FROM challenges WHERE expires_at < ?').run(now());
        db.prepare('INSERT INTO challenges(nonce,address,message,expires_at,origin) VALUES(?,?,?,?,?)').run(nonce,address,message,expires,requestOrigin);
        return send(res,200,{nonce,message});
      }
      if(req.method==='POST'&&path==='/api/auth/verify') {
        const row=db.prepare('SELECT * FROM challenges WHERE nonce=?').get(String(body.nonce));
        if(!row||row.expires_at<now()||(row.origin||origin)!==requestOrigin)return send(res,401,{error:'Challenge expired'});
        if(verifyMessage(row.message,body.signature).toLowerCase()!==row.address)return send(res,401,{error:'Signature mismatch'});
        if(db.prepare('DELETE FROM challenges WHERE nonce=?').run(row.nonce).changes!==1)return send(res,401,{error:'Challenge expired'});
        const token=randomBytes(32).toString('hex');db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
        db.prepare('INSERT INTO sessions(token,address,expires_at,origin) VALUES(?,?,?,?)').run(sessionDigest(token),row.address,now()+3600000,requestOrigin);
        return send(res,200,{token,address:row.address});
      }
      const rosterRoute=path.match(/^\/api\/roster(?:\/([a-f0-9-]{36}))?$/);
      if((path==='/api/profile'&&['GET','PUT'].includes(req.method))||(path==='/api/session'&&req.method==='DELETE')||rosterRoute) {
        const token=(req.headers.authorization??'').replace(/^Bearer /,'');
        if(!/^[a-f0-9]{64}$/.test(token))return send(res,401,{error:'Sign in with your wallet'});
        const digest=sessionDigest(token),session=db.prepare('SELECT * FROM sessions WHERE token=? AND expires_at>? AND origin=?').get(digest,now(),requestOrigin);
        if(!session)return send(res,401,{error:'Sign in with your wallet'});
        if(path==='/api/profile'&&req.method==='PUT'&&body.action==='register-account'){
          const valid=()=>db.prepare('SELECT 1 FROM sessions WHERE token=? AND expires_at>? AND origin=?').get(digest,now(),requestOrigin);
          return send(res,201,await accounts(body,ip,session,valid));
        }
        if(rosterRoute){
          const id=rosterRoute[1],methods=id?['PUT','DELETE']:['GET','POST'];
          if(!methods.includes(req.method))return send(res,405,{error:'Method not allowed'});
          const query=new URL(req.url,'http://localhost').searchParams,election=query.get('electionId');
          // Use the roster collection's existing GET/POST gateway, with a
          // separate permission check and storage for membership applications.
          if(!id&&query.get('resource')==='applications'){
            const valid=()=>db.prepare('SELECT token FROM sessions WHERE token=? AND expires_at>? AND origin=?').get(digest,now(),requestOrigin);
            return send(res,200,await applications({method:req.method,query,session,body,valid}));
          }
          if(election!==null&&(!/^[1-9]\d*$/.test(election)||!Number.isSafeInteger(Number(election))))return send(res,400,{error:'活动编号无效'});
          let authority;
          try{authority=await rosterAuthority(session.address,election?Number(election):undefined);}
          catch(error){if(error instanceof RosterError)throw error;return send(res,503,{error:'无法核对链上管理权限，请稍后重试'});}
          // Logout/expiry during the asynchronous authority lookup must take effect.
          if(!db.prepare('SELECT token FROM sessions WHERE token=? AND expires_at>? AND origin=?').get(digest,now(),requestOrigin))return send(res,401,{error:'Sign in with your wallet'});
          if(req.method==='GET')return send(res,200,{owner:session.address,authority,people:roster.list(session.address)});
          if(req.method==='DELETE'){roster.remove(session.address,id,Number(query.get('version')));return send(res,200,{ok:true});}
          return send(res,id?200:201,{person:roster.save(session.address,body,id)});
        }
        if(req.method==='DELETE'){db.prepare('DELETE FROM sessions WHERE token=?').run(digest);return send(res,200,{ok:true});}
        if(req.method==='PUT'){
          const name=typeof body.displayName==='string'?body.displayName.trim():'';if(!name||Array.from(name).length>40||/[\u0000-\u001f\u007f]/.test(name))return send(res,400,{error:'Display name must be 1–40 characters'});
          db.prepare('INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(address) DO UPDATE SET display_name=excluded.display_name,updated_at=excluded.updated_at').run(session.address,name,now());
        }
        const profile=db.prepare('SELECT display_name AS displayName,updated_at AS updatedAt FROM profiles WHERE address=?').get(session.address);
        return send(res,200,{address:session.address,displayName:profile?.displayName??'',updatedAt:profile?.updatedAt??null});
      }
      return send(res,404,{error:'Not found'});
    }catch(err){return send(res,err instanceof RosterError?err.status:400,{error:err instanceof RosterError?err.message:'Invalid request or signature'});}
  });
  server.addAllowedOrigin=value=>allowed.add(normalizeOrigin(value));
  server.requestTimeout=15000;server.headersTimeout=20000;server.keepAliveTimeout=5000;
  server.on('close',()=>{applications.close();rosterAuthority.close?.();db.close();});return server;
}
