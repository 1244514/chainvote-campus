import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EventEmitter} from 'node:events';
import ganache from 'ganache';
import {BrowserProvider,ContractFactory,JsonRpcProvider,Wallet,verifyMessage} from 'ethers';
import {connectBrowserWallet,watchWallet,walletSigner} from '../src/browser-wallet.js';
import {broadcastTracked,TransactionJournal} from '../src/tx-journal.js';
import {prepareTransaction} from '../src/transaction.js';
import {waitForReceipt} from '../src/receipt.js';
import {auditElection} from '../src/chain.js';

const account = Wallet.createRandom();
function journal(){
  let saved=null;
  return new TransactionJournal({getItem:()=>saved,setItem:(_,s)=>{saved=s;}});
}
function extension(overrides={}){
  const methods={
    eth_requestAccounts:()=>[account.address],
    eth_accounts:()=>[account.address],
    eth_chainId:()=>'0x47',
    ...overrides
  };
  const wallet=new EventEmitter();
  wallet.request=async({method,params})=>methods[method](params);
  return wallet;
}

test('only add the fixed test network on 4902, then reconfirm chain and account',async()=>{
  let chain='0x1',added;
  const wallet=extension({
    eth_chainId:()=>chain,
    wallet_switchEthereumChain:([config])=>{
      if(!added)throw Object.assign(Error('unknown'),{code:4902});
      chain=config.chainId;
    },
    wallet_addEthereumChain:([config])=>{added=config;}
  });
  const session=await connectBrowserWallet(wallet);
  assert.equal(session.address,account.address);
  assert.equal(chain,'0x47');
  assert.deepEqual(added.rpcUrls,['https://evmtestnet.confluxrpc.com']);
  let events=0;
  const stop=watchWallet(session,()=>events++);
  for(const event of ['accountsChanged','chainChanged','disconnect'])wallet.emit(event);
  stop();
  wallet.emit('accountsChanged');
  assert.equal(events,3);
});

test('missing extension, user rejection and a wrong network never silently connect',async()=>{
  await assert.rejects(connectBrowserWallet(null),/未检测到/);
  await assert.rejects(connectBrowserWallet(extension({eth_requestAccounts:()=>{throw Object.assign(Error('cancel'),{code:4001});}})),{code:4001});
  await assert.rejects(connectBrowserWallet(extension({eth_chainId:()=>'0x1',wallet_switchEthereumChain:()=>{}})),/变化/);
  await assert.rejects(connectBrowserWallet(extension({eth_accounts:()=>[]})),/授权/);
});

test('stale sessions, wrong amounts, cancellation and malformed hashes do not leave pending transactions',async()=>{
  let address=account.address,current=true,calls=0;
  const wallet=extension({
    eth_accounts:()=>[address],
    personal_sign:([hex,from])=>{assert.equal(from,account.address);return account.signMessage(Buffer.from(hex.slice(2),'hex'));},
    eth_sendTransaction:()=>{if(++calls===1)throw Object.assign(Error('cancel'),{code:4001});return 'bad';}
  });
  const provider=new JsonRpcProvider();
  const signer=walletSigner(await connectBrowserWallet(wallet),provider,()=>current);
  const records=journal();
  const send=(opts={})=>broadcastTracked(signer,{chainId:71,...opts},{chainId:71},records);
  assert.equal(verifyMessage('投票',await signer.signMessage('投票')),address);
  current=false;
  await assert.rejects(send(),/断开/);
  current=true;
  await assert.rejects(send({value:1n}),/金额/);
  await assert.rejects(send({chainId:1}),/网络/);
  address=Wallet.createRandom().address;
  await assert.rejects(send(),/变化/);
  address=account.address;
  assert.equal(calls,0);
  await assert.rejects(send(),{code:4001});
  await assert.rejects(send(),/哈希/);
  assert.deepEqual(records.list(),[]);
  provider.destroy();
});

test('extension-style eth_sendTransaction, receipt tracking and vote audit on isolated chain 71',async()=>{
  const engine=ganache.provider({chain:{chainId:71},wallet:{totalAccounts:1},logging:{quiet:true}});
  const provider=new BrowserProvider(engine,undefined,{cacheTimeout:-1});
  try{
    const wallet=extension(Object.fromEntries(['eth_chainId','eth_accounts','eth_requestAccounts','eth_sendTransaction'].map(method=>[method,params=>{
      if(method==='eth_sendTransaction'){
        assert.equal(params[0].chainId,'0x47');
        assert.equal(params[0].nonce,undefined);
        assert.ok(params[0].gas);
      }
      return engine.request({method:method==='eth_requestAccounts'?'eth_accounts':method,params:params??[]});
    }])));
    const session=await connectBrowserWallet(wallet);
    const signer=walletSigner(session,provider,()=>true);
    const records=journal();
    const {abi,bytecode}=JSON.parse(readFileSync('public/contract.json','utf8'));
    const contract=await new ContractFactory(abi,bytecode,await provider.getSigner()).deploy();
    await contract.waitForDeployment();
    const target=await contract.getAddress();
    const send=async request=>{
      const prepared=await prepareTransaction(signer,await request,71);
      const submit=()=>broadcastTracked(signer,prepared.request,{chainId:71,contract:target},records);
      const tx=await submit();
      await assert.rejects(submit(),/待确认/);
      const receipt=await waitForReceipt(provider,tx.hash);
      assert.equal(receipt.status,1);
      assert.equal(receipt.from.toLowerCase(),session.address.toLowerCase());
      records.save({chainId:71,hash:tx.hash,status:'success'});
    };
    const voting=contract.connect(signer);
    const now=(await provider.getBlock('latest')).timestamp;
    await send(voting.createElection.populateTransaction('校园','公开投票',['甲','乙'],now+60,now+600));
    await send(voting.setEligibility.populateTransaction(1,[session.address],true));
    await send(voting.publishElection.populateTransaction(1));
    await provider.send('evm_increaseTime',[90]);
    await provider.send('evm_mine',[]);
    await send(voting.vote.populateTransaction(1,1));
    const report=await auditElection(contract,provider,1);
    assert.equal(report.ok,true);
    assert.deepEqual(report.counts,[0,1]);
    assert.equal(records.list().length,4);
  }finally{provider.destroy();await engine.disconnect();}
});
