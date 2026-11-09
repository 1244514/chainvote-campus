import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {Wallet,keccak256} from 'ethers';
import {RpcQueue,ManagedRpcProvider} from '../src/rpc-provider.js';
import {FormDrafts,partition} from '../src/ui-state.js';
import {TransactionJournal,broadcastTracked,JOURNAL_KEY} from '../src/tx-journal.js';
import {readElectionPage} from '../src/chain.js';

const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};};
test('pagination covers older elections without gaps when new elections arrive between pages',async()=>{
  let total=29,reads=0;const tags=[];
  const provider={send:async()=>{reads++;return '0x64';}};
  const contract={electionCount:async()=>total,getElection:async(id,{blockTag})=>{tags.push(blockTag);return {organizer:'0x'+'11'.repeat(20),title:String(id),startsAt:1,endsAt:10,eligibleCount:0,totalVotes:0};},getResults:async()=>[['A','B'],[0n,0n]],getPhase:async()=>3};
  const first=await readElectionPage(contract,provider);total=30;
  const second=await readElectionPage(contract,provider,{previous:first.loaded,snapshot:first.snapshot,count:first.count});
  assert.deepEqual([...first.entries,...second.entries].map(e=>e.id),Array.from({length:29},(_,i)=>29-i));
  assert.equal(reads,1);assert(tags.every(t=>t===100));
  assert.equal((await readElectionPage(contract,provider)).entries[0].id,30);
});
test('form redraws retain working fields and vote choice, isolate accounts and never retain passwords',()=>{
  const drafts=new FormDrafts();
  const title={id:'title',type:'text',value:'我的草稿'},password={id:'password',type:'password',value:'secret'},choice={id:'vote-option-1',type:'radio',checked:true};
  const root=fields=>({querySelectorAll:()=>[{id:'create-form',querySelectorAll:()=>fields}]});
  drafts.capture(root([title,password,choice]),'account-a');
  title.value='';password.value='';choice.checked=false;
  drafts.restore(root([title,password,choice]),'account-b');assert.equal(title.value,'');
  drafts.restore(root([title,password,choice]),'account-a');assert.equal(title.value,'我的草稿');assert.equal(password.value,'');assert.equal(choice.checked,true);
  drafts.clear('create-form','account-a');title.value='';drafts.restore(root([title]),'account-a');assert.equal(title.value,'');
});
test('large eligibility lists partition without loss or duplication',()=>{
  const values=Array.from({length:301},(_,i)=>i),batches=partition(values);
  assert.deepEqual(batches.map(b=>b.length),[150,150,1]);assert.deepEqual(batches.flat(),values);
});
test('RPC queue serializes callers, backs off throttle and never retries writes or deterministic errors',async()=>{
  let clock=1000;const pauses=[],order=[];
  const queue=new RpcQueue({interval:260,pause:async ms=>{pauses.push(ms);clock+=ms;},now:()=>clock});
  let attempts=0;
  await Promise.all([queue.run(async()=>{order.push('read');if(attempts++<2)throw Error('Too many requests');return 1;}),queue.run(async()=>{order.push('next');})]);
  assert.deepEqual(order,['read','read','read','next']);assert(pauses.includes(500));assert(pauses.includes(1000));
  let writes=0;await assert.rejects(()=>queue.run(async()=>{writes++;throw Error('fetch failed');},false));assert.equal(writes,1);
  let reverts=0;await assert.rejects(()=>queue.run(async()=>{reverts++;throw Error('execution reverted: NotEligible');}));assert.equal(reverts,1);
});
test('managed HTTP provider retries RPC throttles for reads and does not rebroadcast writes',async()=>{
  let balances=0,writes=0;
  const server=http.createServer(async(req,res)=>{
    let body='';for await(const part of req)body+=part;const p=JSON.parse(body);
    const result=p.method==='eth_chainId'?{result:'0x47'}:p.method==='eth_getBalance'?(++balances<3?{error:{code:-32005,message:'request rate exceeded: Too many requests'}}:{result:'0x2a'}):{error:{code:-32005,message:(writes++,'Too many requests')}};
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:p.id,...result}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const provider=new ManagedRpcProvider(`http://127.0.0.1:${server.address().port}`);
  try{assert.equal(await provider.getBalance('0x'+'11'.repeat(20)),42n);assert.equal(balances,3);await assert.rejects(()=>provider.send('eth_sendRawTransaction',['0x1234']));assert.equal(writes,1);}
  finally{provider.destroy();await new Promise(resolve=>server.close(resolve));}
});
test('transaction hash survives a lost broadcast reply and blocks accidental duplicate sends after reload',async()=>{
  const store=storage(),journal=new TransactionJournal(store),wallet=Wallet.createRandom();let broadcasts=0;
  const signer={getAddress:async()=>wallet.address,populateTransaction:async r=>r,signTransaction:r=>wallet.signTransaction(r),provider:{broadcastTransaction:async raw=>{
    broadcasts++;assert.equal(journal.list()[0].hash,keccak256(raw));throw Error('fetch failed after broadcast');
  }}};
  const request={chainId:71,nonce:0,gasLimit:21000,gasPrice:1,to:'0x'+'22'.repeat(20)};
  await assert.rejects(()=>broadcastTracked(signer,request,{chainId:71,label:'测试',kind:'contract',contract:request.to},journal),/fetch failed/);
  const reopened=new TransactionJournal(store),record=reopened.list()[0];assert.equal(record.status,'pending');
  assert(!store.getItem(JOURNAL_KEY).includes(wallet.privateKey));
  await assert.rejects(()=>broadcastTracked(signer,request,{chainId:71},reopened),/待确认/);assert.equal(broadcasts,1);
  reopened.save({chainId:71,hash:record.hash,status:'success',block:5});assert.equal(new TransactionJournal(store).list()[0].block,5);
});
test('storage failure prevents broadcasting and malformed journals are preserved',async()=>{
  const broken={getItem:()=>'{invalid',setItem:()=>assert.fail('must preserve invalid data')};
  assert.throws(()=>new TransactionJournal(broken).list(),/损坏/);
  const journal=new TransactionJournal({getItem:()=>null,setItem:()=>{throw Error('QuotaExceeded');}});
  const wallet=Wallet.createRandom(),signer={getAddress:async()=>wallet.address,populateTransaction:async r=>r,signTransaction:r=>wallet.signTransaction(r),provider:{broadcastTransaction:()=>assert.fail('must persist before broadcast')}};
  await assert.rejects(()=>broadcastTracked(signer,{chainId:71,nonce:0,gasLimit:21000,gasPrice:1,to:wallet.address},{chainId:71},journal),/QuotaExceeded/);
});
