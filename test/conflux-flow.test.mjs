// In-process EVM integration, not evidence of a public Conflux deployment.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ganache from 'ganache';
import {BrowserProvider,Contract,ContractFactory,Wallet} from 'ethers';
import {prepareTransaction} from '../src/transaction.js';
import {waitForReceipt} from '../src/receipt.js';
import {auditElection,matchesRuntime,readEligibility} from '../src/chain.js';
import {recoverDeployment} from '../src/recovery-service.js';
import {partition} from '../src/ui-state.js';
import {TransactionJournal,broadcastTracked} from '../src/tx-journal.js';

test('chain-71 signing path deploys and completes voting on an in-process EVM',async()=>{
  // Keep the temporary database inside the writable workspace, not Windows' sandbox temp.
  fs.mkdirSync('test-results',{recursive:true});
  const dbPath=fs.mkdtempSync(path.resolve('test-results','conflux-evm-'));
  const engine=ganache.provider({chain:{chainId:71},database:{dbPath},wallet:{totalAccounts:1},logging:{quiet:true}});
  const provider=new BrowserProvider(engine,undefined,{cacheTimeout:-1});
  try{
    const signer=new Wallet(Object.values(engine.getInitialAccounts())[0].secretKey,provider);
    const account=await signer.getAddress();
    const records=new Map(),journal=new TransactionJournal({getItem:key=>records.get(key)||null,setItem:(key,value)=>records.set(key,value)});
    const artifact=JSON.parse(fs.readFileSync('artifacts/CampusVoting.json','utf8'));
    async function send(request){
      const prepared=await prepareTransaction(signer,request,71);
      const tx=await broadcastTracked(signer,prepared.request,{chainId:71,label:'EVM integration',kind:request.to?'contract':'deploy',contract:request.to||''},journal);
      const receipt=await waitForReceipt(provider,tx.hash,{pollMs:1});
      assert.equal(receipt.status,1);
      assert.equal(new TransactionJournal(journal.storage).list().find(r=>r.hash===tx.hash).status,'pending');
      journal.save({hash:tx.hash,chainId:71,status:'success',block:receipt.blockNumber});
      return receipt;
    }
    const receipt=await send(await new ContractFactory(artifact.abi,artifact.bytecode,signer).getDeployTransaction());
    assert(matchesRuntime(await provider.getCode(receipt.contractAddress),artifact));
    assert.equal((await recoverDeployment(provider,receipt.hash,artifact,71)).contractAddress,receipt.contractAddress);
    await assert.rejects(()=>recoverDeployment(provider,receipt.hash,artifact,20200),/不一致/);
    const contract=new Contract(receipt.contractAddress,artifact.abi,signer);
    assert.equal(await contract.admin(),account);
    const timestamp=Number((await provider.getBlock('latest')).timestamp);
    await send(await contract.createElection.populateTransaction('Public testnet rehearsal','EVM integration only',['A','B'],timestamp+600,timestamp+3600));
    await send(await contract.setEligibility.populateTransaction(1,[account],true));
    const extra=Array.from({length:151},(_,i)=>'0x'+(i+100).toString(16).padStart(40,'0'));
    for(const batch of partition(extra))await send(await contract.setEligibility.populateTransaction(1,batch,true));
    assert.equal((await readEligibility(contract,provider,1)).addresses.length,152);
    for(const batch of partition(extra))await send(await contract.setEligibility.populateTransaction(1,batch,false));
    assert.deepEqual((await readEligibility(contract,provider,1)).addresses,[account]);
    await send(await contract.publishElection.populateTransaction(1));
    await provider.send('evm_increaseTime',[605]);
    await provider.send('evm_mine',[]);
    await send(await contract.vote.populateTransaction(1,1));
    await assert.rejects(()=>contract.vote.staticCall(1,0),/AlreadyVoted/);
    const audit=await auditElection(contract,provider,1);
    assert.equal(audit.ok,true);
    assert.equal(audit.chainTotal,1);
    assert.equal(audit.eventTotal,1);
    assert.deepEqual(audit.counts,[0,1]);
  }finally{
    provider.destroy();
    await engine.disconnect();
  }
});
