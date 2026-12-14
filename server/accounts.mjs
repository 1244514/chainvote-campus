import {randomBytes,pbkdf2,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {normalizeUsername,compactKeystore} from '../src/account-format.js';
import {RosterError} from './roster.mjs';

const derive=promisify(pbkdf2);
const fail=(status,message)=>{throw new RosterError(status,message);};

export function accountStore(db,now){
  db.exec(`CREATE TABLE IF NOT EXISTS wallet_accounts(
    username TEXT PRIMARY KEY, address TEXT UNIQUE NOT NULL, salt BLOB NOT NULL,
    verifier BLOB NOT NULL, keystore TEXT NOT NULL, created INTEGER NOT NULL)`);
  const find=db.prepare('SELECT * FROM wallet_accounts WHERE username=?');
  const failures=new Map();
  let active=0;
  return async function account(body,ip,session,valid){
    let username;
    try { username=normalizeUsername(body.username); }
    catch(e){fail(400,e.message);}
    if(typeof body.credential!=='string'||!/^0x[a-f0-9]{64}$/.test(body.credential))fail(400,'登录信息格式错误');
    const key=ip+'|'+username;
    for(const [entry,limit] of failures)if(limit.until<=now())failures.delete(entry);
    if(!session&&(failures.get(key)?.count>=6||failures.size>=10000))
      fail(429,'尝试次数过多，请约一分钟后重试');
    if(active>=6)fail(503,'登录服务繁忙，请稍后再试');
    const row=find.get(username);
    const salt=session?randomBytes(24):row?.salt??randomBytes(24);
    // The browser's domain-specific login credential is not the wallet
    // password. Keep only a salted slow verifier for it, even in backups.
    active++;
    let digest;
    try {digest=await derive(body.credential,salt,600000,32,'sha256');}
    finally{active--;}
    if(!session){
      if(!timingSafeEqual(digest,row?.verifier??Buffer.alloc(32))||!row){
        const limit=failures.get(key)??{count:0,until:now()+60000};
        limit.count++;
        failures.set(key,limit);
        fail(403,'用户名或密码不正确');
      }
      failures.delete(key);
      // No session here. Only a fresh signature by the decrypted wallet
      // can establish the application session.
      return {username,address:row.address,keystore:JSON.parse(row.keystore)};
    }
    if(!valid())fail(401,'登录已过期，请重试');
    const {address,keystore}=compactKeystore(body.keystore);
    if(address.toLowerCase()!==session.address)fail(403,'钱包地址与签名不一致');
    if(find.get(username))fail(409,'该用户名已注册，请登录或更换用户名');
    if(db.prepare('SELECT 1 FROM wallet_accounts WHERE address=?').get(session.address))
      fail(409,'此钱包已绑定用户名，请使用原用户名登录');
    db.prepare('INSERT INTO wallet_accounts VALUES(?,?,?,?,?,?)').run(
      username,session.address,salt,digest,JSON.stringify(keystore),now());
    return {username,address:session.address};
  };
}
