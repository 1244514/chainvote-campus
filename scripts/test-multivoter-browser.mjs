import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import ganache from 'ganache';
import { BrowserProvider, Contract, ContractFactory, Wallet, encryptKeystoreJson } from 'ethers';
import { build } from 'vite';

import { createApp } from '../server/app.mjs';
import { createRosterAuthority } from '../server/roster.mjs';
import { auditElection, matchesRuntime, readElection, readEligibility } from '../src/chain.js';
import { waitForReceipt } from '../src/receipt.js';
import { VAULT_KEY } from '../src/wallet-vault.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const host = '127.0.0.1';
// The maintenance UI uses the supported chain ID 71. All traffic is pinned to loopback.
const chainId = 71;
const electionId = 1;
const names = ['方案甲', '方案乙', '方案丙'];
const choices = [0, 1, 0, 1, 0];
const counts = [3, 2, 0];
const title = '多人投票验收 · 本地模拟链';
const password = randomBytes(20).toString('hex');
const output = path.resolve(process.argv[2] || path.join(root, 'test-results', 'multi-voter-' + Date.now()));
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.mkdir(output);
const workParent = path.dirname(output);
const temporary = await fs.mkdtemp(path.join(workParent, 'chainvote-multi-voter-'));
const report = { startedAt: new Date().toISOString(), environment: 'Chromium serves the actual maintenance build through local request interception; the backend handler uses temporary SQLite, and an in-process Ganache instance executes signed transactions', chainId, electionId, title, options: names, browser: null, checks: [], transactions: [] };
const json = (value) => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? String(item) : item, 2) + '\n';
const save = (name, value) => fs.writeFile(path.join(output, name), json(value), 'utf8');
const pass = (name, detail) => {
  report.checks.push({name, status: 'passed', detail});
  console.log('PASS ' + name);
};
const sameAddress = (a, b) => assert.equal(a.toLowerCase(), b.toLowerCase());
const pages = new Map();

const chain = ganache.provider({
  chain: { chainId, hardfork: 'shanghai' },
  wallet: { totalAccounts: 9, defaultBalance: 100 },
  database: { dbPath:path.join(temporary,'chain') },
  logging: { quiet: true },
});
let provider, browser, api;

try {
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  const artifact = JSON.parse(await fs.readFile(path.join(root, 'artifacts/CampusVoting.json'), 'utf8'));
  report.appVersion = manifest.version;
  const origin = 'http://' + host + ':14171';
  const rpc = origin + '/rpc';
  provider = new BrowserProvider(chain, chainId, {cacheTimeout: -1});
  provider.pollingInterval = 35;
  assert.equal(Number((await provider.getNetwork()).chainId), chainId);
  const wallets = Object.values(chain.getInitialAccounts()).map(a => new Wallet(a.secretKey, provider));
  const [admin, organizer, ...people] = wallets;
  const eligible = people.slice(0, 6);
  const voter = eligible.slice(0, choices.length);
  const abstainer = eligible.at(-1);
  const outsider = people.at(-1);
  const participantNames = people.map((_, i) => '测试参与者 ' + String(i + 1).padStart(2, '0'));
  report.accounts = {
    administrator: admin.address, organizer: organizer.address,
    participants: people.map((w, i) => ({name: participantNames[i], address: w.address, eligible: i < 6, expectedOption: choices[i] ?? null})),
  };
  const deploy = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy();
  const deployment = await waitForReceipt(provider, deploy.deploymentTransaction().hash, {pollMs: 40});
  assert.equal(deployment.status, 1);
  report.contract = await deploy.getAddress();
  assert(matchesRuntime(await provider.getCode(report.contract), artifact));
  const contract = new Contract(report.contract, artifact.abi, provider);

  async function record(kind, hash, expectedStatus = 1) {
    const receipt = await waitForReceipt(provider, hash, {pollMs: 40, timeoutMs: 12000});
    assert.equal(receipt.status, expectedStatus, kind);
    report.transactions.push({kind, ...receipt.raw});
    return receipt;
  }
  async function captureEvent(name, from, action, match = () => true) {
    const tip = Number(await provider.send('eth_blockNumber', []));
    await action();
    const events = (await contract.queryFilter(contract.filters[name](), tip + 1, 'latest')).filter(match);
    assert.equal(events.length, 1, name);
    sameAddress((await record(name, events[0].transactionHash)).from, from);
    return events[0];
  }
  async function rejection(name, reason, invoke) {
    await assert.rejects(invoke, error => {
      assert.equal(error.revert?.args?.[0] ?? error.reason, reason, name);
      return true;
    });
    pass(name, {revert:reason, method:'eth_call'});
  }
  async function rejectedTransaction(name, who, option) {
    const request = await contract.connect(who).vote.populateTransaction(electionId, option);
    const sent = await who.sendTransaction({...request, gasLimit: 120000n});
    const result = await record(name, sent.hash, 0);
    assert.equal(result.logs.length, 0);
    sameAddress(result.from, who.address);
    pass(name, {status:result.status, hash:result.hash, blockNumber:result.blockNumber, events:0});
  }

  await record('部署合约', deployment.hash);
  sameAddress(await contract.admin(), admin.address);
  const grant = await contract.connect(admin).setOrganizer(organizer.address,true);
  await record('授权组织方', grant.hash);
  assert.equal(await contract.organizers(organizer.address), true);
  assert.notEqual(admin.address, organizer.address);
  pass('部署并验证合约，由管理员授权独立组织方', {contract:report.contract, grant:grant.hash});

  const web = path.join(temporary,'web');
  await build({root, mode:'maintenance', logLevel:'error', build:{outDir:web,emptyOutDir:true}});
  api = createApp({
    dbPath:path.join(temporary, 'test.sqlite'), origin, dataScope:'demo',
    rosterAuthority:createRosterAuthority({contract,chainId}),
  });
  async function handleApi(request, url) {
    const body = request.postDataBuffer();
    const req = Object.assign(Readable.from(body ? [body] : []), {
      url:url.pathname+url.search,method:request.method(),headers:await request.allHeaders(),
      socket:{remoteAddress:host},
    });
    const headers={};
    return new Promise((resolve,reject)=>{
      let status=200;
      const res={
        setHeader(name,value){headers[name]=value;},
        writeHead(code,values={}){status=code;Object.assign(headers,values);},
        end(data=''){resolve({status,headers,body:data});},
      };
      Promise.resolve(api.listeners('request')[0](req,res)).catch(reject);
    });
  }
  async function handleRpc(request, url) {
    const item=async call=>{
      const response={jsonrpc:'2.0',id:call.id};
      try { response.result=await chain.request({method:call.method,params:call.params || []}); }
      catch(error) { response.error={code:Number(error.code)||-32000,message:error.message,data:error.data}; }
      return response;
    };
    const payload=request.postDataJSON();
    const answer=Array.isArray(payload) ? await Promise.all(payload.map(item)):await item(payload);
    return {status:200,contentType:'application/json',body:json(answer)};
  }
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
  async function serveRoute(route) {
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin) return route.abort('blockedbyclient');
    if(url.pathname==='/rpc') return route.fulfill(await handleRpc(request,url));
    if(url.pathname.startsWith('/api/')) return route.fulfill(await handleApi(request,url));
    const target=path.resolve(web,decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname).slice(1));
    const relative=path.relative(web,target);
    if(relative.startsWith('..') || path.isAbsolute(relative)) return route.fulfill({status:404});
    try { return route.fulfill({status:200,contentType:mime[path.extname(target)]||'application/octet-stream',body:await fs.readFile(target)}); }
    catch(error) { if(error.code!=='ENOENT')throw error; return route.fulfill({status:404}); }
  }
  browser = await chromium.launch({
    headless: true, timeout: 10000,
    ...(process.env.MULTI_BROWSER_PATH ? {executablePath:process.env.MULTI_BROWSER_PATH} : {}),
  });
  report.browser = 'Chromium ' + browser.version();

  async function client(name, wallet, election = false) {
    const context = await browser.newContext({timezoneId:'Asia/Seoul', viewport:{width:1512,height:1000}});
    await context.route('**/*',serveRoute);
    const account = wallet ? {
      address:wallet.address, label:name, backedUp:true, createdAt:new Date().toISOString(),
      keystore:await encryptKeystoreJson({address:wallet.address,privateKey:wallet.privateKey},password,{scrypt:{N:16384,r:8,p:1}}),
    } : null;
    await context.addInitScript(({config, vaultKey, account}) => {
      if (!localStorage.getItem('chainvote-config')) localStorage.setItem('chainvote-config', JSON.stringify(config));
      if (account && !localStorage.getItem(vaultKey)) {
        localStorage.setItem(vaultKey, JSON.stringify({version:1,active:account.address,accounts:[account]}));
      }
    }, {config:{network:'conflux',rpc,address:report.contract,apiBase:''},vaultKey:VAULT_KEY,account});
    const page = await context.newPage();
    page.setDefaultTimeout(18000);
    pages.set(name,page);
    await page.goto(origin + (election ? '/?election=1' : '/'));
    await page.getByRole('button',{name:/已连接/}).first().waitFor();
    if (!election) await page.locator('.bottom-strip').filter({hasText:/数据区块/}).waitFor();
    return page;
  }
  async function unlock(page) {
    await page.bringToFront();
    await page.locator('#connect-wallet').click();
    await page.locator('#profile-status').filter({hasText:'资料服务已连接，可以签名登录。'}).waitFor();
    await page.locator('#unlock-password').fill(password);
    await page.locator('#unlock-form button').click();
    try { await page.locator('#lock-account:enabled').waitFor(); }
    catch (error) {
      console.error('Unlock controls:', await page.locator('#connect-wallet, #wallet-progress, .toast, .connection-banner, .breadcrumb').allTextContents());
      throw error;
    }
  }
  async function showElection(page) {
    await page.locator('nav [data-page=home]').click();
    await page.locator('[data-election="1"]').first().click();
    await page.locator('#vote-form').waitFor();
  }
  async function sign(page, expectedTitle, approve = true) {
    const dialog = page.locator('dialog.sign-dialog').filter({has:page.getByRole('heading',{name:expectedTitle,exact:true})});
    await dialog.waitFor();
    await dialog.locator(approve ? 'button[value=confirm]' : 'button[value=cancel]').click();
    await dialog.waitFor({state:'detached'});
  }
  async function confirmed(page, titlePart) {
    await page.locator('.transaction-panel').filter({hasText:titlePart})
      .getByText('交易已确认',{exact:true}).waitFor();
  }
  async function download(page, selector, name) {
    const pending = page.waitForEvent('download');
    await page.locator(selector).click();
    const download = await pending;
    await download.saveAs(path.join(output, name));
    return JSON.parse(await fs.readFile(path.join(output, name), 'utf8'));
  }

  const manager = await client('组织方', organizer);
  await unlock(manager);
  await manager.locator('nav [data-page=organizer]').click();
  await manager.locator('#title').fill(title);
  await manager.locator('#description').fill('使用独立临时账户验证资格、单选、计票与公开复核。所有交易位于本地模拟链。');
  await manager.locator('#options').fill(names.join('\n'));
  await captureEvent('ElectionCreated', organizer.address, async () => {
    await manager.locator('#create-form button.btn').click();
    await sign(manager,'创建投票草稿');
    await manager.locator('#vote-form').waitFor();
  });
  const created = await readElection(contract,electionId);
  assert.equal(created.title,title);
  assert.deepEqual(created.options,names);
  assert.equal(created.phase,0);
  pass('组织方在网页签名创建活动草稿', {startsAt:created.startsAt,endsAt:created.endsAt});
  await rejection('空名单不得发布','NoVoters',()=>contract.connect(organizer).publishElection.staticCall(electionId));

  await manager.locator('nav [data-page=roster]').click();
  await manager.locator('#roster-login').click();
  await sign(manager,'签名登录资料服务');
  for(const [i,wallet] of people.entries()) {
    await manager.locator('#roster-name').fill(participantNames[i]);
    await manager.locator('#roster-person-group').fill(i < 6 ? '正式测试组' : '撤销对照组');
    await manager.locator('#roster-address').fill(wallet.address);
    await manager.locator('#roster-person-form button.btn').first().click();
    await manager.getByRole('cell',{name:participantNames[i],exact:true}).waitFor();
  }
  assert.equal(await manager.locator('.roster-name').count(), 7);
  pass('组织方通过签名登录，网页名册录入 7 个独立测试地址', {rosterCount:7});
  await showElection(manager);
  await manager.locator('#roster-select-visible').click();
  await manager.getByText(/已勾选 7 人/).waitFor();
  async function configureRoster(selector, shouldAllow, peopleAffected) {
    const tip = Number(await provider.send('eth_blockNumber',[]));
    await manager.locator(selector).click();
    await sign(manager,shouldAllow?'核对勾选人员并登记资格':'移除勾选人员的资格');
    await sign(manager,shouldAllow?'添加资格 · 批次 1/1':'移除资格 · 批次 1/1');
    await confirmed(manager, shouldAllow ? '添加资格' : '移除资格');
    const logs = await contract.queryFilter(contract.filters.EligibilityChanged(electionId),tip+1,'latest');
    assert.equal(logs.length,peopleAffected.length);
    assert(logs.every(log=>log.args.allowed===shouldAllow && log.transactionHash===logs[0].transactionHash));
    assert.deepEqual(new Set(logs.map(log=>log.args.voter.toLowerCase())),new Set(peopleAffected.map(w=>w.address.toLowerCase())));
    sameAddress((await record(shouldAllow?'批量登记资格':'撤销对照账户资格',logs[0].transactionHash)).from,organizer.address);
    await manager.locator('#roster-select-visible:not([disabled])').waitFor();
  }
  await configureRoster('#roster-register',true,people);
  assert.equal((await readElection(contract,electionId)).eligibleCount,7);
  pass('通过网页从名册批量登记 7 个地址', {eligibleCount:7});
  await manager.locator('#roster-clear-selection').click();
  const outsiderRow = manager.locator('.roster-table tbody tr').filter({hasText:participantNames.at(-1)});
  await outsiderRow.locator('input[data-roster-choice]').check();
  await configureRoster('#roster-revoke',false,[outsider]);
  assert.equal((await readElection(contract,electionId)).eligibleCount,6);
  const registration = await readEligibility(contract,provider,electionId);
  assert.deepEqual(new Set(registration.addresses.map(s=>s.toLowerCase())),new Set(eligible.map(w=>w.address.toLowerCase())));
  pass('实际撤销 1 个地址，链上剩余 6 个资格', registration);
  await manager.getByText(/合资格地址 6 个 · 区块/).waitFor();
  await manager.locator('.roster-table').screenshot({path:path.join(output,'01-roster.png')});

  // A second client changes the list while the first is reviewing publication.
  const replaceMember = async (remove, add) => {
    for (const [person, allowed] of [[remove,false],[add,true]]) {
      const tx = await contract.connect(organizer).setEligibility(electionId,[person.address],allowed);
      await record('另一客户端修改资格',tx.hash);
    }
  };
  const list = manager.locator('pre.prewrap');
  await list.filter({hasText:abstainer.address}).waitFor();
  await manager.locator('#publish').click();
  await manager.locator('dialog.sign-dialog').waitFor();
  await replaceMember(abstainer,outsider);
  await sign(manager,'发布活动并锁定规则');
  await manager.locator('.transaction-panel').filter({hasText:'资格名单已变化'}).waitFor();
  assert.equal((await readElection(contract,electionId)).published,false);
  await list.filter({hasText:outsider.address}).waitFor();
  assert(!(await list.innerText()).includes(abstainer.address));
  pass('签名确认期间等人数换人，网页中止发布并显示新名单');
  await replaceMember(outsider,abstainer);
  await manager.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await list.filter({hasText:abstainer.address}).waitFor();
  assert(!(await list.innerText()).includes(outsider.address));
  pass('后台刷新同步等人数替换后的资格名单');

  await rejection('草稿阶段拒绝投票','NotPublished',()=>contract.connect(voter[0]).vote.staticCall(electionId,0));
  await captureEvent('ElectionPublished',organizer.address,async()=>{
    await manager.locator('#publish').click();
    await sign(manager,'发布活动并锁定规则');
    await confirmed(manager,'发布活动并锁定规则');
  });
  assert.equal((await readElection(contract,electionId)).phase,1);
  pass('组织方在网页签名发布，活动进入待开始', {phase:'Scheduled'});
  await rejection('发布后无法修改资格','RulesFrozen',()=>contract.connect(organizer).setEligibility.staticCall(electionId,[outsider.address],true));
  await rejection('合资格地址在开始前也不能投票','VotingClosed',()=>contract.connect(voter[0]).vote.staticCall(electionId,0));
  const empty=await auditElection(contract,provider,electionId);
  assert(empty.ok);
  assert.equal(empty.chainTotal,0);
  assert.deepEqual(empty.counts,[0,0,0]);
  await save('audit-before-vote.json',empty);
  pass('投票前独立复算为零', {snapshotBlock:empty.snapshotBlock,counts:empty.counts});

  async function setTime(seconds) {
    await provider.send('evm_setTime',[seconds*1000]);
    await provider.send('evm_mine',[]);
    assert.equal((await provider.getBlock('latest')).timestamp,seconds);
  }
  await setTime(created.startsAt);
  assert.equal((await readElection(contract,electionId)).phase,2);
  await contract.connect(voter[0]).vote.staticCall(electionId, choices[0]);
  pass('到达开始时刻，合资格地址可提交', {startsAt:created.startsAt,phase:'Active'});
  await rejection('被撤销的对照地址不可投票','NotEligible',()=>contract.connect(outsider).vote.staticCall(electionId,0));
  await rejection('投票选项编号越界被拒绝','InvalidOption',()=>contract.connect(voter[0]).vote.staticCall(electionId,names.length));

  const outsiderPage = await client('撤销对照账户',outsider);
  await unlock(outsiderPage);
  await showElection(outsiderPage);
  await outsiderPage.locator('#vote-option-0:disabled').waitFor();
  await outsiderPage.locator('#vote-form').getByText('未获本场资格，请联系本场组织方。',{exact:true}).waitFor();
  pass('未获资格浏览器的选票控件禁用', {address:outsider.address});
  await rejectedTransaction('实际提交无资格选票交易被回滚',outsider,0);

  const opened = [];
  for(const [i,wallet] of voter.entries()){
    const p = await client(participantNames[i],wallet);
    await unlock(p);
    await showElection(p);
    await p.locator('#vote-option-'+choices[i]+':enabled').waitFor();
    opened.push(p);
  }
  async function prepareVote(p, option) {
    await p.locator('#vote-option-'+option).check();
    await p.locator('#vote-confirm').check();
    await p.locator('#vote-form button[type=submit], #vote-form button.btn').click();
  }

  const totalBeforeCancel=(await readElection(contract,electionId)).totalVotes;
  await prepareVote(opened[0],choices[0]);
  await sign(opened[0],'提交选票：'+names[choices[0]],false);
  assert.equal((await readElection(contract,electionId)).totalVotes,totalBeforeCancel);
  assert.equal(await contract.hasVoted(electionId,voter[0].address),false);
  pass('取消签名后未增加选票', {address:voter[0].address,total:totalBeforeCancel});

  const tip = Number(await provider.send('eth_blockNumber',[]));
  // The stages use distinct browser contexts and independent signing accounts.
  await Promise.all(opened.map(async(p,i)=>{
    const option=choices[i];
    await prepareVote(p,option);
    await sign(p,'提交选票：'+names[option]);
    await confirmed(p,'提交选票：'+names[option]);
  }));
  const voteEvents = await contract.queryFilter(contract.filters.VoteCast(electionId),tip+1,'latest');
  assert.equal(voteEvents.length,5);
  for(const [i,wallet] of voter.entries()){
    const event=voteEvents.find(e=>e.args.voter.toLowerCase()===wallet.address.toLowerCase());
    assert(event);
    assert.equal(Number(event.args.optionId),choices[i]);
    const receipt=await record(participantNames[i]+'签名投票',event.transactionHash);
    sameAddress(receipt.from,wallet.address);
    sameAddress(receipt.to,report.contract);
    assert.equal((await contract.getVote(electionId,wallet.address))[0],true);
    assert.equal(Number((await contract.getVote(electionId,wallet.address))[1]),choices[i]);
    pass(participantNames[i]+'在独立浏览器会话完成签名投票', {option:names[choices[i]],hash:receipt.hash,blockNumber:receipt.blockNumber});
  }

  await opened[0].locator('#vote-form button:disabled').filter({hasText:'本场已投票'}).waitFor();
  await rejection('同一地址重复投票被拒绝','AlreadyVoted',()=>contract.connect(voter[0]).vote.staticCall(electionId,1));
  await rejectedTransaction('实际提交重复选票交易被回滚',voter[0],1);
  assert.deepEqual((await readElection(contract,electionId)).counts,counts);

  for(const [i,p] of opened.entries()){
    await p.locator('nav [data-page=receipts]').click();
    await p.locator('[data-receipt]').waitFor();
    assert.equal(await p.locator('[data-receipt]').count(),1);
    const data=await download(p,'[data-receipt]', 'receipt-'+String(i+1).padStart(2,'0')+'.json');
    const event=voteEvents.find(e=>e.args.voter.toLowerCase()===voter[i].address.toLowerCase());
    sameAddress(data.voter,voter[i].address);
    sameAddress(data.contract,report.contract);
    assert.equal(data.transactionHash,event.transactionHash);
    assert.equal(data.electionId,electionId);
    assert.equal(data.chainId,chainId);
    assert.equal(data.optionId,choices[i]);
  }
  pass('五个浏览器分别导出个人回执，并逐个对上自己的链上事件',{receipts:5});
  await opened[0].locator('article.receipt-card').screenshot({path:path.join(output,'02-personal-receipt.png')});

  await setTime(created.endsAt);
  assert.equal((await readElection(contract,electionId)).phase,3);
  assert.equal(await contract.hasVoted(electionId,abstainer.address),false);
  await rejection('截止时刻未投过的合资格地址仍被拒绝','VotingClosed',()=>contract.connect(abstainer).vote.staticCall(electionId,2));
  await rejectedTransaction('实际提交截止选票交易被回滚',abstainer,2);

  const observer = await client('未登录观察者',null,true);
  await observer.locator('#vote-form').waitFor();
  await observer.getByText('有效票 5 / 合资格地址 6',{exact:true}).waitFor();
  assert.equal(await observer.evaluate(key=>localStorage.getItem(key),VAULT_KEY),null);
  await observer.locator('[data-audit="1"]').click();
  await observer.getByText('核验通过 · 链上统计与事件记录一致',{exact:true}).waitFor();
  const browserAudit=await download(observer,'#download-audit','audit-browser.json');
  const rpcAudit=await auditElection(contract,provider,electionId);
  assert.equal(browserAudit.chainId,chainId);
  sameAddress(browserAudit.contract,report.contract);
  for(const item of [browserAudit,rpcAudit]){
    assert.equal(item.ok,true);
    assert.deepEqual(item.errors,[]);
    assert.deepEqual(item.options,names);
    assert.deepEqual(item.counts,counts);
    assert.equal(item.chainTotal,5);
    assert.equal(item.eventTotal,5);
    assert.equal(item.uniqueVoters,5);
    assert.equal(item.electionId,electionId);
    assert.deepEqual(new Set(item.logs.map(l=>l.transactionHash)),new Set(voteEvents.map(e=>e.transactionHash)));
  }
  assert.equal(browserAudit.snapshotHash,rpcAudit.snapshotHash);
  assert.equal(browserAudit.snapshotBlock,rpcAudit.snapshotBlock);
  await save('audit-rpc.json',rpcAudit);
  await observer.screenshot({path:path.join(output,'03-public-audit.png'),fullPage:true});
  pass('未登录浏览器与独立 RPC 在同一快照复算为 3、2、0', {snapshotBlock:rpcAudit.snapshotBlock,snapshotHash:rpcAudit.snapshotHash,counts});
  // Create enough drafts to cross the 24-item page boundary.
  for(let id=2;id<=25;id++){
    const tx=await contract.connect(organizer).createElection('分页测试 '+id,'测试',['甲','乙'],created.endsAt+3600,created.endsAt+7200);
    await record('创建分页测试草稿',tx.hash);
  }
  await observer.locator('nav [data-page=home]').click();
  await observer.locator('#refresh').click();
  await observer.locator('#load-all').waitFor();
  assert.equal(await observer.locator('[data-election]').count(),24);
  // Issue both actions in one browser task, before the first RPC can complete.
  await observer.evaluate(()=>{
    document.dispatchEvent(new Event('visibilitychange'));
    document.querySelector('#load-all').click();
  });
  await observer.locator('[data-election="1"]').waitFor();
  const ids=await observer.locator('[data-election]').evaluateAll(elements=>elements.map(el=>Number(el.dataset.election)));
  assert.deepEqual(ids,Array.from({length:25},(_,i)=>25-i));
  pass('后台刷新并发加载全部，跨页活动无遗漏、无重复');
  await observer.locator('[data-election="2"]').click();
  await observer.locator('[data-audit="2"]').click();
  await observer.locator('#download-audit').waitFor();
  assert.equal(await observer.locator('#audit-id').inputValue(),'2');
  assert.equal((await download(observer,'#download-audit','audit-second.json')).electionId,2);
  pass('连续核验不同活动，输入框和下载报告编号一致');

  await observer.route(rpc,route=>route.fulfill({json:{jsonrpc:'2.0',id:route.request().postDataJSON().id,result:'0x1'}}));
  await observer.reload();
  await observer.locator('#retry-connection').waitFor();
  await observer.locator('nav [data-page=help]').click();
  await observer.locator('nav [data-page=home]').click();
  await observer.unroute(rpc);
  await observer.locator('#retry-connection').click();
  await observer.locator('[data-election="25"]').waitFor();
  pass('连接失败后切换页面，返回广场可以重新连接');
  report.final = { eligible:6,voted:5,abstained:1,counts,snapshotBlock:rpcAudit.snapshotBlock,snapshotHash:rpcAudit.snapshotHash };
  report.status = 'passed';
} catch (error) {
  report.status='failed';
  report.failure={message:error.message,stack:error.stack};
  for(const [name,page] of pages) {
    const index = [...pages.keys()].indexOf(name);
    await page.screenshot({path:path.join(output,'diagnostic-'+index+'.png'),timeout:3000}).catch(()=>{});
  }
  console.error(error);
  process.exitCode=1;
} finally {
  report.finishedAt = new Date().toISOString();
  await save('results.json', report);
  if(browser) await browser.close();
  if(api) api.emit('close');
  provider?.destroy();
  await chain.disconnect();
  const tempParent = await fs.realpath(workParent);
  const tempPath = await fs.realpath(temporary);
  if (path.dirname(tempPath) === tempParent && path.basename(tempPath).startsWith('chainvote-multi-voter-')) {
    await fs.rm(tempPath,{recursive:true,force:true}).catch(error=>console.error('Temporary directory cleanup:',error.message));
  }
}
console.log('Result folder: ' + output);
