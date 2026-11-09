import {FetchRequest, JsonRpcProvider} from 'ethers';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const queues = new Map();
const readMethods = new Set(['eth_chainId','eth_blockNumber','eth_call','eth_getCode','eth_getBalance','eth_getLogs','eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_estimateGas','eth_gasPrice','eth_maxPriorityFeePerGas','eth_feeHistory','web3_clientVersion']);
export const isRateLimit = error => /too many requests|rate limit|request rate exceeded|\b429\b/i.test([error?.message,error?.shortMessage,error?.error?.message,error?.info?.error?.message,error?.status,error?.info?.responseStatus].filter(Boolean).join(' '));
const isTransient = error => isRateLimit(error) || /fetch failed|network error|timeout|timed out|502|503|504/i.test(String(error?.message || error));

export class RpcQueue {
  constructor({interval=260, retries=3, pause=sleep, now=Date.now}={}) {Object.assign(this,{interval,retries,pause,now});this.tail=Promise.resolve();this.last=0;}
  run(action, retryable=true) {
    const job=this.tail.then(async()=>{
      for(let attempt=0;;attempt++) {
        await this.pause(Math.max(0,this.interval-(this.now()-this.last)));
        this.last=this.now();
        try{return await action();}catch(error){
          if(!retryable || attempt>=this.retries || !isTransient(error))throw error;
          await this.pause(500*2**attempt);
        }
      }
    });
    this.tail=job.catch(()=>{});return job;
  }
}

export class ManagedRpcProvider extends JsonRpcProvider {
  constructor(url, network, options={}) {
    const request=new FetchRequest(url);request.timeout=15000;
    super(request,network,{batchMaxCount:1,...options});
    const key=new URL(url).href;
    if(!queues.has(key))queues.set(key,new RpcQueue({interval:['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname)?0:260}));
    this.rpcQueue=queues.get(key);this.managedRetries=true;
  }
  async _send(payload) {
    const safe=(Array.isArray(payload)?payload:[payload]).every(p=>readMethods.has(p.method));
    return this.rpcQueue.run(async()=>{
      if(this.destroyed)throw Error('RPC connection closed');
      const result=await super._send(payload);
      const throttle=result.find(r=>r.error&&isRateLimit(r.error));
      if(safe&&throttle)throw Object.assign(Error(throttle.error.message),{error:throttle.error});
      return result;
    },safe);
  }
}
