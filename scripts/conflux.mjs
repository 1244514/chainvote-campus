import fs from 'node:fs';
import {Contract, ContractFactory, FetchRequest, JsonRpcProvider, Wallet, formatEther, getAddress, isAddress, keccak256} from 'ethers';
import {NETWORKS, checkNetwork, validateRpc} from '../src/networks.js';
import {matchesRuntime} from '../src/chain.js';
import {prepareTransaction} from '../src/transaction.js';
import {waitForReceipt} from '../src/receipt.js';

const command = process.argv[2] || 'check';
const option = name => {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw Error(`Missing value for ${name}`);
  return value;
};
const rpc = process.env.CONFLUX_RPC_URL || NETWORKS.conflux.rpc;
validateRpc(rpc);
const connection = new FetchRequest(rpc);
connection.timeout = 10000;
const provider = new JsonRpcProvider(connection, undefined, {batchMaxCount:1, cacheTimeout:-1});
const metadataPath = 'deployments/conflux.json';

try {
  if (!['check', 'deploy', 'verify'].includes(command)) throw Error('Choose check, deploy or verify');
  await checkNetwork(provider, 71);
  if (command === 'check') {
    const account = option('--account') || process.env.DEPLOYER_ADDRESS;
    if (account && !isAddress(account)) throw Error('Invalid public account address');
    console.log(JSON.stringify({network:NETWORKS.conflux.name, chainId:71,
      blockNumber:Number(BigInt(await provider.send('eth_blockNumber', []))),
      account:account ? getAddress(account) : undefined,
      balanceCFX:account ? formatEther(await provider.getBalance(account)) : undefined,
      faucet:NETWORKS.conflux.faucet, note:'RPC read only; no deployment transaction sent.'}, null, 2));
  } else {
    const artifact = JSON.parse(fs.readFileSync('artifacts/CampusVoting.json', 'utf8'));
    let receipt, expectedAdmin;
    if (command === 'verify') {
      const saved = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      if (saved.chainId !== 71) throw Error('Saved deployment is not Conflux eSpace Testnet');
      receipt = await waitForReceipt(provider, saved.transactionHash);
      expectedAdmin = saved.admin;
      if (getAddress(receipt.contractAddress) !== getAddress(saved.address)) throw Error('Saved contract address does not match receipt');
    } else {
      const resume = option('--resume');
      if (resume) {
        if (!/^0x[0-9a-fA-F]{64}$/.test(resume)) throw Error('Invalid deployment transaction hash');
        receipt = await waitForReceipt(provider, resume);
        expectedAdmin = receipt.from;
      } else {
        const key = process.env.DEPLOYER_PRIVATE_KEY;
        if (!/^0x[0-9a-fA-F]{64}$/.test(key || '')) throw Error('No valid local deployment key. Use the encrypted browser account, or configure DEPLOYER_PRIVATE_KEY locally; never send the key in chat.');
        const signer = new Wallet(key, provider);
        expectedAdmin = await signer.getAddress();
        const request = await new ContractFactory(artifact.abi, artifact.bytecode, signer).getDeployTransaction();
        const prepared = await prepareTransaction(signer, request, 71);
        const tx = await signer.sendTransaction(prepared.request);
        // Log the public hash before waiting so a timeout does not lose the transaction.
        console.log('Deployment submitted:', tx.hash);
        console.log('Explorer:', NETWORKS.conflux.explorer + '/tx/' + tx.hash);
        receipt = await waitForReceipt(provider, tx.hash);
      }
    }
    if (receipt.status !== 1 || !receipt.contractAddress || !expectedAdmin) throw Error('Deployment receipt failed');
    const address = getAddress(receipt.contractAddress);
    const code = await provider.getCode(address);
    if (!matchesRuntime(code, artifact)) throw Error('Deployed runtime does not match the compiled contract');
    const contract = new Contract(address, artifact.abi, provider);
    if (getAddress(await contract.admin()) !== getAddress(expectedAdmin)) throw Error('Contract administrator does not match the deployer');
    if (Number(await contract.deploymentBlock()) !== receipt.blockNumber) throw Error('Contract deployment block mismatch');
    const deployment = {network:'conflux', chainId:71, address, deploymentBlock:receipt.blockNumber,
      transactionHash:receipt.hash, blockHash:receipt.blockHash, admin:getAddress(expectedAdmin),
      runtimeCodeHash:keccak256(code), runtimeBytecodeVerified:true, status:1,
      explorer:NETWORKS.conflux.explorer + '/address/' + address,
      verifiedAt:new Date().toISOString()};
    if (command === 'deploy') {
      fs.mkdirSync('deployments', {recursive:true});
      fs.mkdirSync('public', {recursive:true});
      fs.writeFileSync(metadataPath, JSON.stringify(deployment, null, 2));
      fs.writeFileSync('public/deployment.conflux.json', JSON.stringify(deployment, null, 2));
    }
    console.log(JSON.stringify(deployment, null, 2));
  }
} catch (error) {
  let message = error.shortMessage || error.message;
  if (process.env.DEPLOYER_PRIVATE_KEY) message = message.replaceAll(process.env.DEPLOYER_PRIVATE_KEY, '[redacted]');
  console.error('Conflux testnet operation failed:', message);
  process.exitCode = 1;
} finally {
  provider.destroy();
}
