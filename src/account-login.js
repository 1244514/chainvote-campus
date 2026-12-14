import {hexlify,getBytes} from 'ethers';
import {normalizeUsername, compactKeystore} from './account-format.js';
import {WalletVault} from './wallet-vault.js';

export function temporaryVault(onLock){
  let record=null;
  return new WalletVault({getItem:()=>record,setItem:(_,value)=>{record=value;}},{onLock});
}

async function credential(username,password){
  if(typeof password!=='string'||password.length<12||password.length>256)
    throw Error('请使用 12–256 个字符的密码');
  const utf8=new TextEncoder();
  const material=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveBits']);
  return hexlify(new Uint8Array(await crypto.subtle.deriveBits({
    name:'PBKDF2',salt:utf8.encode('ChainVote account login v1\0'+username),
    iterations:600000,hash:'SHA-256'
  },material,256)));
}

export async function signInWallet(signer,api,origin){
  const address=(await signer.getAddress()).toLowerCase();
  const post=(path,body)=>api(path,{method:'POST',body:JSON.stringify(body)},'');
  const challenge=await post('/api/auth/challenge',{address});
  const {nonce,message}=challenge;
  const expires=message?.split('\n')[4]?.slice(9);
  const deadline=Date.parse(expires);
  const expected=['ChainVote wallet profile sign-in','Origin: '+origin,'Address: '+address,
    'Nonce: '+nonce,'Expires: '+expires,'This signature does not cast a vote or grant election eligibility.'].join('\n');
  if(!/^[a-f0-9]{48}$/.test(nonce)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expires)||
     !Number.isFinite(deadline)||Math.abs(deadline-Date.now())>600000||message!==expected)
    throw Error('登录验证信息不匹配，请检查系统时间并重试');
  const response=await post('/api/auth/verify',{nonce,signature:await signer.signMessage(expected)});
  if(response.address!==address||!response.token)throw Error('登录地址不一致');
  return response.token;
}

// Work in memory until both password and wallet ownership have been verified.
// Public machines should not keep a copy of every student's wallet.
export async function cloudProof(secret,salt){
  if(typeof salt!=='string'||!/^[0-9a-f]{48}$/.test(salt))throw Error('登录参数错误，请刷新后重试');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({
    name:'PBKDF2',hash:'SHA-256',salt:getBytes('0x'+salt),iterations:600000
  },key,256);
  return hexlify(new Uint8Array(bits));
}

export async function authenticate({mode,name,password,backup,api,origin,progress,onLock,cloud=origin==='https://chainvote-campus-2026.pages.dev'}){
  const username=normalizeUsername(name);
  const secret=await credential(username,password);
  let credentials={credential:secret};
  if(cloud){
    const salt=mode==='login'?(await api('/api/auth/challenge',{method:'POST',
      body:JSON.stringify({action:'account-salt',username})},'')).salt:
      hexlify(crypto.getRandomValues(new Uint8Array(24))).slice(2);
    credentials={salt,proof:await cloudProof(secret,salt)};
  }
  const vault=temporaryVault(onLock);
  let token;
  try{
    if(mode==='register'){
      await vault.create(username,password,progress);
    }else{
      let data=backup;
      if(mode==='login'){
        data=await api('/api/auth/challenge',{method:'POST',body:JSON.stringify({
          action:'unlock-account',username,...credentials
        })},'');
        if(data.username!==username)throw Error('返回的用户名不匹配');
      }else if(mode!=='bind'||!backup)throw Error('请先选择本机账户');
      const {address,keystore}=compactKeystore(data.keystore);
      if(address.toLowerCase()!==data.address.toLowerCase())throw Error('返回的钱包地址不匹配');
      vault.importBackup(JSON.stringify({format:'chainvote-keystore-v1',label:username,address,keystore}));
      await vault.unlock(password,progress);
    }
    token=await signInWallet(vault.signer,api,origin);
    const address=vault.active.address.toLowerCase();
    if(mode!=='login'){
      const {keystore}=compactKeystore(vault.exportBackup().keystore);
      const result=await api('/api/profile',{method:'PUT',body:JSON.stringify({
        action:'register-account',username,...credentials,keystore
      })},token);
      if(result.address!==address||result.username!==username)throw Error('注册信息核对失败');
    }
    return {username,vault,token};
  }catch(error){
    vault.lock();
    if(token)await api('/api/session',{method:'DELETE'},token).catch(()=>{});
    throw error;
  }
}
