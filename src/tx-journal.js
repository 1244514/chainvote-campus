import {keccak256} from 'ethers';
export const JOURNAL_KEY='chainvote-transactions-v1';
export class TransactionJournal {
  constructor(storage){this.storage=storage;}
  list(){
    const raw=this.storage.getItem(JOURNAL_KEY);if(!raw)return [];
    let rows;try{rows=JSON.parse(raw);}catch{throw Error('交易记录损坏，请保留原数据并按交易哈希查询');}
    if(!Array.isArray(rows)||rows.some(r=>!/^0x[\da-f]{64}$/i.test(r.hash)||![71,20200,31337].includes(r.chainId)))throw Error('交易记录格式无效');
    return rows;
  }
  save(record){
    const rows=this.list(),index=rows.findIndex(r=>r.hash===record.hash&&r.chainId===record.chainId);
    const next={...(index<0?{}:rows[index]),...record,updatedAt:new Date().toISOString()};
    if(!/^0x[\da-f]{64}$/i.test(next.hash)||![71,20200,31337].includes(next.chainId))throw Error('交易记录格式无效');
    if(index<0)rows.push(next);else rows[index]=next;
    // Pending hashes are never silently evicted.
    const pending=rows.filter(r=>r.status==='pending'),done=rows.filter(r=>r.status!=='pending').slice(-50);
    this.storage.setItem(JOURNAL_KEY,JSON.stringify([...done,...pending]));return next;
  }
  forNetwork(chainId,contract){return this.list().filter(r=>r.chainId===chainId&&(!contract||r.kind==='deploy'||r.contract?.toLowerCase()===contract.toLowerCase())).reverse();}
}

let broadcastTail=Promise.resolve();
async function withBroadcastLock(action){
  // Web Locks coordinate all tabs on this origin. Hold the lock across the
  // pending check, nonce read, signature, journal write and one broadcast.
  const browser=typeof window!=='undefined',locks=browser?globalThis.navigator?.locks:undefined;
  if(browser&&locks?.request)return locks.request('chainvote-broadcast-journal-v1',{mode:'exclusive'},action);
  if(browser)throw Error('当前浏览器不支持安全的跨标签页签名，请使用新版浏览器');
  const job=broadcastTail.then(action);broadcastTail=job.catch(()=>{});return job;
}

export async function broadcastTracked(signer,request,meta,journal,onRecorded=()=>{}){
  return withBroadcastLock(async()=>{
    const account=await signer.getAddress(),chainId=meta.chainId;
    if(journal.forNetwork(chainId).some(r=>r.status==='pending'&&r.account?.toLowerCase()===account.toLowerCase()))throw Error('此账户还有待确认交易，请先查询回执，确认后再提交新操作');
    if(signer.sendWalletTransaction){
      const hash=await signer.sendWalletTransaction(request);
      onRecorded(hash);
      try{journal.save({...meta,account,hash,status:'pending',createdAt:new Date().toISOString()});}
      catch{throw Error('钱包已发送交易，本机保存失败。请保留交易哈希并查询回执，不要重复提交：'+hash);}
      return {hash};
    }
    // A caller may have obtained its nonce before another tab submitted.
    const nonce=signer.provider.getTransactionCount?await signer.provider.getTransactionCount(account,'pending'):request.nonce;
    const raw=await signer.signTransaction(await signer.populateTransaction({...request,nonce})),hash=keccak256(raw);
    journal.save({...meta,account,hash,status:'pending',createdAt:new Date().toISOString()});
    onRecorded(hash);
    await signer.provider.broadcastTransaction(raw);
    return {hash};
  });
}
