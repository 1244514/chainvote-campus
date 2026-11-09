import {test} from 'node:test';import assert from 'node:assert/strict';
import {waitForReceipt} from '../src/receipt.js';
const hash='0x'+'11'.repeat(32),blockHash='0x'+'22'.repeat(32);
test('回执确认不读取含超大 nonce 的交易对象',async()=>{
  let calls=[];const p={send:async(method)=>{calls.push(method);if(method==='eth_getTransactionReceipt')return {transactionHash:hash,blockHash,blockNumber:'0x6',status:'0x1',logs:[]};if(method==='eth_getBlockByNumber')return {hash:blockHash};throw Error('Must not request a transaction');}};
  const r=await waitForReceipt(p,hash);assert.equal(r.status,1);assert.equal(r.blockNumber,6);assert.deepEqual(calls,['eth_getTransactionReceipt','eth_getBlockByNumber']);
});
test('错误交易哈希或区块不匹配时拒绝确认',async()=>{
  await assert.rejects(()=>waitForReceipt({send:async()=>({transactionHash:blockHash})},hash),/哈希不匹配/);
  await assert.rejects(()=>waitForReceipt({send:async(m)=>m==='eth_getTransactionReceipt'?{transactionHash:hash,blockHash,blockNumber:'0x6',status:'0x1'}:{hash}},hash),/区块发生变化/);
});
test('保留执行失败回执，并在未打包时明确超时',async()=>{
  const r=await waitForReceipt({send:async(m)=>m==='eth_getTransactionReceipt'?{transactionHash:hash,blockHash,blockNumber:'0x6',status:'0x0',logs:[]}:{hash:blockHash}},hash);assert.equal(r.status,0);
  await assert.rejects(()=>waitForReceipt({send:async()=>null},hash,{timeoutMs:0,pollMs:0}),/超时/);
});
