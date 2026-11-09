import { JsonRpcProvider, getAddress, parseEther } from 'ethers';

export async function fundLocalAccount(address, rpc = 'http://127.0.0.1:8545') {
  address = getAddress(address);
  const u = new URL(rpc);
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) throw Error('Local faucet only');
  const provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1, batchMaxCount: 1 });
  provider.pollingInterval = 100;
  try {
    if ((await provider.getNetwork()).chainId !== 31337n) throw Error('Local faucet requires chain 31337');
    if (await provider.getBalance(address) >= parseEther('0.1')) throw Error('该账户已有足够的本地测试币');
    const sender = await provider.getSigner(0);
    const receipt = await (await sender.sendTransaction({ to: address, value: parseEther('1') })).wait();
    return { chainId: 31337, address, transactionHash: receipt.hash, amount: '1', blockNumber: receipt.blockNumber };
  } finally { provider.destroy(); }
}
