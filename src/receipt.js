// BCOS 3.16 may return a native nonce larger than JS's safe integer in
// eth_getTransactionByHash. Poll receipts directly; never parse that transaction.
export async function waitForReceipt(provider, hash, {timeoutMs=120000,pollMs=1000}={}) {
  const until=Date.now()+timeoutMs;
  do {
    const raw=await provider.send('eth_getTransactionReceipt',[hash]);
    if(raw){
      if(raw.transactionHash?.toLowerCase()!==hash.toLowerCase())throw Error('交易回执哈希不匹配');
      if(!raw.blockHash||raw.blockNumber==null||raw.status==null)throw Error('交易尚未提供完整区块回执');
      const block=await provider.send('eth_getBlockByNumber',[raw.blockNumber,false]);
      if(block?.hash?.toLowerCase()!==raw.blockHash.toLowerCase())throw Error('回执所在区块发生变化，请重新查询');
      return {...raw,raw,hash:raw.transactionHash,status:Number(BigInt(raw.status)),blockNumber:Number(BigInt(raw.blockNumber)),
        logs:(raw.logs||[]).map(l=>({...l,index:Number(BigInt(l.logIndex??l.index??0))}))};
    }
    if(Date.now()>=until)break;
    await new Promise(resolve=>setTimeout(resolve,pollMs));
  }while(Date.now()<=until);
  throw Error('等待交易确认超时，请按交易哈希查询回执，不要重复提交');
}
