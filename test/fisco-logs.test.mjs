import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Interface} from 'ethers';
import {queryLogs} from '../src/chain.js';

test('FISCO exact-block logs avoid range false negatives and preserve election and wallet filters',async()=>{
 const address='0x'+'22'.repeat(20),voter='0x'+'11'.repeat(20),other='0x'+'33'.repeat(20);
 const iface=new Interface(['event VoteCast(uint256 indexed electionId,address indexed voter,uint256 indexed optionId,uint256 timestamp)']);
 let calls=0;
 const provider={getNetwork:async()=>({chainId:20200n}),send:async (method,[filter])=>{
  calls++;assert.equal(method,'eth_getLogs');assert.equal(filter.address,address);assert.deepEqual(filter.topics,[]);assert.equal(filter.fromBlock,filter.toBlock);
  if(filter.fromBlock!=='0x11')return [];
  return [[1,voter,0],[2,other,1],[2,voter,1]].map(([id,who,option],index)=>{
   const encoded=iface.encodeEventLog(iface.getEvent('VoteCast'),[id,who,option,1793191089]);
   return {...encoded,address,blockHash:'0x'+'44'.repeat(32),blockNumber:'0x11',transactionHash:'0x'+String(index+1).repeat(64),transactionIndex:'0x0',logIndex:'0x'+index.toString(16),removed:false};
  });
 }};
 const contract={runner:provider,interface:iface,getAddress:async()=>address,queryFilter:async()=>{throw Error('Do not use broken RPC topic filtering');}};
 const filter={getTopicFilter:async()=>iface.encodeFilterTopics('VoteCast',[2,voter])};
 const logs=await queryLogs(contract,filter,6,17);
 assert.equal(calls,12);assert.equal(logs.length,1);assert.equal(logs[0].args.electionId,2n);assert.equal(logs[0].args.voter.toLowerCase(),voter);assert.equal(logs[0].args.optionId,1n);assert.equal(logs[0].index,2);
 const either={getTopicFilter:async()=>iface.encodeFilterTopics('VoteCast',[[1,2],voter])};
 assert.equal((await queryLogs(contract,either,6,17)).length,2);
});
