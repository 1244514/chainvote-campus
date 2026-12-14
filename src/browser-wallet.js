import {getAddress, hexlify, toUtf8Bytes} from 'ethers';
import {NETWORKS} from './networks.js';

// Only offer the known public test network. A URL or a custom RPC cannot
// supply the network metadata sent to the user's extension.
export async function connectBrowserWallet(wallet) {
  if (!wallet?.request) throw Error('未检测到浏览器钱包。请启用 MetaMask 等钱包扩展后重试，也可以使用下方的网页账户。');
  const network = NETWORKS.conflux;
  await wallet.request({method:'eth_requestAccounts'});
  const switchChain = () => wallet.request({
    method:'wallet_switchEthereumChain', params:[{chainId:network.hex}]
  });
  if (Number(await wallet.request({method:'eth_chainId'})) !== network.chainId) {
    try { await switchChain(); }
    catch (error) {
      if (error.code !== 4902) throw error;
      await wallet.request({method:'wallet_addEthereumChain', params:[{
        chainId:network.hex, chainName:network.name, rpcUrls:[network.rpc],
        nativeCurrency:{name:'Conflux', symbol:'CFX', decimals:18},
        blockExplorerUrls:[network.explorer]
      }]});
      if (Number(await wallet.request({method:'eth_chainId'})) !== network.chainId) await switchChain();
    }
  }
  const [address] = await wallet.request({method:'eth_accounts'});
  if (!address) throw Error('钱包尚未授权账户，请在钱包中选择要连接的地址');
  const session = {wallet, address:getAddress(address), chainId:network.chainId};
  await verifySession(session);
  return session;
}

export function watchWallet({wallet}, onChange) {
  const events = ['accountsChanged','chainChanged','disconnect'];
  for (const event of events) wallet.on?.(event, onChange);
  return () => {
    for (const event of events) wallet.removeListener?.(event, onChange);
  };
}

async function verifySession({wallet, address, chainId}) {
  const [chain, accounts] = await Promise.all([
    wallet.request({method:'eth_chainId'}), wallet.request({method:'eth_accounts'})
  ]);
  if (Number(chain) !== chainId || !accounts[0] || getAddress(accounts[0]) !== address)
    throw Error('钱包网络或账户已变化，请重新连接');
}

// Simulation and receipt checks stay on the configured read provider. The
// wallet signs and broadcasts in one step, returning only a transaction hash.
export function walletSigner(session, provider, isCurrent) {
  const {address, wallet, chainId} = session;
  async function check() {
    await verifySession(session);
    if (!isCurrent()) throw Error('钱包已断开或切换，请重新连接');
  }
  return {
    provider, address, getAddress:async () => address,
    async signMessage(message) {
      await check();
      return wallet.request({method:'personal_sign', params:[hexlify(toUtf8Bytes(message)),address]});
    },
    async sendWalletTransaction(request) {
      if (Number(request.chainId) !== chainId || BigInt(request.value ?? 0) !== 0n)
        throw Error('交易网络或金额不符合当前投票系统要求');
      const tx = provider.getRpcTransaction({...request, from:address, nonce:undefined});
      await check();
      const hash = await wallet.request({method:'eth_sendTransaction', params:[tx]});
      if (!/^0x[\da-f]{64}$/i.test(hash)) throw Error('钱包未返回有效交易哈希，请先查看钱包记录，避免重复提交');
      return hash;
    }
  };
}
