import fs from 'node:fs';
import {Interface,formatEther} from 'ethers';
import {ManagedRpcProvider} from '../../src/rpc-provider.js';
const root=new URL('./',import.meta.url),plan=JSON.parse(fs.readFileSync(new URL('plan.json',root),'utf8'));
const abi=JSON.parse(fs.readFileSync(new URL('../../public/contract.json',root),'utf8')).abi,iface=new Interface(abi),provider=new ManagedRpcProvider('https://evmtestnet.confluxrpc.com');
try{
 const results=[];
 for(const [label,hash] of Object.entries(plan).filter(([name])=>name.endsWith('Hash'))){
  const receipt=await provider.send('eth_getTransactionReceipt',[hash]);
  if(!receipt||receipt.transactionHash.toLowerCase()!==hash.toLowerCase()||Number(BigInt(receipt.status))!==1)throw Error('Receipt missing or failed: '+label);
  const block=await provider.send('eth_getBlockByNumber',[receipt.blockNumber,false]);if(block.hash!==receipt.blockHash)throw Error('Block changed');
  const events=receipt.logs.filter(l=>l.address.toLowerCase()===plan.contract.toLowerCase()).map(l=>{const p=iface.parseLog(l);return {name:p.name,args:p.fragment.inputs.map((input,index)=>({name:input.name,value:p.args[index]}))};});
  results.push({label,hash,blockNumber:Number(BigInt(receipt.blockNumber)),blockHash:receipt.blockHash,status:1,from:receipt.from,to:receipt.to,gasUsed:receipt.gasUsed,feeTestCFX:receipt.gasFee?formatEther(BigInt(receipt.gasFee)):null,events,raw:receipt});
 }
 const text=JSON.stringify({at:new Date().toISOString(),scope:'actual Conflux testnet receipts and block hash checks',results},(_,value)=>typeof value==='bigint'?value.toString():value,2);
 fs.writeFileSync(new URL('receipts.json',root),text);console.log(JSON.stringify(results.map(({label,hash,blockNumber,status,feeTestCFX,events})=>({label,hash,blockNumber,status,feeTestCFX,events})),(_,v)=>typeof v==='bigint'?v.toString():v,2));
}finally{provider.destroy();}
