import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyMessage} from 'ethers';
import {WalletVault,VAULT_KEY,parseBackup} from '../src/wallet-vault.js';

export class MemoryStorage {
  values=new Map();
  getItem(k){return this.values.get(k)??null;}
  setItem(k,v){this.values.set(k,String(v));}
}
const password='Local-test-only-password-2026!';
test('网页账户加密落盘、锁定后拒绝签名、正确密码恢复同一地址',async()=>{
  const storage=new MemoryStorage(),vault=new WalletVault(storage);
  const account=await vault.create('独立测试账户',password);
  const rawKey=vault.signer.privateKey;
  assert(!storage.getItem(VAULT_KEY).includes(rawKey.slice(2)));
  assert(!storage.getItem(VAULT_KEY).includes(password));
  const keystore=vault.exportBackup().keystore;assert.equal(keystore.version,3);assert((keystore.crypto||keystore.Crypto).ciphertext);
  vault.lock();assert.throws(()=>vault.signer,/解锁/);
  await assert.rejects(()=>vault.unlock('incorrect-password'),/密码不正确/);
  assert.equal(vault.unlocked,false);
  await vault.unlock(password);
  assert.equal(vault.active.address,account.address);
  const signature=await vault.signer.signMessage('ChainVote embedded wallet test');
  assert.equal(verifyMessage('ChainVote embedded wallet test',signature),account.address);
  vault.lock();
});
test('加密备份在新设备恢复，重复导入被拒绝，切换账户会锁定',async()=>{
  const first=new WalletVault(new MemoryStorage());await first.create('账户甲',password);
  const backup=JSON.stringify(first.exportBackup());first.lock();
  const restored=new WalletVault(new MemoryStorage());restored.importBackup(backup);
  assert.equal(restored.unlocked,false);await restored.unlock(password);
  const address=restored.active.address;assert.equal(address,first.active.address);
  assert.throws(()=>restored.importBackup(backup),/已存在/);
  await restored.create('账户乙',password);assert.notEqual(restored.active.address,address);
  restored.select(address);assert.equal(restored.unlocked,false);first.lock();restored.lock();
});
test('篡改地址、超大文件和恶意 scrypt 参数不会进入解密流程',async()=>{
  const v=new WalletVault(new MemoryStorage());await v.create('备份校验',password);
  const backup=v.exportBackup();v.lock();
  const altered=structuredClone(backup);altered.address='0x'+'11'.repeat(20);
  assert.throws(()=>parseBackup(JSON.stringify(altered)),/地址/);
  const huge=structuredClone(backup);(huge.keystore.crypto||huge.keystore.Crypto).kdfparams.n=2**30;
  assert.throws(()=>parseBackup(JSON.stringify(huge)),/计算参数/);
  assert.throws(()=>parseBackup('x'.repeat(131073)),/128 KB/);
  assert.throws(()=>parseBackup('{broken'),/JSON/);
});
test('弱密码与存储失败不会留下可用账户；损坏的旧数据不被覆盖',async()=>{
  const storage=new MemoryStorage(),v=new WalletVault(storage);
  await assert.rejects(()=>v.create('短密码','123'),/12/);assert.equal(storage.getItem(VAULT_KEY),null);
  const lockedStorage={getItem:()=>null,setItem:()=>{throw Error('Quota exceeded');}};
  const blocked=new WalletVault(lockedStorage);await assert.rejects(()=>blocked.create('不能保存',password),/无法保存/);
  assert.equal(blocked.unlocked,false);
  storage.setItem(VAULT_KEY,'{corrupt');assert.throws(()=>v.list(),/损坏/);assert.equal(storage.getItem(VAULT_KEY),'{corrupt');
});
