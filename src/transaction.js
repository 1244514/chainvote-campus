import { formatEther, getAddress } from 'ethers';
import {checkNetwork} from './networks.js';

// Air chains do not produce empty blocks. Gas estimation against an old block
// can pass even after the real publication deadline. Check the local clock too,
// including after a person has spent time reviewing the signing dialog.
export function assertElectionStart(startsAt, reason='StartPassed', nowMs=Date.now()) {
  if(!Number.isFinite(Number(startsAt)) || Number(startsAt)<=Math.floor(nowMs/1000))throw Error(reason);
}

export async function prepareTransaction(signer, request, chainId) {
  const provider = signer.provider;
  if (!provider) throw Error('账户尚未连接区块链节点');
  const actual = (await provider.getNetwork()).chainId;
  await checkNetwork(provider, chainId);
  const from = await signer.getAddress();
  if (request.from && getAddress(request.from) !== getAddress(from)) throw Error('交易发送账户不一致');
  if (BigInt(request.value ?? 0) !== 0n) throw Error('本应用不发送转账交易');
  const gas = await provider.estimateGas({ ...request, from });
  let gasLimit = (gas * 120n + 99n) / 100n;
  // eSpace also requires at least 100 gas per calldata byte (CIP-130).
  if (actual === 71n) {
    const dataGas = BigInt(((request.data ?? '0x').length - 2) / 2) * 100n;
    if (dataGas > gasLimit) gasLimit = dataGas;
  }
  const fee = await provider.getFeeData();
  if (actual === 71n && (fee.gasPrice == null || fee.gasPrice <= 0n)) throw Error('公共测试网未返回有效 Gas 价格，请稍后重试');
  const pricing = actual !== 71n && fee.maxFeePerGas != null && fee.maxPriorityFeePerGas != null
    ? { maxFeePerGas: fee.maxFeePerGas, maxPriorityFeePerGas: fee.maxPriorityFeePerGas }
    : { gasPrice: fee.gasPrice ?? 0n };
  const ceiling = gasLimit * (pricing.maxFeePerGas ?? pricing.gasPrice);
  if (await provider.getBalance(from) < ceiling) throw Error(actual === 71n
    ? '测试 CFX 余额不足，请在“我的账户”打开官方测试币领取入口，为当前公开地址领取测试 CFX'
    : '执行配额不足，请联系联盟链管理员为公开账户地址配置配额，无需购买 ETH');
  return { request: { ...request, chainId: actual, gasLimit, ...pricing }, from, gasLimit, maximumFee: ceiling, maximumFeeEth: formatEther(ceiling) };
}
