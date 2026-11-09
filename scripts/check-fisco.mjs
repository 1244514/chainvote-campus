import {JsonRpcProvider} from 'ethers';
import {checkFisco,validateRpc} from '../src/networks.js';
const rpc=process.env.FISCO_RPC_URL||'http://127.0.0.1:18545';
validateRpc(rpc);
const p=new JsonRpcProvider(rpc,undefined,{batchMaxCount:1});
try{
  const version=await checkFisco(p),block=await p.send('eth_blockNumber',[]);
  console.log(JSON.stringify({network:'FISCO BCOS',rpc,chainId:20200,version,blockNumber:Number(BigInt(block)),note:'Node read passed; not a deployment or voting test.'},null,2));
}catch(e){console.error('FISCO BCOS node unavailable:',e.shortMessage||e.message);process.exitCode=1;}
finally{p.destroy();}
