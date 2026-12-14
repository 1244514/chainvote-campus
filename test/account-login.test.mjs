import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app.mjs';
import {authenticate,temporaryVault,signInWallet} from '../src/account-login.js';
import {normalizeUsername} from '../src/account-format.js';
import {requestProfile} from '../src/profile-api.js';
import {randomBytes} from 'node:crypto';
import {verifyMessage} from 'ethers';

test('username canonicalization and automatic sign-in challenge restrictions',async()=>{
  assert.equal(normalizeUsername(' 同学Ａ '),'同学a');
  assert.throws(()=>normalizeUsername('a b'));
  let signed=false;
  const signer={getAddress:async()=>'addr',signMessage:()=>{signed=true;}};
  await assert.rejects(signInWallet(signer,async()=>({nonce:'0'.repeat(48),message:'ChainVote wallet profile sign-in\nOrigin: https://test.invalid\nAddress: addr\nNonce: x\nExpires: 2026-01-01T00:00:00.000Z\nother action'}),'https://test.invalid'),/登录验证/);
  assert.equal(signed,false);
});
test('register, authenticate on a different device, recover original signer, authorize signup and migrate legacy account',async()=>{
  const origin='https://test.invalid';
  const server=createApp({origin,dbPath:':memory:'});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const requests=[];
  const api=(path,options,token)=>{
    requests.push(options.body||'');
    return requestProfile([base],path,{...options,headers:{Origin:origin}},token);
  };
  const password=randomBytes(24).toString('hex'),name='测试User';
  const run=(mode,change={})=>authenticate({mode,name,password,api,origin,...change});
  try{
    const first=await run('register'),address=first.vault.active.address;
    const rawKey=first.vault.signer.privateKey.slice(2);
    assert.equal((await api('/api/profile',{},first.token)).address,address.toLowerCase());
    first.vault.lock();await api('/api/session',{method:'DELETE'},first.token);
    await assert.rejects(api('/api/profile',{},first.token),{status:401});
    await assert.rejects(run('login',{password:password+'A'}),{status:403});
    await assert.rejects(run('login',{name:'未知同学'}),{status:403});
    await assert.rejects(run('register',{name:'测试USER'}),{status:409});
    const login=await run('login',{name:'测试user'});
    assert.equal(login.vault.active.address,address);
    assert.equal(verifyMessage('proof',await login.vault.signer.signMessage('proof')),address);
    const form=await api('/api/roster?resource=applications&electionId=0&view=mine',{},login.token);
    assert.equal(form.application,null);
    const old=temporaryVault();await old.create('本机旧钱包',password);
    const backup=old.exportBackup();old.lock();
    await assert.rejects(run('bind',{name:'新用户',backup,password:password+'A'}),/密码不正确/);
    const migrated=await run('bind',{name:'新用户',backup});
    assert.equal(migrated.vault.active.address,backup.address);
    const again=await run('login',{name:'新用户'});
    assert.equal(again.vault.active.address,backup.address);
    const registration=JSON.parse(requests.find(v=>v.includes('register-account')));
    const write={method:'PUT',body:JSON.stringify({...registration,username:'another'})};
    await assert.rejects(api('/api/profile',write,again.token),{status:403});
    await assert.rejects(api('/api/profile',write,''),{status:401});
    assert(!requests.some(body=>body.includes(password)||body.includes(rawKey)));
    assert(!JSON.stringify(login.vault.exportBackup()).includes(rawKey));
    const wrong={method:'POST',body:JSON.stringify({action:'unlock-account',username:'limited',credential:'0x'+'00'.repeat(32)})};
    for(let i=0;i<6;i++)await assert.rejects(api('/api/auth/challenge',wrong,''),{status:403});
    await assert.rejects(api('/api/auth/challenge',wrong,''),{status:429});
    for(const a of [login,migrated,again])a.vault.lock();
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
