import {NETWORKS,validateRpc} from './networks.js';
import {policy} from './site-policy.js';
import {ManagedRpcProvider} from './rpc-provider.js';
import {recoverDeployment} from './recovery-service.js';
import {errorText} from './chain.js';
let saved;try{saved=JSON.parse(localStorage.getItem('chainvote-config')||'null');}catch{}
const config=policy.resolve(saved).config,networkSelect=document.querySelector('#recovery-network'),rpc=document.querySelector('#recovery-rpc');
for(const [key,network] of Object.entries(NETWORKS)){const option=document.createElement('option');option.value=key;option.textContent=network.name+' · '+network.chainId;networkSelect.append(option);}
networkSelect.value=config.network;rpc.value=config.rpc||NETWORKS[config.network].rpc;
if(!policy.maintenance){
  networkSelect.disabled=true;rpc.readOnly=true;
  document.querySelector('h1').textContent='正式系统部署回执核验';
  document.querySelector('main > p').textContent='仅核对正式合约的部署交易，不更换网络或合约。无需解锁账户，不会发送交易。';
}
networkSelect.onchange=()=>{rpc.value=NETWORKS[networkSelect.value].rpc;};
document.querySelector('#recovery-form').onsubmit=async event=>{
  event.preventDefault();const result=document.querySelector('#result'),button=event.currentTarget.querySelector('button');let provider;
  button.disabled=true;
  try{
    result.textContent='正在读取回执…';document.querySelector('#receipt').textContent='';const network=networkSelect.value,url=validateRpc(rpc.value.trim());
    policy.assert({...config,network,rpc:url});
    provider=new ManagedRpcProvider(url);
    const response=await fetch('/contract.json');if(!response.ok)throw Error('无法读取合约编译产物');
    const receipt=await recoverDeployment(provider,document.querySelector('#tx-hash').value.trim(),await response.json(),NETWORKS[network].chainId);
    policy.assertRecovery({...config,network,rpc:url},receipt.contractAddress);
    document.querySelector('#receipt').textContent=JSON.stringify(receipt.raw,null,2);
    if(policy.maintenance)localStorage.setItem('chainvote-config',JSON.stringify({...config,network,rpc:url,address:receipt.contractAddress}));
    result.textContent=(policy.maintenance?'部署成功，已恢复测试合约地址：':'正式系统部署回执核验通过，合约保持为：')+receipt.contractAddress+'；区块 #'+receipt.blockNumber;
  }catch(error){result.textContent=errorText(error);}
  finally{provider?.destroy();button.disabled=false;}
};
