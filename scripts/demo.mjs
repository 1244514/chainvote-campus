import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {build} from 'vite';
import ganache from 'ganache';
import {BrowserProvider, ContractFactory} from 'ethers';

const port = 5188;
const origin = 'http://127.0.0.1:' + port;
function openDemo() {
  if (process.platform==='win32' && process.argv.includes('--open')) {
    spawn('explorer.exe',[origin],{stdio:'ignore',windowsHide:true}).unref();
  }
}
const existing = await fetch(origin,{signal:AbortSignal.timeout(1200)}).catch(()=>null);
if (existing?.headers.get('x-chainvote')==='local-demo') {
  console.log('ChainVote 已在运行  '+origin);
  openDemo();
  process.exit(0);
}
const artifact = JSON.parse(readFileSync('public/contract.json','utf8'));
const chainId = 31337;
const engine = ganache.provider({
  chain:{chainId, hardfork:'shanghai', time:new Date(Date.now()-3600_000)},
  wallet:{totalAccounts:9}, logging:{quiet:true}
});
const provider = new BrowserProvider(engine, undefined, {cacheTimeout:-1});
const accounts = await provider.listAccounts();
const [admin, organizer, first, second, ...others] = accounts;
const contract = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy();
await contract.waitForDeployment();
const address = await contract.getAddress();
const mine = async tx => (await tx).wait();
await mine(contract.setOrganizer(organizer.address, true));
const now = Math.floor(Date.now()/1000);
const ballots = [
  ['校园摄影展主题征集','为本届摄影展选一个主题，入选作品将在图书馆展出。',['校园四季','光影建筑','人物故事'], -2400, -1200],
  ['图书馆自习区改造','新学期计划改造三楼东区，请选出你最希望增加的学习空间。',['静音自习室','小组研讨间','开放阅读区'], 86400, 604800],
  ['校园文化节开幕活动','从三个学生社团的提案中选出开幕活动。每个有资格的地址可以投一票。',['草坪音乐会','创意市集','露天电影夜'], -600, 259200]
];
const host = contract.connect(organizer);
for (const [i,[title, description, options, start, end]] of ballots.entries()) {
  await mine(host.createElection(title,description,options,now+start,now+end));
  await mine(host.setEligibility(i+1,accounts.slice(2).map(a=>a.address),true));
  await mine(host.publishElection(i+1));
}
async function advance(seconds) {
  await engine.request({method:'evm_increaseTime',params:[seconds]});
  await engine.request({method:'evm_mine', params:[]});
}
await advance(1800);
for (const [i, voter] of others.entries()) await mine(contract.connect(voter).vote(1,i%3));
await advance(1800);
for (const [i, voter] of others.slice(0,3).entries()) await mine(contract.connect(voter).vote(3,i%2));
const members = [first,second,organizer,admin].map((a,i)=>({
  address:a.address, label:['投票者甲','投票者乙','组织方','管理员'][i]
}));
const demo = {network:'demo',chainId,address,rpc:origin+'/rpc',members};
const {output} = await build({
  configFile:false, mode:'demo', publicDir:false, logLevel:'error',
  define:{__CHAINVOTE_DEMO__:JSON.stringify(demo)},
  build:{target:'es2022',write:false}
});
const files = new Map(output.map(f=>['/'+f.fileName, f.type==='chunk'?f.code:f.source]));
files.set('/contract.json', JSON.stringify(artifact));
const mime = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'};
const reads = new Set(['eth_chainId','eth_blockNumber','eth_call','eth_getCode','eth_getBalance',
  'eth_getLogs','eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionReceipt',
  'eth_getTransactionByHash','eth_getTransactionCount','eth_estimateGas','eth_gasPrice',
  'eth_maxPriorityFeePerGas','eth_feeHistory']);
async function rpc({id,method,params}) {
  try {
    if (!reads.has(method)) {
      const tx = params?.[0];
      if (method !== 'eth_sendTransaction' || tx?.to?.toLowerCase() !== address.toLowerCase()
        || !members.some(a=>a.address.toLowerCase()===tx.from?.toLowerCase())
        || BigInt(tx.value??0)!==0n || Number(tx.chainId)!==chainId)
        throw Error('仅允许在本机演示合约上操作');
    }
    return {jsonrpc:'2.0',id,result:await engine.request({method,params})};
  } catch (e) {
    return {jsonrpc:'2.0',id,error:{code:e.code??-32000,message:e.message,data:e.data}};
  }
}
// Serve only the in-memory build. No development filesystem, stored wallet,
// general signing method or off-machine JSON-RPC endpoint is exposed.
const server = createServer(async (req,res)=>{
  const fail = status=>{res.writeHead(status);res.end();};
  if (req.headers.host!==new URL(origin).host) return fail(403);
  res.setHeader('X-ChainVote','local-demo');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  const path = req.url.split('?')[0];
  if (path==='/rpc') {
    if (req.method!=='POST'||req.headers.origin!==origin) return fail(403);
    try {
      let body='';
      for await(const part of req) {body+=part; if(body.length>262144)return fail(413);}
      const response = await rpc(JSON.parse(body));
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(response));
    } catch {fail(400);}
    return;
  }
  const key = path==='/'?'/index.html':path;
  if (!files.has(key)) return fail(404);
  res.setHeader('Content-Type',mime[key.split('.').pop()]+'; charset=utf-8');
  res.end(files.get(key));
});
server.listen(port,'127.0.0.1',()=>{
  console.log('ChainVote 本机演示已启动  '+origin+'  ·  Ctrl+C 停止并重置');
  openDemo();
});
const timer = setInterval(()=>engine.request({method:'evm_mine',params:[]}),15000);
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{
  clearInterval(timer);
  server.close();
  provider.destroy();
  await engine.disconnect();
});
