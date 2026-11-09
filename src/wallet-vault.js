import { Wallet, encryptKeystoreJson, getAddress, hexlify, randomBytes } from 'ethers';

export const VAULT_KEY = 'chainvote-wallet-v1';
export const AUTO_LOCK_MS = 10 * 60 * 1000;
const SCRYPT = { N: 131072, r: 8, p: 1 };
const MAX_FILE_BYTES = 128 * 1024;

function validateKeystore(value) {
  const k = typeof value === 'string' ? JSON.parse(value) : value;
  if (!k || k.version !== 3 || !/^[a-f\d]{40}$/i.test(k.address || '')) throw Error('请选择有效的加密钱包 JSON 备份');
  const c = k.crypto || k.Crypto;
  const p = c?.kdfparams;
  if (c?.cipher !== 'aes-128-ctr' || c.kdf !== 'scrypt' || !p || p.dklen !== 32 ||
      !Number.isInteger(p.n) || p.n < 16384 || p.n > 262144 || (p.n & (p.n - 1)) !== 0 ||
      !Number.isInteger(p.r) || p.r < 1 || p.r > 8 || !Number.isInteger(p.p) || p.p < 1 || p.p > 4 ||
      p.n * p.r * p.p > 2097152) throw Error('钱包加密格式或计算参数不受支持');
  if (!/^[a-f\d]{64}$/i.test(c.ciphertext || '') || !/^[a-f\d]{64}$/i.test(c.mac || '') ||
      !/^[a-f\d]{32}$/i.test(c.cipherparams?.iv || '') || !/^[a-f\d]{32,128}$/i.test(p.salt || '')) throw Error('钱包备份格式不完整');
  return k;
}

export function parseBackup(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_FILE_BYTES) throw Error('钱包备份不能超过 128 KB');
  let data; try { data = JSON.parse(text); } catch { throw Error('钱包备份不是有效的 JSON 文件'); }
  const keystore = validateKeystore(data.format === 'chainvote-keystore-v1' ? data.keystore : data);
  const address = getAddress('0x' + keystore.address);
  if (data.format === 'chainvote-keystore-v1' && getAddress(data.address) !== address) throw Error('备份地址与加密钱包不一致');
  return { address, keystore: JSON.stringify(keystore), label: String(data.label || '恢复的账户').slice(0, 40) };
}

export class WalletVault {
  #storage; #wallet = null; #timer = null; #epoch = 0; #onLock;
  constructor(storage, { onLock = () => {} } = {}) { this.#storage = storage; this.#onLock = onLock; }
  #read() {
    const raw = this.#storage.getItem(VAULT_KEY);
    if (!raw) return { version: 1, active: '', accounts: [] };
    let data; try { data = JSON.parse(raw); } catch { throw Error('本机账户数据损坏，请使用备份恢复；原数据未被覆盖'); }
    if (data.version !== 1 || !Array.isArray(data.accounts) || data.accounts.length > 20) throw Error('本机账户数据格式无效');
    for (const a of data.accounts) {
      const k = validateKeystore(a.keystore);
      if (getAddress(a.address) !== getAddress('0x' + k.address)) throw Error('本机账户地址校验失败');
    }
    return data;
  }
  #write(data) { try { this.#storage.setItem(VAULT_KEY, JSON.stringify(data)); } catch { throw Error('浏览器无法保存加密账户，请检查存储权限或空间'); } }
  list() { return this.#read().accounts.map(({ address, label, createdAt, backedUp }) => ({ address, label, createdAt, backedUp: !!backedUp })); }
  get active() { const d = this.#read(); return this.list().find(a => a.address === d.active) || null; }
  get unlocked() { return !!this.#wallet && this.#wallet.address === this.active?.address; }
  get signer() { if (!this.unlocked) throw Error('请先解锁网页账户'); this.touch(); return this.#wallet; }
  touch() { if (!this.#wallet) return; clearTimeout(this.#timer); this.#timer = setTimeout(() => this.lock(), AUTO_LOCK_MS); this.#timer.unref?.(); }
  lock() { const had = !!this.#wallet; this.#epoch++; this.#wallet = null; clearTimeout(this.#timer); this.#timer = null; if (had) this.#onLock(); }
  select(address) { const d = this.#read(); address = getAddress(address); if (!d.accounts.some(a => a.address === address)) throw Error('账户不存在'); this.lock(); d.active = address; this.#write(d); }
  async create(label, password, onProgress) {
    if (typeof password !== 'string' || password.length < 12 || password.length > 256) throw Error('账户密码须为 12–256 个字符');
    label = String(label || '').trim(); if (!label || label.length > 40) throw Error('请输入 1–40 个字符的账户名称');
    if (this.list().length >= 20) throw Error('本机最多保存 20 个账户');
    this.lock(); const epoch = this.#epoch;
    const wallet = new Wallet(hexlify(randomBytes(32)));
    const keystore = await encryptKeystoreJson({ address: wallet.address, privateKey: wallet.privateKey }, password, { scrypt: SCRYPT, progressCallback: onProgress });
    if (epoch !== this.#epoch) throw Error('账户操作已取消');
    const d = this.#read();
    const record = { address: wallet.address, label, keystore, createdAt: new Date().toISOString(), backedUp: false };
    d.accounts.push(record); d.active = wallet.address; this.#write(d); this.#wallet = wallet; this.touch(); return this.active;
  }
  async unlock(password, onProgress) {
    const record = this.#read().accounts.find(a => a.address === this.active?.address);
    if (!record) throw Error('请先创建账户或导入备份');
    this.lock(); const epoch = this.#epoch;
    let wallet; try { wallet = await Wallet.fromEncryptedJson(record.keystore, password, onProgress); } catch { throw Error('密码不正确，或钱包备份已经损坏'); }
    if (epoch !== this.#epoch || this.active?.address !== record.address) throw Error('账户操作已取消');
    if (wallet.address !== record.address) throw Error('解密后的钱包地址与备份不一致');
    this.#wallet = wallet; this.touch(); return this.active;
  }
  importBackup(text) {
    const record = parseBackup(text), d = this.#read();
    if (d.accounts.some(a => a.address === record.address)) throw Error('该账户已存在，请选择该账户并解锁');
    if (d.accounts.length >= 20) throw Error('本机最多保存 20 个账户');
    this.lock(); d.accounts.push({ ...record, createdAt: new Date().toISOString(), backedUp: true }); d.active = record.address; this.#write(d); return this.active;
  }
  exportBackup(address = this.active?.address) {
    const a = this.#read().accounts.find(a => a.address === address); if (!a) throw Error('账户不存在');
    return { format: 'chainvote-keystore-v1', address: a.address, label: a.label, createdAt: a.createdAt, keystore: JSON.parse(a.keystore) };
  }
  markBackedUp(address = this.active?.address) { const d = this.#read(); const a = d.accounts.find(a => a.address === address); if (a) { a.backedUp = true; this.#write(d); } }
}
