import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestProfile} from '../src/profile-api.js';
import {queryLogs, readElectionPage} from '../src/chain.js';

const endpoints = ['', 'https://fallback.example'];

test('写请求响应丢失时，提示核对且不会向备用入口重发', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    let writes = 0;
    const lostResponse = async () => {
      writes++;
      throw new TypeError('response lost after commit');
    };
    await assert.rejects(requestProfile(endpoints, '/api/roster', {method}, 'test', lostResponse), /核对/);
    assert.equal(writes, 1);
  }
});

test('资料查询可切换入口，权限拒绝直接返回', async () => {
  const calls = [];
  const get = async url => {
    calls.push(url);
    return url.startsWith('/') ? new Response(null, {status: 503}) : Response.json({ok:true});
  };
  assert.deepEqual(await requestProfile(endpoints, '/api/profile', {}, 'test', get), {ok:true});
  assert.equal(calls.length, 2);
  const denied = async url => {
    calls.push(url);
    return new Response(null, {status:401});
  };
  await assert.rejects(requestProfile(endpoints, '/api/profile', {}, 'test', denied), {status:401});
  assert.equal(calls.length, 3);
});

test('活动列表按同一快照判定起止边界，省去逐场查询选项和阶段', async () => {
  const provider = {send: async () => '0x10', getBlock: async () => ({timestamp:50})};
  const contract = {
    electionCount: async () => 4,
    getElection: async (id, {blockTag}) => {
      assert.equal(blockTag, 16);
      return {published:id !== 1, startsAt:id === 2 ? 51 : 50, endsAt:id === 4 ? 50 : 60, totalVotes:0, eligibleCount:1};
    }
  };
  const page = await readElectionPage(contract, provider, {summary:true});
  assert.deepEqual(page.entries.map(e => e.phase), [3, 2, 1, 0]);
});

test('历史事件只补读新增区块，筛选条件隔离，重组后重新扫描', async () => {
  const ranges = [];
  let fork = 'a';
  const contract = {
    runner: {getNetwork: async () => ({chainId:71n}), send: async (_, [tag]) => ({hash:fork + tag})},
    queryFilter: async (_, from, to) => {
      ranges.push([from,to]);
      return [{blockNumber:to, index:0}];
    }
  };
  const query = (to, id = 1) => queryLogs(contract, {getTopicFilter:async () => ['vote',id]}, 1, to);
  (await query(64000)).pop();
  assert.equal((await query(64000)).length, 1);
  assert.equal((await query(64005)).length, 2);
  await query(64005, 2);
  fork = 'b';
  await query(64006);
  assert.deepEqual(ranges, [[1,64000],[64001,64005],[1,64000],[64001,64005],[1,64000],[64001,64006]]);
});

test('扫描中区块发生变化，拒绝缓存不一致的快照', async () => {
  let hash = 'old';
  const contract = {
    runner: {send: async () => ({hash})},
    queryFilter: async () => { hash = 'new'; return []; }
  };
  await assert.rejects(queryLogs(contract, {getTopicFilter:async () => ['vote']}, 1, 50), /重组/);
});
