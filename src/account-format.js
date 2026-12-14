import {parseBackup} from './wallet-vault.js';

export function normalizeUsername(value){
  const name=typeof value==='string'?value.normalize('NFKC').trim().toLowerCase():'';
  if(!/^[a-z0-9\p{Script=Han}_-]{2,24}$/u.test(name))throw Error('用户名需为 2–24 个汉字、字母、数字、下划线或短横线');
  return name;
}

// Only sync the encrypted V3 fields. Never store extra backup metadata or
// arbitrary properties supplied in a hand-edited import.
export function compactKeystore(value){
  const {address,keystore}=parseBackup(JSON.stringify(value));
  const k=JSON.parse(keystore), c=k.crypto||k.Crypto;
  const {n,r,p,dklen,salt}=c.kdfparams;
  if(![salt,c.ciphertext,c.mac,c.cipherparams.iv,k.address].every(v=>typeof v==='string'))
    throw Error('钱包备份格式错误');
  return {address,keystore:{address:k.address,version:3,
    crypto:{cipher:'aes-128-ctr',cipherparams:{iv:c.cipherparams.iv},ciphertext:c.ciphertext,
      kdf:'scrypt',kdfparams:{n,r,p,dklen,salt},mac:c.mac}}};
}
