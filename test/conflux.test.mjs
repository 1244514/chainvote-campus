import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NETWORKS, initialConfig, checkNetwork} from '../src/networks.js';
import {prepareTransaction} from '../src/transaction.js';
import {walletMarkup} from '../src/wallet-ui.js';
import {queryLogs} from '../src/chain.js';

const address = '0x' + '11'.repeat(20);
function signer(overrides={}) {
  return {getAddress:async()=>address, provider:{
    getNetwork:async()=>({chainId:71n}), estimateGas:async()=>21000n,
    getFeeData:async()=>({gasPrice:2n, maxFeePerGas:4n, maxPriorityFeePerGas:1n}),
    getBalance:async()=>1000000n, ...overrides}};
}

test('new installations use public testnet; saved FISCO settings remain intact',()=>{
  assert.equal(initialConfig().network, 'conflux');
  const saved = {network:'fisco',rpc:'http://127.0.0.1:18546',address};
  assert.equal(initialConfig(saved), saved);
  assert.equal(NETWORKS.conflux.chainId, 71);
  assert.match(NETWORKS.conflux.rpc, /^https:\/\//);
  assert(!Object.values(NETWORKS).some(n=>[1,1030].includes(n.chainId)));
});

test('Conflux transactions use chain 71 and a quoted legacy testnet fee',async()=>{
  const p = await prepareTransaction(signer(), {data:'0x1234'}, 71);
  assert.equal(p.request.chainId, 71n);
  assert.equal(p.gasLimit, 25200n);
  assert.equal(p.request.gasPrice, 2n);
  assert.equal(p.request.maxFeePerGas, undefined);
  assert.equal(p.maximumFee, 50400n);
});

test('Conflux calldata floor is applied before checking the maximum balance cost',async()=>{
  const data = '0x' + 'ab'.repeat(300);
  const p = await prepareTransaction(signer(), {data}, 71);
  assert.equal(p.gasLimit, 30000n);
  await assert.rejects(()=>prepareTransaction(signer({getBalance:async()=>59999n}), {data}, 71), /CFX/);
});

test('mainnets and mismatched RPCs are rejected before estimating or sending',async()=>{
  for(const id of [1n,1030n]) {
    await assert.rejects(()=>checkNetwork(signer({getNetwork:async()=>({chainId:id})}).provider, id), /主网/);
    await assert.rejects(()=>prepareTransaction(signer({getNetwork:async()=>({chainId:id}),
      estimateGas:async()=>{assert.fail('must not estimate mainnet');}}), {}, 71), /不一致/);
  }
  await assert.rejects(()=>prepareTransaction(signer(), {}, 20200), /不一致/);
});

test('public testnet rejects missing gas pricing, value transfers and changed sender',async()=>{
  await assert.rejects(()=>prepareTransaction(signer({getFeeData:async()=>({gasPrice:null})}), {}, 71), /Gas/);
  await assert.rejects(()=>prepareTransaction(signer(), {value:1n}, 71), /转账/);
  await assert.rejects(()=>prepareTransaction(signer(), {from:'0x'+'22'.repeat(20)}, 71), /账户不一致/);
});

test('browser wallet provides public-testnet funding without an extension',()=>{
  const html = walletMarkup({info:{accounts:[],active:null},unlocked:false,busy:false,
    progress:0,balance:null,network:NETWORKS.conflux.name,currency:NETWORKS.conflux.currency,
    faucet:NETWORKS.conflux.faucet,local:false});
  assert(html.includes('href="https://efaucet.confluxnetwork.org/"'));
  assert(html.includes('测试 CFX'));
});

test('Confura result-size rejection splits the log query without treating rate limits as range limits',async()=>{
  const calls=[];
  const contract={queryFilter:async(filter,from,to)=>{
    calls.push([from,to]);
    if(to>from)throw Error('result set to be queried is too large with more than 10000 logs');
    return [{blockNumber:from,index:0}];
  }};
  assert.deepEqual((await queryLogs(contract,{},5,6)).map(l=>l.blockNumber),[5,6]);
  assert.deepEqual(calls,[[5,6],[5,5],[6,6]]);
});
