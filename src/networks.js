// Only development/test networks are enabled. Never add a mainnet implicitly.
export const DEFAULT_NETWORK = 'conflux';
export const NETWORKS = {
  conflux: { chainId: 71, name: 'Conflux eSpace 公共测试网', hex: '0x47',
    rpc: 'https://evmtestnet.confluxrpc.com',
    explorer: 'https://evmtestnet.confluxscan.org', currency: '测试 CFX',
    faucet: 'https://efaucet.confluxnetwork.org/' },
  fisco: { chainId: 20200, name: 'FISCO BCOS 联盟链', hex: '0x4ee8',
    rpc: 'http://127.0.0.1:18545', explorer: '', currency: '联盟链配额' }
};
export function initialConfig(stored) {
  return stored && NETWORKS[stored.network]
    ? stored
    : {network:DEFAULT_NETWORK,rpc:NETWORKS[DEFAULT_NETWORK].rpc,address:'',apiBase:stored?.apiBase||''};
}
export function validateRpc(rpc) {
  const u = new URL(rpc);
  if (u.username || u.password || (u.protocol !== 'https:' &&
    !(u.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(u.hostname)))) {
    throw Error('远程节点必须使用 HTTPS；HTTP 仅允许本机节点，不要在地址中填写密码');
  }
  return u.href;
}
export async function checkFisco(provider) {
  if (Number((await provider.getNetwork()).chainId) !== 20200) throw Error('请连接 Chain ID 为 20200 的 FISCO BCOS 联盟链');
  const version = await provider.send('web3_clientVersion', []);
  if (!/fisco|bcos/i.test(String(version))) throw Error('节点未返回 FISCO BCOS 标识，不能用以太坊或模拟节点代替');
  const parts=String(version).match(/(?:^|[^\d])(\d+)\.(\d+)\.(\d+)/);
  if(!parts||Number(parts[1])!==3||Number(parts[2])<12)throw Error('需要 FISCO BCOS 3.12+；本项目目标节点为 3.16.4');
  return version;
}

export async function checkNetwork(provider, chainId) {
  const expected = BigInt(chainId);
  if (![71n, 20200n, 31337n].includes(expected)) throw Error('仅允许受支持的测试网络，禁止主网交易');
  if (BigInt((await provider.getNetwork()).chainId) !== expected) throw Error('RPC 网络链 ID 与所选网络不一致');
  if (expected === 20200n) return checkFisco(provider);
  return expected;
}
