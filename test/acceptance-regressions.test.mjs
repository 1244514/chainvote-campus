import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet,Transaction,keccak256} from 'ethers';
import {WalletVault,AUTO_LOCK_MS} from '../src/wallet-vault.js';
import {TransactionJournal,broadcastTracked} from '../src/tx-journal.js';
import {createApp} from '../server/app.mjs';
import {walletMarkup} from '../src/wallet-ui.js';
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};};

test('自动锁定：闲置超时清除签名能力，活动触碰会重新计时（虚拟时钟）',async t=>{
 const vault=new WalletVault(memory());await vault.create('Disposable timer QA','Test-timer-only-password-2026!');
 t.mock.timers.enable({apis:['setTimeout']});
 try{vault.touch();t.mock.timers.tick(AUTO_LOCK_MS-1);assert(vault.unlocked);vault.touch();t.mock.timers.tick(AUTO_LOCK_MS-1);assert(vault.unlocked);t.mock.timers.tick(1);assert.equal(vault.unlocked,false);assert.throws(()=>vault.signer,/解锁/);}
 finally{vault.lock();t.mock.timers.reset();}
});

test('交易日志：保留所有未确认记录，按链隔离，已确认记录有界',()=>{
 const journal=new TransactionJournal(memory());
 for(let i=1;i<=55;i++)journal.save({chainId:71,hash:'0x'+i.toString(16).padStart(64,'0'),status:'success'});
 for(const i of [90,91])journal.save({chainId:71,hash:'0x'+i.toString(16).padStart(64,'0'),status:'pending'});
 journal.save({chainId:20200,hash:'0x'+'a'.repeat(64),status:'pending'});
 assert.equal(journal.list().filter(r=>r.status==='pending').length,3);assert.equal(journal.list().filter(r=>r.status==='success').length,50);assert.equal(journal.forNetwork(71).some(r=>r.chainId===20200),false);
});

test('并发提交：同一账户两个并发调用最多只能广播一次',async()=>{
 const journal=new TransactionJournal(memory()),wallet=Wallet.createRandom();let sent=0;
 const signer={getAddress:async()=>wallet.address,populateTransaction:async r=>{await new Promise(resolve=>setTimeout(resolve,10));return r;},signTransaction:r=>wallet.signTransaction(r),provider:{broadcastTransaction:async()=>{sent++;}}};
 const request={chainId:71,nonce:0,gasLimit:21000,gasPrice:1};
 const results=await Promise.allSettled(['11','22'].map(pair=>broadcastTracked(signer,{...request,to:'0x'+pair.repeat(20)},{chainId:71,label:'Concurrent local unit test'},journal)));
 assert.equal(sent,1,'same-account concurrent broadcasts must be serialized');assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});

test('串行签名在锁内重新读取 nonce，忽略调用者的旧值',async()=>{
 const journal=new TransactionJournal(memory()),wallet=Wallet.createRandom();let next=4;const nonces=[];
 const signer={getAddress:async()=>wallet.address,populateTransaction:async r=>r,signTransaction:r=>wallet.signTransaction(r),provider:{getTransactionCount:async()=>next,broadcastTransaction:async raw=>{nonces.push(Transaction.from(raw).nonce);next++;journal.save({chainId:71,hash:keccak256(raw),status:'success'});}}};
 await Promise.all(['11','22'].map(pair=>broadcastTracked(signer,{chainId:71,nonce:0,gasLimit:21000,gasPrice:1,to:'0x'+pair.repeat(20)},{chainId:71},journal)));
 assert.deepEqual(nonces,[4,5]);
});

test('无账户与已锁定账户显示不同状态',()=>{
 const base={unlocked:false,busy:false,progress:0,balance:null,network:'测试环境',local:false};
 const empty=walletMarkup({...base,info:{accounts:[],active:null}});
 assert(empty.includes('尚未创建或导入账户'));assert(!empty.includes('账户已锁定'));
 const account={address:'0x'+'11'.repeat(20),label:'测试账户',backedUp:true};
 assert(walletMarkup({...base,info:{accounts:[account],active:account}}).includes('账户已锁定'));
});

async function fixture(action){let now=1793400000000;const origin='https://qa.example';const app=createApp({dbPath:':memory:',origin,now:()=>now});await new Promise(r=>app.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${app.address().port}`;
 const request=(route,body,token)=>fetch(base+route,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
 try{await action({request,advance:ms=>{now+=ms;}});}finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
}
test('资料登录：过期 challenge 无法使用',async()=>fixture(async({request,advance})=>{const w=Wallet.createRandom(),c=await(await request('/api/auth/challenge',{address:w.address})).json();const signature=await w.signMessage(c.message);advance(300001);assert.equal((await request('/api/auth/verify',{nonce:c.nonce,signature})).status,401);}));
test('资料登录：会话到期后需要重新签名登录',async()=>fixture(async({request,advance})=>{const w=Wallet.createRandom(),c=await(await request('/api/auth/challenge',{address:w.address})).json();const {token}=await(await request('/api/auth/verify',{nonce:c.nonce,signature:await w.signMessage(c.message)})).json();assert.equal((await request('/api/profile',null,token)).status,200);advance(3600001);assert.equal((await request('/api/profile',null,token)).status,401);}));
test('资料服务：第 121 次每分钟请求受到限流',async()=>fixture(async({request})=>{for(let i=0;i<120;i++)assert.equal((await request('/api/health')).status,200);assert.equal((await request('/api/health')).status,429);}));
