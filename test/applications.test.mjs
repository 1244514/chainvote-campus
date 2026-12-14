import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet,ContractFactory,BrowserProvider} from 'ethers';
import {readFileSync} from 'node:fs';
import ganache from 'ganache';
import {createApp} from '../server/app.mjs';
import {route,registrationLink,validateApproval,qrImage} from '../src/applications.js';

test('QR links refer only to the requested site and ballot',()=>{
  const url=registrationLink('https://vote.example',3);
  assert.equal(url,'https://vote.example/?apply=1&election=3');
  assert.equal(registrationLink('https://vote.example',0),'https://vote.example/?apply=1');
  assert.match(qrImage(url),/^data:image\/gif;base64,/);
  const person={address:'a',version:'1',status:'approved',election:1};
  assert.throws(()=>validateApproval(person,{open:true,applications:[]}),/刷新/);
  assert.throws(()=>validateApproval(person,{open:true,applications:[{...person,version:'2'}]}),/刷新/);
  assert.throws(()=>validateApproval(person,{open:false,applications:[person]}),/刷新/);
});

test('wallet applications are private, can be reviewed only by their owner and never grant votes without a transaction',async()=>{
  const engine=ganache.provider({chain:{chainId:71},wallet:{totalAccounts:4},logging:{quiet:true}});
  const provider=new BrowserProvider(engine,undefined,{cacheTimeout:-1});
  let app;
  try{
    const [admin,creator]=await provider.listAccounts();
    const wallets=Object.values(engine.getInitialAccounts()).map(a=>new Wallet(a.secretKey));
    const voter=wallets[2].address.toLowerCase();
    const artifact=JSON.parse(readFileSync('public/contract.json'));
    const contract=await new ContractFactory(artifact.abi,artifact.bytecode,admin).deploy();
    await contract.waitForDeployment();
    const mine=async tx=>(await tx).wait();
    await mine(contract.setOrganizer(creator.address,true));
    const n=Math.floor(Date.now()/1000);
    for(const who of [creator,admin])await mine(contract.connect(who).createElection('校庆','时间',['周五','周六'],n+600,n+900));
    const origin='https://vote.example';
    app=createApp({dbPath:':memory:',origin,applicationContract:contract});
    await new Promise(r=>app.listen(0,'127.0.0.1',r));
    const tokens=[];
    async function request(url,i,body,status=200){
      const r=await fetch('http://127.0.0.1:'+app.address().port+url,{method:body?'POST':'GET',
        headers:{Origin:origin,...(tokens[i]?{Authorization:'Bearer '+tokens[i]}:{})},body:body?JSON.stringify(body):undefined});
      const json=await r.json();assert.equal(r.status,status,url+' '+(json.error||''));return json;
    }
    for(const wallet of wallets){
      const c=await request('/api/auth/challenge',-1,{address:wallet.address});
      tokens.push((await request('/api/auth/verify',-1,{nonce:c.nonce,signature:await wallet.signMessage(c.message)})).token);
    }
    const own=route(1,false),review=route(1,true),pool=route(0,false),adminReview=route(0,true);
    const apply={action:'apply',name:'同学甲',className:'三班',consent:true};
    await request(own,-1,apply,401);
    await request(own,2,{...apply,address:admin.address},400);
    await request(own,2,{...apply,consent:false},400);
    await request(own,2,apply);
    await request(own,2,apply,409);
    assert.equal((await request(own,3)).application,null);
    await request(review,0,null,403);
    await request(review,3,null,403);
    const [record]=(await request(review,1)).applications;
    assert.equal(record.address,voter);
    const reject={action:'reject',address:voter,version:record.version,note:'请核对班级'};
    await request(review,3,reject,403);
    await request(review,1,reject);
    assert.equal((await request(own,2)).application.note,reject.note);
    const rejected=(await request(own,2)).application;
    await request(own,2,{...apply,version:rejected.version,className:'二班'});
    await request(review,1,reject,409);
    const approve={action:'approve',address:voter,version:(await request(own,2)).application.version};
    await request(review,1,approve);
    assert.equal((await request(own,2)).application.status,'approved');
    assert.equal(await contract.eligible(1,voter),false);
    await request(pool,2,apply);
    await request(adminReview,1,null,403);
    const campus=(await request(adminReview,0)).applications[0];
    await request(adminReview,0,{...approve,version:campus.version});
    assert.equal((await request(route(2,true),0)).applications[0].election,0);
    assert.equal((await request(review,1)).applications.length,1);
    await request(pool,2,{action:'withdraw',version:(await request(pool,2)).application.version});
    assert.equal((await request(adminReview,0)).applications.length,0);
    await mine(contract.connect(creator).setEligibility(1,[voter],true));
    assert.equal((await request(own,2)).eligible,true);
    await mine(contract.connect(creator).publishElection(1));
    await request(own,3,apply,409);
    assert.equal((await request(own,2)).open,false);
    await provider.send('evm_increaseTime',[620]);await provider.send('evm_mine',[]);
    await mine(contract.connect(await provider.getSigner(2)).vote(1,0));
    assert.equal((await contract.getElection(1)).totalVotes,1n);
  }finally{
    if(app){app.closeAllConnections();await new Promise(r=>app.close(r));}
    provider.destroy();await engine.disconnect();
  }
});

test('报名加载在登录和权限刷新交错时自动补读，失败不会重试循环',async()=>{
  const {Applications}=await import('../src/applications.js');
  const context={account:'0x11',id:1,review:false,token:'session',pending:true};
  let calls=0;
  const controller=new Applications({context:()=>({...context}),render:()=>controller.loadWhenReady(),
    api:async()=>{calls++;return {election:1,application:null,applications:[]};}});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  controller.loadWhenReady();await tick();assert.equal(calls,0);
  context.pending=false;
  controller.loadWhenReady();controller.loadWhenReady();await tick();assert.equal(calls,1);
  context.review=true;controller.loadWhenReady();await tick();assert.equal(calls,2);
  controller.api=async()=>{calls++;throw Error('offline');};
  controller.reset();controller.loadWhenReady();await tick();assert.equal(calls,3);
  controller.loadWhenReady();await tick();assert.equal(calls,3);
});
