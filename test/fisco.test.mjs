import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NETWORKS,initialConfig,validateRpc,checkFisco} from '../src/networks.js';
import {assertElectionStart,prepareTransaction} from '../src/transaction.js';

test('an old Air block cannot allow publishing after the wall-clock deadline',()=>{
  const start=1793190300;
  assert.doesNotThrow(()=>assertElectionStart(start,'StartPassed',(start-1)*1000));
  assert.throws(()=>assertElectionStart(start,'StartPassed',start*1000),/StartPassed/);
  assert.throws(()=>assertElectionStart(start,'StartPassed',(start+69)*1000),/StartPassed/);
  assert.throws(()=>assertElectionStart(NaN,'InvalidTime',start*1000),/InvalidTime/);
});
test('旧网络配置迁移后不复用 Sepolia 地址',()=>{
  const c=initialConfig({network:'sepolia',address:'0xold',rpc:'https://old',apiBase:'https://profile.example'});
  assert.equal(c.network,'conflux');assert.equal(c.address,'');assert.equal(c.rpc,NETWORKS.conflux.rpc);assert.equal(c.apiBase,'https://profile.example');
  assert(!Object.hasOwn(NETWORKS,'sepolia'));
});
test('不将以太坊或模拟链认作 FISCO BCOS',async()=>{
  await assert.rejects(()=>checkFisco({getNetwork:async()=>({chainId:11155111n})}),/20200/);
  await assert.rejects(()=>checkFisco({getNetwork:async()=>({chainId:20200n}),send:async()=>'Ganache/v7'}),/未返回 FISCO/);
  assert.equal(await checkFisco({getNetwork:async()=>({chainId:20200n}),send:async()=>'FISCO BCOS/v3.16.0'}),'FISCO BCOS/v3.16.0');
  await assert.rejects(()=>checkFisco({getNetwork:async()=>({chainId:20200n}),send:async()=>'FISCO BCOS/v3.9.0'}),/3.12/);
});
test('仅允许本机HTTP或远程HTTPS，不接受URL密码',()=>{
  validateRpc('http://127.0.0.1:18545');validateRpc('https://chain.example/rpc');
  assert.throws(()=>validateRpc('http://chain.example:18545'),/HTTPS/);
  assert.throws(()=>validateRpc('https://user:secret@chain.example'),/密码/);
});
test('执行配额预检、网络保护和禁止转账',async()=>{
  const provider={getNetwork:async()=>({chainId:20200n}),send:async()=>'FISCO BCOS/v3.16.0',estimateGas:async()=>100n,getFeeData:async()=>({gasPrice:2n}),getBalance:async()=>240n};
  const signer={provider,getAddress:async()=> '0x'+'11'.repeat(20)};
  const p=await prepareTransaction(signer,{data:'0x1234'},20200);assert.equal(p.gasLimit,120n);assert.equal(p.maximumFee,240n);
  provider.getBalance=async()=>239n;await assert.rejects(()=>prepareTransaction(signer,{data:'0x1234'},20200),/执行配额不足/);
  await assert.rejects(()=>prepareTransaction(signer,{value:1n},20200),/不发送转账/);
  provider.getNetwork=async()=>({chainId:1n});await assert.rejects(()=>prepareTransaction(signer,{},1),/仅允许/);
});
