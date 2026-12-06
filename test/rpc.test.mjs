import {test} from 'node:test';
import assert from 'node:assert/strict';
import {errorText,queryLogs} from '../src/chain.js';

test('BCOS code 16 retains the on-chain InvalidTime reason despite ethers missing revert data',()=>{
  const data='0x08c379a00000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000b496e76616c696454696d65000000000000000000000000000000000000000000';
  const message=errorText({shortMessage:'missing revert data',info:{error:{code:16,message:'',data}}});
  assert.equal(message,'开始时间须晚于链上当前时间，结束时间须晚于开始时间');
  assert.equal(errorText({shortMessage:'missing revert data',info:{error:{code:16,data:'0x08c379a0ff'}}}),'missing revert data');
});

test('RPC 区块范围受限时分段重试，完整返回并排序',async()=>{
  const calls=[];
  const contract={async queryFilter(filter,from,to){calls.push([from,to]);if(to-from>1)throw Error('block range too large');return Array.from({length:to-from+1},(_,i)=>({blockNumber:to-i,index:0}));}};
  const events=await queryLogs(contract,{},10,15);
  assert.deepEqual(events.map(e=>e.blockNumber),[10,11,12,13,14,15]);
  assert(calls.length>1);
});
test('RPC 断网不重试，持续限流只有限重试原区间',async()=>{
  for(const [message,expected] of [['fetch failed',1],['Too many requests: rate limit exceeded',4]]){
    let calls=0;const contract={async queryFilter(filter,from,to){calls++;assert.deepEqual([from,to],[1,2000]);throw Error(message);}};
    await assert.rejects(()=>queryLogs(contract,{},1,2000),new RegExp(message));
    assert.equal(calls,expected);
  }
});

test('离开资格名单后，忽略在途结果并停止后续区块扫描',async()=>{
  const controller=new AbortController();
  const calls=[],progress=[];
  let finish,started;
  const firstRange=new Promise(resolve=>{started=resolve;});
  const contract={queryFilter(_filter,from,to){
    calls.push([from,to]);
    return new Promise(resolve=>{finish=resolve;started();});
  }};
  const reading=queryLogs(contract,{},1,6000,(...args)=>progress.push(args),{signal:controller.signal});
  const aborted=assert.rejects(reading,{name:'AbortError'});
  await firstRange;
  controller.abort();
  finish([{blockNumber:1,index:0}]);
  await aborted;
  assert.deepEqual(calls,[[1,2000]]);
  assert.deepEqual(progress,[]);
});

test('ethers 封装的公共 RPC 短暂限流后恢复，保留完整事件',async()=>{
  let calls=0;
  const throttled={shortMessage:'could not coalesce error',error:{code:-32005,message:'request rate exceeded: Too many requests (exceeds 5), try again after 94ms'}};
  const contract={async queryFilter(filter,from,to){calls++;assert.deepEqual([from,to],[10,11]);if(calls===1)throw throttled;return [{blockNumber:11,index:0},{blockNumber:10,index:0}];}};
  assert.deepEqual((await queryLogs(contract,{},10,11)).map(e=>e.blockNumber),[10,11]);
  assert.equal(calls,2);
  assert.equal(errorText(throttled),'公共 RPC 请求过于频繁，请稍后重新核验');
});
