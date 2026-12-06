import {getAddress,isAddress} from 'ethers';
import {NETWORKS,initialConfig,validateRpc} from './networks.js';

// The official deployment is supplied by the build, never by a visitor's URL
// or localStorage. Maintenance is a separate, explicit build mode.
export function systemPolicy(deployment,{maintenance=false}={}) {
  if(!NETWORKS[deployment.network]||!isAddress(deployment.address)||NETWORKS[deployment.network].chainId!==deployment.chainId)throw Error('正式系统配置无效');
  // An empty apiBase means same-origin: the site's own /api path, so the
  // browser never resolves a separate API host.
  const trusted=value=>{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('正式资料服务必须使用可信HTTPS来源');return url.origin;};
  let apiBase=deployment.apiBase||'';
  if(apiBase)apiBase=trusted(apiBase);
  const apiFallbacks=Object.freeze([...(Array.isArray(deployment.apiFallbacks)?deployment.apiFallbacks:[])]
    .map(trusted).filter((value,index,all)=>value!==apiBase&&all.indexOf(value)===index));
  const official=Object.freeze({network:deployment.network,rpc:validateRpc(deployment.rpc),address:getAddress(deployment.address),apiBase,apiFallbacks});
  const matches=config=>config?.network===official.network&&String(config.address).toLowerCase()===official.address.toLowerCase()&&validateRpc(config.rpc)===official.rpc;
  return Object.freeze({
    maintenance,official,
    resolve(saved,params=new URLSearchParams()) {
      if(maintenance){
        const config={...initialConfig(saved)};
        if(NETWORKS[params.get('network')]&&(!params.has('contract')||isAddress(params.get('contract')||'')))Object.assign(config,{network:params.get('network'),rpc:params.get('rpc')||NETWORKS[params.get('network')].rpc,address:params.get('contract')||''});
        return {config,warning:''};
      }
      let conflict=false;
      if(params.has('network')&&params.get('network')!==official.network)conflict=true;
      if(params.has('contract')&&params.get('contract')?.toLowerCase()!==official.address.toLowerCase())conflict=true;
      if(params.has('rpc')){try{if(validateRpc(params.get('rpc'))!==official.rpc)conflict=true;}catch{conflict=true;}}
      return {config:{...official},warning:conflict?'链接中的网络或合约不属于正式系统，已拒绝切换。当前仍连接本系统。':''};
    },
    assert(config){if(!maintenance&&!matches(config))throw Error('正式系统的网络、节点和合约不可由访问者更换');},
    assertRecovery(config,address){this.assert(config);if(!maintenance&&address.toLowerCase()!==official.address.toLowerCase())throw Error('该部署不属于正式系统，未更改当前合约');},
    share(origin,id,config){
      this.assert(config);const url=new URL('/',origin);
      if(maintenance){url.searchParams.set('network',config.network);url.searchParams.set('rpc',config.rpc);url.searchParams.set('contract',config.address);}
      if(id)url.searchParams.set('election',String(id));return url.href;
    }
  });
}
