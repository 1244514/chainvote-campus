import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ganache from 'ganache';
import {JsonRpcProvider,ContractFactory,Contract,Wallet} from 'ethers';
import {WalletVault} from '../src/wallet-vault.js';
import {prepareTransaction} from '../src/transaction.js';
import {auditElection,matchesRuntime} from '../src/chain.js';
import {fundLocalAccount} from '../server/local-faucet.mjs';
class Storage{data=new Map();getItem(k){return this.data.get(k)??null;}setItem(k,v){this.data.set(k,v);}}

test('无扩展完整流程：创建加密账户、领取测试币、签名部署、发布、投票、恢复账户与复核',async()=>{
  const server=ganache.server({chain:{chainId:31337,hardfork:'shanghai'},wallet:{deterministic:true},logging:{quiet:true}});
  await server.listen(0,'127.0.0.1');
  const rpc=`http://127.0.0.1:${server.address().port}`;
  const provider=new JsonRpcProvider(rpc,undefined,{cacheTimeout:-1,batchMaxCount:1});provider.pollingInterval=50;
  const adminVault=new WalletVault(new Storage()),voterVault=new WalletVault(new Storage()),restoredVault=new WalletVault(new Storage());
  const password='Disposable-local-flow-2026!';
  const artifact=JSON.parse(fs.readFileSync('artifacts/CampusVoting.json'));
  const send=async(signer,request)=>{const p=await prepareTransaction(signer,request,31337);return (await signer.sendTransaction({...p.request,nonce:await provider.getTransactionCount(signer.address,'pending')})).wait();};
  try{
    await adminVault.create('组织方',password);await voterVault.create('投票者',password);
    await fundLocalAccount(adminVault.active.address,rpc);await fundLocalAccount(voterVault.active.address,rpc);
    await assert.rejects(()=>fundLocalAccount(adminVault.active.address,rpc),/足够/);
    const admin=adminVault.signer.connect(provider),voter=voterVault.signer.connect(provider);
    const deployRequest=await new ContractFactory(artifact.abi,artifact.bytecode,admin).getDeployTransaction();
    const deployment=await send(admin,deployRequest);assert.equal(deployment.status,1);
    assert(matchesRuntime(await provider.getCode(deployment.contractAddress),artifact));
    const c=new Contract(deployment.contractAddress,artifact.abi,admin);
    const timestamp=Number((await provider.getBlock('latest')).timestamp);
    await send(admin,await c.createElection.populateTransaction('网页账户上链测试','所有交易均由独立私钥本机签名，无浏览器扩展。',['赞成','反对'],timestamp+600,timestamp+3600));
    await send(admin,await c.setEligibility.populateTransaction(1,[voter.address],true));
    await send(admin,await c.publishElection.populateTransaction(1));
    await provider.send('evm_increaseTime',[601]);await provider.send('evm_mine',[]);
    const receipt=await send(voter,await c.connect(voter).vote.populateTransaction(1,0));
    assert.equal(receipt.from.toLowerCase(),voter.address.toLowerCase());assert.equal(receipt.status,1);
    const report=await auditElection(c,provider,1);assert.equal(report.ok,true);assert.equal(report.chainTotal,1);assert.deepEqual(report.counts,[1,0]);
    restoredVault.importBackup(JSON.stringify(voterVault.exportBackup()));await restoredVault.unlock(password);
    assert.equal(restoredVault.signer.address,voter.address);
    assert.equal((await c.getVote(1,restoredVault.active.address))[0],true);
    await assert.rejects(()=>prepareTransaction(voter,awaitableDeploy(deployRequest),11155111),/仅允许/);
    await assert.rejects(()=>prepareTransaction(voter,{to:admin.address,value:1n},31337),/不发送转账/);
  }finally{adminVault.lock();voterVault.lock();restoredVault.lock();provider.destroy();await server.close();}
});
function awaitableDeploy(request){return request;}
test('本地测试币水龙头拒绝公共 RPC 与非本地链',async()=>{
  await assert.rejects(()=>fundLocalAccount(Wallet.createRandom().address,'https://example.com'),/Local faucet only/);
  const server=ganache.server({chain:{chainId:1},logging:{quiet:true}});await server.listen(0,'127.0.0.1');
  try{await assert.rejects(()=>fundLocalAccount(Wallet.createRandom().address,`http://127.0.0.1:${server.address().port}`),/31337/);}finally{await server.close();}
});
