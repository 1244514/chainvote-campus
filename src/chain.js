import { readHistory, clearHistory } from './event-history.js';
import { AbiCoder, Contract, EventLog, JsonRpcProvider, Log, getAddress, keccak256, toUtf8Bytes } from 'ethers';
import {NETWORKS,checkNetwork,validateRpc} from './networks.js';
import {ManagedRpcProvider} from './rpc-provider.js';
export {NETWORKS};
export const normalizeCode=(code,artifact)=>{
  let hex=code.toLowerCase().replace(/^0x/,'');
  for(const slots of Object.values(artifact.immutableReferences??{}))for(const slot of slots)hex=hex.slice(0,slot.start*2)+'0'.repeat(slot.length*2)+hex.slice((slot.start+slot.length)*2);
  return hex;
};
export const matchesRuntime=(code,a)=>code!=='0x'&&normalizeCode(code,a)===normalizeCode(a.deployedBytecode,a);
export async function connectRead(config,artifact){
  validateRpc(config.rpc||NETWORKS[config.network]?.rpc);const network=NETWORKS[config.network];if(!network)throw Error('不支持的网络');
  // Coalesce simultaneous reads without reusing a rejected RPC on a user retry.
  const provider=new ManagedRpcProvider(config.rpc||network.rpc,undefined,{cacheTimeout:0});
  try{
    const net=await provider.getNetwork();if(Number(net.chainId)!==network.chainId)throw Error('RPC 的网络 ID 与所选网络不一致');
    await checkNetwork(provider,network.chainId);const address=getAddress(config.address);const code=await provider.getCode(address);
    if(!matchesRuntime(code,artifact))throw Error('该地址的合约字节码与本项目不一致，请检查网络、地址和编译版本');
    return {provider,contract:new Contract(address,artifact.abi,provider),network};
  }catch(e){provider.destroy();throw e;}
}
export async function readElection(contract,id,blockTag){
  const opts=blockTag===undefined?{}:{blockTag};
  const [e,r,phase]=await Promise.all([contract.getElection(id,opts),contract.getResults(id,opts),contract.getPhase(id,opts)]);
  return {id:Number(id),organizer:e.organizer,title:e.title,description:e.description,descriptionHash:e.descriptionHash,startsAt:Number(e.startsAt),endsAt:Number(e.endsAt),published:e.published,eligibleCount:Number(e.eligibleCount),totalVotes:Number(e.totalVotes),options:[...r[0]],counts:r[1].map(Number),phase:Number(phase)};
}
// List views need one metadata call per election. Details and audits still
// read the full ballot and the phase reported by the contract.
async function readSummary(contract, id, blockTag, timestamp) {
  const e = await contract.getElection(id, {blockTag});
  const startsAt = Number(e.startsAt);
  const endsAt = Number(e.endsAt);
  let phase = 0;
  if (e.published) phase = timestamp < startsAt ? 1 : timestamp < endsAt ? 2 : 3;
  return {
    id, organizer: e.organizer, title: e.title, description: e.description,
    published: e.published, startsAt, endsAt, phase,
    eligibleCount: Number(e.eligibleCount), totalVotes: Number(e.totalVotes)
  };
}

export async function readElectionPage(contract,provider,{previous=0,pageSize=24,snapshot,count,summary=false}={}){
  const blockTag=snapshot??Number(BigInt(await provider.send('eth_blockNumber',[])));
  const total=count??Number(await contract.electionCount({blockTag}));
  const upto=Math.min(total,previous+pageSize),entries=[];
  const timestamp = summary && upto > previous ? (await provider.getBlock(blockTag))?.timestamp : null;
  for (let offset = previous; offset < upto; offset++) {
    const id = total - offset;
    entries.push(Number.isSafeInteger(timestamp)
      ? await readSummary(contract, id, blockTag, timestamp)
      : await readElection(contract, id, blockTag));
  }
  return {snapshot:blockTag,count:total,loaded:upto,entries};
}
export async function queryLogs(contract,filter,fromBlock,toBlock,onProgress=()=>{},{signal}={}){
  signal?.throwIfAborted();
  const provider=contract.runner?.provider||contract.runner;
  const chainId = (await provider?.getNetwork?.())?.chainId;
  const fisco = chainId === 20200n;
  // Sparse public histories can span millions of blocks. Learn a smaller
  // window when the endpoint rejects a large range, without retrying it on every page.
  let windowSize = chainId === 71n ? 64000 : 2000;
  const topics=fisco?await filter.getTopicFilter():null;
  const address=fisco?await contract.getAddress():null;
  const matchesTopics=actual=>topics.every((wanted,i)=>wanted==null||(Array.isArray(wanted)?wanted:[wanted]).some(t=>t.toLowerCase()===actual[i]?.toLowerCase()));
  async function readRange(a,b){
    if(!fisco)return contract.queryFilter(filter,a,b);
    // BCOS 3.16.4 range queries omitted recent events while exact-block queries
    // returned them. Read exact blocks, then enforce indexed topics locally.
    // ethers drops empty topic arrays during getLogs normalization; use raw
    // RPC so BCOS receives its required explicit topics: [].
    const raw=[];
    for(let first=a;first<=b;first+=8){
      signal?.throwIfAborted();
      const pages=await Promise.all(Array.from({length:Math.min(8,b-first+1)},async(_,i)=>{
        const n=first+i,tag='0x'+n.toString(16);
        const logs=await provider.send('eth_getLogs',[{address,topics:[],fromBlock:tag,toBlock:tag}]);
        if(!Array.isArray(logs)||logs.some(l=>Number(BigInt(l.blockNumber))!==n))throw Error('节点未返回有效的指定区块事件列表');
        return logs;
      }));
      raw.push(...pages.flat());
    }
    const integer=value=>{const n=Number(BigInt(value));if(!Number.isSafeInteger(n))throw Error('事件索引超出安全范围');return n;};
    return raw.filter(log=>log.address.toLowerCase()===address.toLowerCase()&&matchesTopics(log.topics)).map(rawLog=>{
      const log=new Log({...rawLog,blockNumber:integer(rawLog.blockNumber),transactionIndex:integer(rawLog.transactionIndex),index:integer(rawLog.logIndex)},provider);
      if(log.blockNumber<a||log.blockNumber>b||log.removed)throw Error('节点返回了范围外或已移除的事件');
      const parsed=contract.interface.parseLog(log);
      if(!parsed)throw Error('返回了无法解码的合约事件');
      return new EventLog(log,contract.interface,parsed.fragment);
    });
  }
  async function chunk(a,b,retries=0){signal?.throwIfAborted();try{return await readRange(a,b);}catch(e){
    signal?.throwIfAborted();
    const detail=[e.message,e.shortMessage,e.info?.error?.message,e.error?.message].filter(Boolean).join(' ');
    // A public RPC can throttle a sequence of small reads. Retry the same
    // range with bounded backoff; never turn throttling into range fan-out.
    if(/too many requests|rate limit|request rate exceeded/i.test(detail)){
      if(provider?.managedRetries||retries>=3)throw e;
      await new Promise(resolve=>setTimeout(resolve,350*2**retries));
      return chunk(a,b,retries+1);
    }
    // Split only a range/result-size rejection. An outage or rate limit must not fan out into thousands of RPC calls.
    const rangeRejected=/block range|range (?:is )?too (?:large|wide)|too many (?:results|logs)|response size|query returned more than|result set.{0,60}too large|limited to .{0,40}blocks|maximum .{0,40}block range/i.test(detail);
    if (a === b || !rangeRejected) throw e;
    const mid = Math.floor((a+b)/2);
    windowSize = Math.min(windowSize, Math.max(2000, mid - a + 1));
    return [...await chunk(a, mid), ...await chunk(mid+1, b)];
  }}
  async function scan(start) {
    const all = [];
    while (start <= toBlock) {
      const end = Math.min(start + windowSize - 1, toBlock);
      const logs = await chunk(start, end);
      signal?.throwIfAborted();
      for (const log of logs) all.push(log);
      onProgress(end, toBlock);
      start = end + 1;
    }
    return all.sort((a,b) => a.blockNumber - b.blockNumber || a.index - b.index);
  }
  // BCOS uses its native exact-block reads. The public RPC cache is separate.
  if (fisco) return scan(fromBlock);
  return readHistory(contract, filter, fromBlock, toBlock, scan, onProgress, signal);
}
export async function readEligibility(contract,provider,id,{signal,onProgress,blockTag}={}){
  signal?.throwIfAborted();
  const snapshot=blockTag??Number(BigInt(await provider.send('eth_blockNumber',[])));
  signal?.throwIfAborted();
  const from=Number(await contract.deploymentBlock({blockTag:snapshot}));
  const logs=await queryLogs(contract,contract.filters.EligibilityChanged(id),from,snapshot,onProgress,{signal});
  const members=new Map();
  for(const log of logs)members.set(log.args.voter.toLowerCase(),{address:log.args.voter,allowed:log.args.allowed});
  const addresses=[...members.values()].filter(x=>x.allowed).map(x=>x.address).sort();
  const election=await contract.getElection(id,{blockTag:snapshot});
  signal?.throwIfAborted();
  if (addresses.length !== Number(election.eligibleCount)) {
    clearHistory(contract);
    throw Error('资格事件与链上人数不一致，请重新读取');
  }
  return {snapshot,addresses};
}
export async function auditElection(contract,provider,id,onProgress){
  // All reads use one snapshot; never compare logs to a moving latest tally.
  const blockNumber=Number(await provider.send('eth_blockNumber',[]));
  const block=await provider.getBlock(blockNumber);if(!block)throw Error('无法读取核验区块');
  const e=await readElection(contract,id,blockNumber);
  const from=Number(await contract.deploymentBlock({blockTag:blockNumber}));
  const logs=await queryLogs(contract,contract.filters.VoteCast(id),from,blockNumber,onProgress);
  const counts=e.options.map(()=>0),seen=new Set();const errors=[];
  for(const log of logs){const voter=log.args.voter.toLowerCase(),option=Number(log.args.optionId),timestamp=Number(log.args.timestamp);
    if(seen.has(voter))errors.push('发现重复投票地址');seen.add(voter);
    if(option<0||option>=counts.length)errors.push('选项编号无效');else counts[option]++;
    if(timestamp<e.startsAt||timestamp>=e.endsAt)errors.push('投票时间越界');
  }
  if(logs.length!==e.totalVotes)errors.push('总票数不一致');
  if(counts.some((c,i)=>c!==e.counts[i]))errors.push('选项票数不一致');
  if(e.totalVotes>e.eligibleCount)errors.push('票数超过资格人数');
  if(keccak256(toUtf8Bytes(e.description))!==e.descriptionHash)errors.push('活动说明哈希不一致');
  // Re-read by RPC to avoid the provider cache masking a reorganisation.
  const again=await provider.send('eth_getBlockByNumber',['0x'+blockNumber.toString(16),false]);
  if(again?.hash!==block.hash)throw Error('核验期间发生区块重组，请重试');
  if (errors.length) clearHistory(contract);
  return {ok:errors.length===0,errors,electionId:id,snapshotBlock:blockNumber,snapshotHash:block.hash,chainTotal:e.totalVotes,eventTotal:logs.length,uniqueVoters:seen.size,counts,options:e.options,logs:logs.map(l=>({voter:l.args.voter,optionId:Number(l.args.optionId),timestamp:Number(l.args.timestamp),transactionHash:l.transactionHash,blockNumber:l.blockNumber,logIndex:l.index}))};
}
export const ERROR_ZH={UnknownElection:'活动不存在',NotCreator:'只有该活动的组织方可以操作',NotAdmin:'只有平台管理员可以授权',NotOrganizer:'当前钱包尚未获得组织方权限',RulesFrozen:'活动已发布，资格名单已锁定',AlreadyVoted:'该钱包在本场活动中已经投过票',NotEligible:'当前钱包不在本场活动的资格名单中',VotingClosed:'当前不在投票时间内',NotPublished:'活动尚未发布',StartPassed:'开始时间已过，请重新创建活动',NoVoters:'请先添加至少一名有资格的投票者',AlreadyPublished:'活动已经发布',InvalidTime:'开始时间须晚于链上当前时间，结束时间须晚于开始时间',InvalidOption:'选项编号无效',DuplicateOption:'选项名称不能重复',InvalidDescription:'说明须为 1–2400 个 UTF-8 字节',InvalidBatch:'每次可添加 1–150 个地址',ZeroAddress:'不能使用零地址',InvalidTitle:'标题须为 1–240 个 UTF-8 字节',InvalidOptions:'请填写 2–20 个选项',InvalidOptionName:'选项须为 1–120 个 UTF-8 字节',AdminRequired:'不能取消管理员自身的组织方权限'};
export function errorText(e){
  if(e.code==='ACTION_REJECTED'||e.code===4001)return '你取消了钱包操作';
  const reasons=[e.reason,e.shortMessage,e.message,e.info?.error?.message,e.error?.message];
  // BCOS returns revert bytes with RPC code 16 and an empty message. ethers
  // reports "missing revert data" but preserves the actual data in info.error.
  for(const data of [e.data,e.info?.error?.data,e.error?.data]){
    if(typeof data==='string'&&data.startsWith('0x08c379a0')){
      try{reasons.unshift(AbiCoder.defaultAbiCoder().decode(['string'],'0x'+data.slice(10))[0]);}catch{}
    }
  }
  const s=reasons.filter(Boolean).join(' ');
  for(const [key,value]of Object.entries(ERROR_ZH))if(s.includes(key))return value;
  if(/too many requests|rate limit|request rate exceeded/i.test(s))return '公共 RPC 请求过于频繁，请稍后重新核验';
  return e.shortMessage||e.message||'操作失败，请检查网络后重试';
}
