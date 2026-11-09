import {Contract,isAddress,getAddress} from 'ethers';
import {checkNetwork} from './networks.js';
import {matchesRuntime} from './chain.js';
import {waitForReceipt} from './receipt.js';

export async function recoverDeployment(provider,hash,artifact,chainId){
  if(!/^0x[\da-f]{64}$/i.test(hash))throw Error('交易哈希格式不正确');
  await checkNetwork(provider,chainId);
  const receipt=await waitForReceipt(provider,hash,{timeoutMs:15000});
  if(receipt.status!==1)throw Error('链上部署执行失败；请保留此回执');
  if(!isAddress(receipt.contractAddress||''))throw Error('此交易不是合约部署交易');
  if(!matchesRuntime(await provider.getCode(receipt.contractAddress),artifact))throw Error('合约字节码与当前源码不一致，未修改配置');
  const contract=new Contract(receipt.contractAddress,artifact.abi,provider);
  if(Number(await contract.deploymentBlock())!==receipt.blockNumber)throw Error('部署区块与合约记录不一致');
  if(!isAddress(receipt.from||'')||getAddress(await contract.admin())!==getAddress(receipt.from))throw Error('管理员与部署交易发送账户不一致');
  return receipt;
}
