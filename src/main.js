import {authenticate,signInWallet} from './account-login.js';
import {accountEntry,signedInAccount} from './account-ui.js';
import {Applications} from './applications.js';
import { dashboardView } from './dashboard.js';
import { requestProfile } from './profile-api.js';
import './style.css';
import pkg from '../package.json';
import {ManagedRpcProvider} from './rpc-provider.js';
import {FormDrafts,partition} from './ui-state.js';
import {TransactionJournal,broadcastTracked} from './tx-journal.js';
import {recoverDeployment} from './recovery-service.js';
import {waitForReceipt} from './receipt.js';
import {DEFAULT_NETWORK,validateRpc,checkNetwork} from './networks.js';
import {connectBrowserWallet, walletSigner, watchWallet} from './browser-wallet.js';
import {policy,demo} from './site-policy.js';
import {profileMarkup} from './profile-ui.js';
import {accessView,ballotAccess,readRoles,assertAdmin,assertRequestAccess} from './access.js';
import {navigationItems,canVisit,adminMarkup,systemMarkup,officialMaintenanceMarkup,participationMarkup,roleSummaryMarkup} from './role-ui.js';
import {Contract,ContractFactory,JsonRpcProvider,formatEther,isAddress,getAddress,keccak256,toUtf8Bytes} from 'ethers';
import {WalletVault,VAULT_KEY} from './wallet-vault.js';
import {assertElectionStart,prepareTransaction} from './transaction.js';
import {confirmAction} from './confirm-dialog.js';
import {walletMarkup,connectedWalletMarkup,browserConnectMarkup} from './wallet-ui.js';
import {RosterController} from './roster.js';
import {NETWORKS,connectRead,readElection,readElectionPage,auditElection,queryLogs,readEligibility,errorText,matchesRuntime} from './chain.js';

const icons={box:'<path d="m4 7 8-4 8 4v10l-8 4-8-4Z"/><path d="m4 7 8 4 8-4M12 11v10"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',ballot:'<path d="m9 4 3-2 7 7-7 7-7-7 2-2M4 12H2v9h20v-9h-5M8 17h8"/><path d="m10 8 2 2 3-3"/>',wallet:'<path d="M20 8V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h16v12H5a3 3 0 0 1-3-3V6"/><path d="M21 12h-6v5h6M17 14.5h.1"/>',users:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 14c2 0 3 2 3 4v3"/>',shield:'<path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6Z"/><path d="m8 12 3 3 5-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',plus:'<path d="M12 5v14M5 12h14"/>',search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="3" fill="currentColor" stroke="none"/>',external:'<path d="M14 3h7v7m0-7L10 14M10 3H3v18h18v-7"/>',check:'<path d="m5 12 4 4L19 6"/>',book:'<path d="M12 5c-4-3-8-2-10-1v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-3-1-6-2-10 1Zm0 0v15"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5 7a8 8 0 0 1 13-2l2 3M4 16l2 3a8 8 0 0 0 13-2"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',link:'<path d="m10 13 4-4M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0) scale(.9)"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[n]||icons.box}</svg>`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=(a,n=6)=>a?`${a.slice(0,n)}…${a.slice(-4)}`:'—';
const date=s=>new Date(s*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const phaseNames=['草稿','待开始','投票进行中','已结束'];const phaseClasses=['draft','scheduled','active','ended'];
const app=document.querySelector('#app');let toastTimer;
const params=new URLSearchParams(location.search);
let stored;try{stored=JSON.parse(localStorage.getItem('chainvote-config'));}catch{}
const state={page:'home',config:policy.resolve(stored,params).config,artifact:null,provider:null,contract:null,wallet:'',signer:null,role:false,admin:false,elections:[],count:0,loaded:0,selected:null,voter:null,filter:'all',search:'',loading:false,pending:false,tx:null,audit:null,receipts:[],backend:null,apiBase:null,token:'',error:'',snapshot:null,walletProvider:null,walletBusy:false,walletProgress:0,balance:null};
const drafts=new FormDrafts(),journal=new TransactionJournal(localStorage);
let lastMarkup='',renderContext='',refreshJob=null,connectionEpoch=0,walletEpoch=0,selectionEpoch=0,refreshEpoch=0,voterEpoch=0,participationEpoch=0,profileOpEpoch=0,profileProbeEpoch=0,backgroundBusy=false;
let eligibilityRead=null;
Object.assign(state,{eligibility:null,eligibilityBusy:false,batching:false,scanning:false,profileAvailable:false,profileDemo:false,profileBusy:false,profileChecking:false,profileName:'',rolesReady:false,participation:{},participationBusy:false,participationError:'',roleLookup:null,roleHistory:null,roleHistoryBusy:false,policyWarning:policy.resolve(stored,params).warning});
const currentAccess=()=>accessView({wallet:state.wallet,ready:state.rolesReady,admin:state.admin,organizer:state.role,elections:state.elections});
const formContext=()=>[state.config.network,state.config.address,state.wallet||vaultInfo().active?.address||'',state.page,state.selected?.id||''].join(':');
let session=null, unwatch=null, connecting=false;
const activeAddress=()=>state.wallet||vaultInfo().active?.address;
const localVault=new WalletVault(localStorage,{onLock:()=>{syncWallet();render();}});
let vault=localVault;
const auth={mode:params.get('account')==='register'?'register':'login',name:'',error:'',progress:''};
function namedAccount(){return vault!==localVault&&vault.unlocked;}
function authMode(mode){
  if(state.walletBusy||state.pending||state.profileBusy)return;
  Object.assign(auth,{mode,name:'',error:'',progress:''});
  render();
}
const roster=new RosterController({
  context:()=>({owner:state.wallet,chainId:net().chainId,contract:state.config.address,token:state.token,page:state.page,
    available:state.profileAvailable,canManage:currentAccess().canManage,pending:state.pending||state.walletBusy||state.batching,
    electionId:state.selected?.organizer?.toLowerCase()===state.wallet.toLowerCase()?state.selected.id:state.elections.find(e=>e.organizer.toLowerCase()===state.wallet.toLowerCase())?.id,
    canSelect:Boolean(state.selected&&ballotAccess(state.selected,state.wallet,state.voter,state.rolesReady).canManage)}),
  api:(...args)=>api(...args),render:()=>render(),toast,login:()=>profileLogin(),submit:(addresses,allowed,id)=>submitEligibility(addresses,allowed,id)
});
const signupEnabled=!demo&&!policy.maintenance;
let signupReturn=null;
const applications=new Applications({
  context:()=>{
    if(!signupEnabled)return null;
    const event=state.page==='detail'?state.selected:null;
    if(!event&&state.page!=='signup')return null;
    if(event&&(event.published||event.startsAt*1000<=Date.now()))return null;
    const review=event?event.organizer.toLowerCase()===state.wallet.toLowerCase():currentAccess().admin;
    return {id:event?.id||0,account:state.wallet,token:state.token,review,
      pending:state.pending||state.walletBusy||state.batching||state.profileBusy||!!event&&!!state.wallet&&!state.rolesReady,
      eligible:event&&state.voter?.eligible,members:event&&state.eligibility?.addresses};
  },
  api,render,toast,login:profileLogin,
  wallet:()=>{signupReturn=state.page==='signup'?0:state.selected.id;navigate('wallet');},
  grant:async(address,id,validate)=>{
    if(state.page!=='detail'||state.selected?.id!==id||!ballotAccess(state.selected,state.wallet,state.voter,state.rolesReady).canManage)
      throw Error('请重新核对活动和组织方账户');
    const result=await transact('登记已审核的投票资格',s=>state.contract.connect(s).setEligibility.populateTransaction(id,[address],true),
      'EligibilityChanged',{validate:async()=>{
        if(await state.contract.eligible(id,address)){
          void refresh(false,{quiet:true,force:true});
          throw Error('这个地址已有资格，请读取链上资格名单');
        }
        await validate();
      }});
    if(result&&state.page==='detail'&&state.selected?.id===id){
      state.eligibility=null;
      void loadEligibilityList();
    }
  }
});
function resumeSignup(){
  if(signupReturn===null||!state.wallet||state.page!=='wallet')return;
  const id=signupReturn;
  signupReturn=null;
  if(id)void openElection(id);else navigate('signup');
}
function vaultInfo(){try{return {accounts:vault.list(),active:vault.active,error:''};}catch(e){return {accounts:[],active:null,error:e.message};}}
function cancelReads() {
  refreshEpoch++;
  refreshJob = null;
  state.loading = false;
  cancelReceiptRead();
  cancelEligibilityRead();
}
function syncWallet(){
  applications.reset();
  cancelReads();
  roster.reset();
  if (state.token) void revokeProfileSession(state.token, baseOf());
  profileOpEpoch++;
  walletEpoch++;
  selectionEpoch++;
  invalidateRoles();
  Object.assign(state, {
    wallet: session?.address || (vault.unlocked ? vault.active.address : ''), signer: null, balance: null,
    token: '', profileBusy: false, profileName: '', backend: null,
    eligibility: null, receipts: [], tx: null, participationBusy: false,
    participationError: '', roleLookup: null, roleHistory: null, roleHistoryBusy: false
  });
}
function invalidateRoles(){state.rolesReady=false;state.admin=false;state.role=false;state.voter=null;state.participation={};}
window.addEventListener('beforeunload',()=>vault.lock());
window.addEventListener('storage',e=>{if(!session&&vault===localVault&&e.key===VAULT_KEY){vault.lock();syncWallet();render();}});
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>vault.touch(),{passive:true});

const net=()=>NETWORKS[state.config.network]||NETWORKS[DEFAULT_NETWORK];
// The first entry is the same-origin path when configured that way; the rest
// are fallbacks. Only reads may use a second endpoint after a failed request.
const apiEntries=()=>{const all=[state.config.apiBase||'',...(state.config.apiFallbacks||[])];return all.filter((value,index)=>all.indexOf(value)===index);};
const baseOf=()=>state.apiBase??(state.config.apiBase||'');
const txLink=hash=>net().explorer?`<a class="mono" href="${net().explorer}/tx/${esc(hash)}" target="_blank" rel="noopener noreferrer">${esc(short(hash,12))} ${icon('external')}</a>`:`<span class="mono">${esc(short(hash,12))}</span>`;
function toast(text,error=false){document.querySelector('.toast')?.remove();const t=document.createElement('div');t.className='toast'+(error?' error':'');t.setAttribute('role','status');t.textContent=text;document.body.append(t);clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.remove(),9000);}
const androidApp=navigator.userAgent.includes('ChainVoteAndroid/');
const nativeApp=androidApp||navigator.userAgent.includes('ChainVoteWindows/');
if(androidApp){
  window.chainVoteBack=()=>{
    const dialog=document.querySelector('dialog[open]');
    if(dialog){dialog.close('cancel');return true;}
    if(state.pending||state.walletBusy||state.batching)return true;
    if(state.page==='home')return false;
    navigate('home');return true;
  };
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[download]');
    if(a&&a.href.startsWith('data:image/gif;base64,')){
      event.preventDefault();
      window.prompt('ChainVote.Export.v1',JSON.stringify({name:a.download,data:a.href.split(',')[1]}));
    }
  });
}
function download(name,value){
  const data=JSON.stringify(value,(_,v)=>typeof v==='bigint'?v.toString():v,2);
  if(androidApp){
    if(window.prompt('ChainVote.Export.v1',JSON.stringify({name,data}))!=='ok')throw Error('未保存文件，请重新导出');
    return;
  }
  const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function navigate(page){
  if(page==='wallet'&&state.page!=='wallet'&&applications.context()&&!state.wallet)signupReturn=applications.context().id;
  if(page!=='wallet'&&(!state.wallet||auth.mode==='bind'))Object.assign(auth,{mode:'login',name:'',error:''});
  if(page!=='wallet')signupReturn=null;
  applications.reset();
  if(!canVisit(page,currentAccess(),policy.maintenance)){toast('当前身份不能使用此功能，请先解锁并核对权限',true);page=state.wallet?'home':'wallet';}
  if (page !== state.page) document.querySelector('.toast')?.remove();
  if(page!=='detail')cancelEligibilityRead();
  if(page!=='receipts')cancelReceiptRead();
  state.page=page;
  if(state.contract)state.error='';
  render();window.scrollTo({top:0,behavior:'smooth'});
  if(page==='receipts')loadReceipts();if(page==='wallet')refreshBalance();if(page==='participation')loadParticipation();
  if(page==='roster'&&state.token)void roster.load();
  if(page==='detail'&&state.token&&state.selected&&ballotAccess(state.selected,state.wallet,state.voter,state.rolesReady).canManage){void roster.load();void loadEligibilityList();}
}
function txPanel(){return state.tx?`<div class="transaction-panel" role="status"><strong>${state.tx.status==='success'?'交易已确认':state.tx.status==='failed'?'交易失败':state.tx.hash?'交易已提交，等待区块确认':state.tx.status==='preparing'?'正在估算交易与手续费':'等待签名确认'}</strong><br>${esc(state.tx.label)} ${state.tx.hash?txLink(state.tx.hash):''}${state.tx.block?` · 区块 #${state.tx.block}`:''}${state.tx.error?`<p>${esc(state.tx.error)}</p>`:''}</div>`:'';}
function demoBar(){
  return `<section class="demo-bar" aria-label="本机演示">
    <div><strong>本机演示</strong><span>切换身份体验投票流程，重启后重置</span></div>
    <div class="demo-members">${demo.members.map((m,i)=>`<button data-member="${i}" aria-pressed="${state.wallet===m.address}"
      ${state.pending||state.batching||state.walletBusy?'disabled':''}>${esc(m.label)}</button>`).join('')}</div></section>`;
}
function selectMember(index){
  const {address}=demo.members[index];
  session={address,chainId:demo.chainId,wallet:{request:({method,params})=>{
    if(method==='eth_accounts')return [address];
    if(method==='eth_chainId')return demo.chainId;
    return state.walletProvider.send(method,params);
  }}};
  syncWallet();
}
function shell(content){const names={signup:'自助报名',home:'投票广场',receipts:'我的选票',organizer:'组织方工作台',roster:'人员名册',audit:'链上核验',settings:'系统信息',maintenance:'系统维护',admin:'管理员中心',participation:'我的参与',wallet:'我的账户',help:'使用指南',detail:'投票详情'};return `<div class="layout"><aside class="sidebar"><a class="brand" href="#" data-page="home"><span class="brand-mark">${icon('ballot')}</span><span>ChainVote<small>校园投票 DApp</small></span></a><nav class="nav" aria-label="主导航">${navigationItems(currentAccess(),policy.maintenance,Boolean(demo),signupEnabled).map(([p,i,n])=>`<button data-page="${p}" class="${state.page===p?'active':''}">${icon(i)}${n}</button>`).join('')}${signupEnabled&&!nativeApp?`<a class="download-app" href="/download/" target="_blank" rel="noopener">${icon('download')}下载客户端</a>`:''}</nav><div class="side-bottom"><div class="version"><span>CHAINVOTE</span><span>v${esc(pkg.version)}</span></div></div></aside><div class="workspace"><header class="topbar"><div class="breadcrumb">工作空间 <span>/</span> <strong>${names[state.page]}</strong></div><div class="top-actions"><span class="identity" aria-label="当前身份">${esc(currentAccess().label)}</span><button class="network" data-page="settings"><span class="dot ${state.contract?'live':''}"></span>${esc(net().name)} ${state.contract?'已连接':state.error?'连接失败':state.config.address?'连接中':'未配置合约'}</button><button class="btn" id="connect-wallet">${icon('wallet')}${namedAccount()?esc(vault.active.label):state.wallet?esc(short(state.wallet))+(session?' · 已连接':' · 已解锁'):signupEnabled?'登录 / 注册':'连接钱包'}</button></div></header><main class="main">${demo?demoBar():''}${policy.maintenance?'<p class="environment-note">开发维护环境 · 此处的部署和配置不改变正式网站</p>':''}${state.policyWarning?`<div class="connection-banner" role="alert">${esc(state.policyWarning)}</div>`:''}${state.error?`<div class="connection-banner">${esc(state.error)}<button data-page="settings">检查配置</button></div>`:''}${journalPanel()}${content}</main><footer><span>© 2026 ChainVote · 校园电子投票</span><span>公开投票 · 每场每地址一票</span></footer></div></div>`;}
const heading=(title,sub,action='')=>`<div class="page-head"><div><h1>${title}</h1><p class="subtitle">${sub}</p></div>${action}</div>`;
const empty=(title,text,action='')=>`<div class="empty"><div class="empty-icon">${icon('ballot')}</div><h3>${title}</h3><p>${text}</p>${action}</div>`;
function signupPage(){
  const open=state.elections.filter(e=>!e.published&&e.startsAt*1000>Date.now());
  return heading('自助报名','使用参加投票的钱包申请，之后可用同一地址查询进度。')+
    applications.markup()+(open.length?`<h2>可直接报名的活动</h2><div class="cards">${open.map(card).join('')}</div>`:'');
}
function dashboard() {
  return dashboardView(state, {heading, empty, card, icon, esc, canCreate: currentAccess().canCreate,
    signup:signupEnabled?(currentAccess().admin?'预报名审核':'自助报名'):''});
}
function card(e){const pct=e.eligibleCount?Math.round(e.totalVotes/e.eligibleCount*100):0;return `<article class="election-card"><div class="card-top"><span class="category">活动 #${String(e.id).padStart(3,'0')}</span><span class="badge ${phaseClasses[e.phase]}">${e.phase===2?'<span class="dot live"></span>':''}${phaseNames[e.phase]}</span></div><h3>${esc(e.title)}</h3><p class="card-desc">${esc(e.description)}</p><div class="card-meta"><span>${icon('users')}${e.eligibleCount} 个合资格地址</span><span>${icon('clock')}${date(e.endsAt)} 截止</span></div><div class="progress"><div style="width:${pct}%"></div></div><div class="card-footer"><span><strong>${e.totalVotes}</strong> 票已记录 · 参与率 ${pct}%</span><button class="btn small secondary" data-election="${e.id}">${e.phase===2?'参与投票':signupEnabled&&!e.published&&e.startsAt*1000>Date.now()?'报名与审核':'查看详情'}${icon('arrow')}</button></div></article>`;}
function detail(){const e=state.selected;if(!e)return heading('投票详情','正在加载活动…');const voted=state.voter?.voted,allowed=state.voter?.eligible;const rights=ballotAccess(e,state.wallet,state.voter,state.rolesReady),canVote=rights.canVote;return `${heading(esc(e.title),'选项与说明均来自链上记录。',`<button class="btn secondary" data-page="home">返回广场</button>`)}${txPanel()}${applications.markup()}<div class="details-grid"><section class="panel"><div class="row spread"><span class="badge ${phaseClasses[e.phase]}">${phaseNames[e.phase]}</span><span class="chain-tag">活动 #${e.id}</span></div><p class="muted prewrap">${esc(e.description)}</p><h3>投票选项</h3><form id="vote-form">${e.options.map((n,i)=>`<label class="option"><input type="radio" id="vote-option-${i}" name="option" value="${i}" ${!canVote?'disabled':''} required/><span class="option-name">${esc(n)}</span><span class="option-count">${e.counts[i]} 票</span></label>`).join('')}<p class="notice" role="status">${esc(rights.label)}${state.wallet&&state.voter&&!allowed?'，请联系本场组织方。':''}</p>${canVote?'<label class="checkline"><input id="vote-confirm" type="checkbox" required/>我确认本次选择。钱包地址和投票选项将公开上链，投票后不能撤回或修改。</label>':''}<button class="btn" ${!canVote||state.pending||state.walletBusy?'disabled':''}>${icon('wallet')}${state.pending?'等待交易确认…':voted?'本场已投票':'签名并提交选票'}</button></form></section><aside><section class="panel"><h2>链上计票</h2>${e.options.map((n,i)=>`<div class="result-row"><div class="result-label"><span>${esc(n)}</span><strong>${e.counts[i]} 票</strong></div><div class="progress"><div style="width:${e.totalVotes?e.counts[i]/e.totalVotes*100:0}%"></div></div></div>`).join('')}<p class="muted">有效票 ${e.totalVotes} / 合资格地址 ${e.eligibleCount}</p><button class="btn secondary" data-audit="${e.id}" ${state.pending||state.walletBusy?'disabled':''}>${icon('shield')}独立复核本场结果</button></section><section class="panel"><h2>活动信息</h2><dl class="definition"><dt>开始时间</dt><dd>${date(e.startsAt)}</dd><dt>结束时间</dt><dd>${date(e.endsAt)}</dd><dt>组织方</dt><dd class="mono">${esc(e.organizer)}</dd><dt>说明哈希</dt><dd class="mono">${esc(e.descriptionHash)}</dd></dl><button id="share-election" class="btn small ghost" style="margin-top:17px">${icon('link')}复制活动链接</button></section></aside></div>${rights.canManage&&!demo?roster.markup({picker:true,chainAddresses:state.eligibility?.addresses??null,chainBusy:state.eligibilityBusy}):''}${rights.canManage?`<section class="panel"><h2>发布前配置</h2><p class="muted">发布后资格名单、选项、起止时间永久锁定。请先核对真实参与者身份，每人登记一个地址。</p><form id="eligibility-form"><div class="field"><label for="voters">投票者钱包地址</label>
${demo?'<button type="button" id="fill-demo-voters" class="btn small secondary">填入投票者甲、乙的地址</button>':''}
<textarea id="voters" placeholder="每行一个地址，超过 150 个时分批确认" required></textarea></div><div class="field"><label for="eligibility-action">名单操作</label><select id="eligibility-action"><option value="add">添加资格</option><option value="remove">移除资格</option></select></div><div class="row"><button class="btn secondary" ${state.pending||state.walletBusy||state.batching?'disabled':''}>确认名单变更</button><button type="button" id="publish" class="btn" ${state.pending||state.walletBusy||state.batching?'disabled':''}>锁定规则并发布</button></div></form><div class="row"><button id="load-eligibility" class="btn secondary" ${state.eligibilityBusy||state.batching||state.pending||state.walletBusy?'disabled':''}>${state.eligibilityBusy?'正在读取名单…':'读取链上资格名单'}</button></div>${state.eligibility?`<p class="muted">合资格地址 ${state.eligibility.addresses.length} 个 · 区块 #${state.eligibility.snapshot}</p><pre class="mono prewrap">${esc(state.eligibility.addresses.join('\n')||'暂无合资格地址')}</pre>`:''}</section>`:''}`;}
function organizer(){
  const access=currentAccess(),own=state.elections.filter(e=>e.organizer.toLowerCase()===state.wallet.toLowerCase());
  return `${heading(access.organizer?'组织方工作台':'我的活动管理','组织方管理自己创建的活动。资格按活动审核，发布后规则和名单冻结。')}${txPanel()}
  ${!access.verified?empty('正在核对账户权限','请稍候或刷新身份。'):access.canCreate?createForm():empty('当前账户不能新建活动','如需发起活动，请将公开地址交给系统管理员授权。已有草稿仍由原创建者管理。')}
  <section><div class="section-head"><h2>我创建的活动</h2><button class="btn small ghost" id="refresh-access">刷新身份与资格</button></div><div class="cards">${own.map(card).join('')||'<p class="muted">已加载的活动中暂无你的活动。</p>'}</div>${state.loaded<state.count?`<button id="organizer-load-all" class="btn secondary" ${state.scanning?'disabled':''}>${state.scanning?'正在读取…':'查找全部历史活动'}（已加载 ${state.loaded}/${state.count}）</button>`:''}</section>`;
}
function adminPage(){return adminMarkup({access:currentAccess(),pending:state.pending||state.walletBusy,lookup:state.roleLookup,history:state.roleHistory,historyBusy:state.roleHistoryBusy},{heading,txPanel,txLink});}
function participation(){return participationMarkup({wallet:state.wallet,elections:state.elections.filter(e=>e.published),status:state.participation,loading:state.participationBusy,loaded:state.loaded,count:state.count},{heading,empty,card})+(state.participationError?`<p class="error-text" role="alert">${esc(state.participationError)}</p>`:'');}
function maintenance(){if(demo)return settings();if(policy.maintenance)return maintenanceSettings();return officialMaintenanceMarkup({access:currentAccess(),pending:state.pending||state.walletBusy,network:net()},{heading,txPanel});}
function settings(){return systemMarkup({config:state.config,network:net(),demo,connected:Boolean(state.contract),maintenance:policy.maintenance},{heading});}

function createForm(){const localTime=d=>{const v=new Date(d);return new Date(v.getTime()-v.getTimezoneOffset()*60000).toISOString().slice(0,16);};return `<section class="panel"><h2>创建一场新投票</h2><p class="muted">单选制，每个合资格地址一票。先创建草稿，再添加资格名单，最后发布。开始时间请预留足够的审核和确认时间。</p><form id="create-form"><div class="field"><label for="title">活动标题</label><input id="title" required maxlength="80" placeholder="例如：校园文化节主题评选"/></div><div class="field"><label for="description">投票说明</label><textarea id="description" required maxlength="800" placeholder="说明评选目的、规则与参与条件"></textarea><small>全文上链，最多 2400 个 UTF-8 字节。请勿填写学号、姓名等个人信息。</small></div><div class="field"><label for="options">投票选项</label><textarea id="options" required placeholder="每行一个选项，2–20 项"></textarea></div><div class="form-grid"><div class="field"><label for="starts">开始时间（你的本地时区）</label><input id="starts" type="datetime-local" value="${localTime(Date.now()+30*60000)}" required/></div><div class="field"><label for="ends">截止时间（你的本地时区）</label><input id="ends" type="datetime-local" value="${localTime(Date.now()+86400000)}" required/></div></div><button class="btn" ${state.pending||state.walletBusy?'disabled':''}>${icon('plus')}签名并创建草稿</button></form></section>`;}
function auditPage(){const a=state.audit;return `${heading('投票结果核验','从合约部署区块起读取投票事件，在同一区块快照下独立核对票数。')}<section class="panel"><h2>选择核验活动</h2><form id="audit-form"><div class="field"><label for="audit-id">活动编号</label><input id="audit-id" type="number" min="1" required placeholder="输入链上活动编号" value="${esc(state.auditId??state.selected?.id??'')}" ${state.pending?'disabled':''}/></div><button class="btn" ${!state.contract||state.pending||state.walletBusy?'disabled':''}>${icon('shield')}开始链上核验</button></form><p id="audit-progress" class="muted">核验过程只读取区块链，无需连接钱包或支付 Gas。结果仅代表所示快照区块。</p></section>${a?`<section class="panel"><div class="audit-status ${a.ok?'success-text':'error-text'}">${icon('shield')}<strong>${a.ok?'核验通过 · 链上统计与事件记录一致':'发现不一致，请检查'}</strong></div><div class="stats">${[['合约总票数',a.chainTotal],['事件复算票数',a.eventTotal],['独立投票地址',a.uniqueVoters],['核验区块',a.snapshotBlock]].map(([n,v])=>`<div class="stat"><div class="stat-top">${n}</div><div class="stat-value">${v}</div></div>`).join('')}</div><p class="muted mono">区块哈希：${esc(a.snapshotHash)}</p>${a.errors.map(e=>`<p class="error-text">${esc(e)}</p>`).join('')}<div class="table-wrap"><table><thead><tr><th>选项</th><th>合约事件复算</th></tr></thead><tbody>${a.options.map((n,i)=>`<tr><td>${esc(n)}</td><td>${a.counts[i]} 票</td></tr>`).join('')}</tbody></table></div><button id="download-audit" class="btn secondary" style="margin-top:18px">${icon('download')}下载核验报告</button></section><section class="panel"><h2>公开选票记录</h2><div class="table-wrap"><table><thead><tr><th>投票者地址</th><th>选项</th><th>区块</th><th>交易</th></tr></thead><tbody>${a.logs.slice(-100).reverse().map(l=>`<tr><td class="mono">${esc(short(l.voter,10))}</td><td>${esc(a.options[l.optionId])}</td><td>#${l.blockNumber}</td><td>${txLink(l.transactionHash)}</td></tr>`).join('')||'<tr><td colspan="4">此快照区块前没有投票记录</td></tr>'}</tbody></table></div><p class="muted">页面最多展示最近 100 条，下载报告包含本次核验的全部记录。</p></section>`:''}`;}
function maintenanceSettings(){return `${heading('网络与合约配置','部署一份属于你的合约，或连接已经部署的投票系统。')}${txPanel()}<div class="details-grid"><section><div class="panel"><h2>网络与合约配置</h2><form id="settings-form"><div class="field"><label for="network">区块链网络</label><select id="network">${Object.entries(NETWORKS).map(([k,v])=>`<option value="${k}" ${k===state.config.network?'selected':''}>${v.name} · ${v.chainId}</option>`).join('')}</select></div><div class="field"><label for="rpc">只读 RPC 地址</label><input id="rpc" type="url" required value="${esc(state.config.rpc)}"/><small>用于公开读取和核验。读取和签名交易均使用此网络，账户密钥仅在浏览器本机解锁。</small></div><div class="field"><label for="contract-address">CampusVoting 合约地址</label><input id="contract-address" placeholder="0x…，可在下方通过钱包部署后自动填入" value="${esc(state.config.address)}"/></div><button class="btn" ${state.pending||state.walletBusy?'disabled':''}>保存并读取合约</button></form><p class="notice">系统会校验运行字节码，只连接与当前源码一致的合约。</p></div><div class="panel"><h2>还没有合约？</h2><p class="muted">先保存网络配置并解锁网页账户，再提交部署交易。部署成功后当前网页账户成为平台管理员，合约地址自动保存。</p><label class="checkline"><input id="deploy-confirm" type="checkbox"/>我已确认连接 ${esc(net().name)}。Conflux 使用免费领取的测试 CFX；FISCO 使用管理员配置的配额。</label><button class="btn secondary" id="deploy-contract" ${state.pending||state.walletBusy?'disabled':''}>${icon('plus')}在网页部署合约</button><p class="status-bar">支持 Conflux eSpace 公共测试网（71）和 FISCO BCOS 联盟链（20200），不支持主网。</p></div><div class="panel"><h2>可选的钱包资料服务</h2><p class="muted">后端使用 SQLite 保存昵称，通过一次性钱包签名登录。投票资格与票数始终以链上记录为准。未部署资料服务时，全部链上投票功能仍可使用。</p><div class="field"><label for="api-base">后端服务地址</label><input id="api-base" placeholder="留空使用当前站点 /api，或填写 HTTPS 后端地址" value="${esc(state.config.apiBase||'')}"/></div><button class="btn secondary" id="save-api">保存服务地址</button><button class="btn ghost" id="profile-login" ${!state.profileAvailable?'disabled':''}>钱包签名登录</button><p class="muted" id="profile-status">${esc(state.backend||'资料服务尚未配置；链上功能可正常使用')}</p>${state.token?'<form id="profile-form"><div class="field"><label for="display-name">钱包昵称</label><input id="display-name" maxlength="40" required/></div><button class="btn secondary">保存昵称</button></form>':''}</div></section><aside><div class="panel"><h2>交易恢复</h2><p class="muted">刷新页面后可继续查询本机交易记录；部署超时可通过回执恢复页面重新连接合约。</p><a class="btn secondary" href="/recovery.html" target="_blank" rel="noopener">打开部署回执恢复</a></div><div class="panel"><h2>推荐的上链流程</h2><div class="help-steps"><div class="help-step"><h3>连接钱包</h3><p>在“我的账户”创建并解锁测试账户，无需浏览器扩展。</p></div><div class="help-step"><h3>选择测试网络</h3><p>Conflux 无需自建节点，请在“我的账户”打开官方入口领取测试 CFX。FISCO 仍需组织方配置节点与配额。</p></div><div class="help-step"><h3>部署并分享</h3><p>部署成功后复制系统链接。参与者需要使用相同网络和合约。</p></div></div></div><div class="panel"><h2>当前连接</h2><dl class="definition"><dt>网络</dt><dd>${esc(net().name)}</dd><dt>网络 ID</dt><dd>${net().chainId}</dd><dt>合约</dt><dd class="mono">${esc(state.config.address||'尚未部署')}</dd><dt>状态</dt><dd>${state.contract?'字节码已校验':'未连接'}</dd><dt>当前钱包</dt><dd class="mono">${esc(state.wallet||'未连接')}</dd></dl>${state.contract?'<button id="share-system" class="btn small ghost" style="margin-top:18px">复制系统链接</button>':''}</div></aside></div>`;}
function receipts(){const account=state.wallet||vaultInfo().active?.address||(isAddress(params.get('voter')||'')?getAddress(params.get('voter')):'');return `${heading('我的选票','直接查询当前钱包的链上投票事件。更换浏览器后也可重新读取。')}${!account?empty('连接钱包查看选票','使用参与投票的钱包，即可检索当前合约中的投票回执。','<button class="btn" id="receipt-connect">连接钱包</button>'):state.receiptBusy?'<div class="loading" id="receipt-progress" role="status">正在检索投票事件…</div>':state.receiptError?empty('回执读取失败',esc(state.receiptError),'<button class="btn secondary" data-page="receipts">重新读取</button>'):state.receipts.length?`<section class="panel">${state.receipts.map((r,i)=>`<article class="receipt-card"><div class="row spread"><h3>活动 #${r.electionId} · 选项 #${r.optionId+1}</h3><span class="badge active">已上链</span></div><dl class="definition"><dt>投票时间</dt><dd>${date(r.timestamp)}</dd><dt>区块高度</dt><dd>#${r.blockNumber}</dd><dt>交易哈希</dt><dd>${txLink(r.transactionHash)}</dd><dt>投票地址</dt><dd class="mono">${esc(account)}</dd></dl><div class="row" style="margin-top:14px"><button class="btn small ghost" data-election="${r.electionId}">查看活动</button><button class="btn small secondary" data-receipt="${i}">${icon('download')}下载回执</button></div></article>`).join('')}</section>`:empty('当前钱包还没有投票记录','完成投票并等待交易确认后，回执将可以在这里查询。')}`;}
function help(){
  if(demo)return heading('演示指南','本机演示使用临时测试账户，重启服务会重建合约和活动。')+
    `<section class="panel"><h2>体验一场投票</h2><div class="help-steps">
    <div class="help-step"><h3>选择投票者甲</h3><p>进入“校园文化节开幕活动”，选择提案并确认。查看“我的选票”下载回执。</p></div>
    <div class="help-step"><h3>切换到投票者乙</h3><p>用另一个有资格的演示地址投票。每个地址在同一场活动只能投一次。</p></div>
    <div class="help-step"><h3>独立核验</h3><p>在“公开核验”输入活动编号 3，比较合约计票与链上投票事件。</p></div></div>
    <button data-election="3" class="btn">进入活动</button></section>
    <section class="panel"><h2>发起新活动</h2><p class="muted">切换到组织方，在工作台创建草稿。选择“填入投票者甲、乙的地址”，确认名单变更，再锁定规则并发布。开始时间需留出操作时间。管理员可以在管理员中心授予其他地址组织方权限，演示地址可在“我的账户”查看。</p></section>`;
  return `${heading('使用指南','了解投票资格、提交步骤和结果核验方法。')}<section class="panel"><h2>组织方怎么使用</h2><div class="help-steps"><div class="help-step"><h3>获得组织方授权</h3><p>管理员负责授予组织方权限；普通参与者无需部署合约。</p></div><div class="help-step"><h3>创建草稿与资格名单</h3><p>填写选项和时间，在草稿详情下载本场报名二维码。核对申请后点击“通过”，再点击“登记上链”并确认交易。也可以从人员名册勾选参与者。一个地址不等于一个真实的人，身份审核由组织方负责。</p></div><div class="help-step"><h3>发布并等待投票</h3><p>发布会锁定规则及资格名单。到开始时间后合约自动允许投票，到结束时间自动拒绝新选票。管理员也不能改票或提前结束。</p></div></div></section><section class="panel"><h2>投票者怎么使用</h2><p class="muted">扫描报名码 → 注册或登录账号，也可使用 MetaMask → 填写并提交申请 → 等待审核和链上登记 → 进入活动 → 确认选项和公开记录提示 → 核对交易并签名 → 等待交易确认 → 下载投票回执。组织方不能替你的钱包签名。</p><h3>任何人都能核验</h3><p class="muted">在“链上核验”输入活动编号。系统固定一个区块，读取全部 VoteCast 事件并复算，检查重复地址、时间范围、说明哈希与合约总票数。核验无需登录。</p><h3>请理解公开性</h3><p class="muted">本版本是公开投票：地址、选项和交易均公开。不提供匿名性或抗胁迫保障。测试网上的记录适用于开发和课程演示，正式重要选举需要进一步评估和审计。</p></section><section class="panel"><h2>设计参考</h2><p class="muted">本项目采用原创实现，参考以下项目的业务分层、合约状态管理和 Web3 交互思路，未将其代码直接拼接。</p><p class="source-link"><a target="_blank" rel="noopener noreferrer" href="https://github.com/Krish-Depani/Decentralized-Voting-System">Krish-Depani / Decentralized-Voting-System</a></p><p class="source-link"><a target="_blank" rel="noopener noreferrer" href="https://github.com/RenderSoul2685/Blockchain-Based-Voting-System">RenderSoul2685 / Blockchain-Based-Voting-System</a></p><p class="source-link"><a target="_blank" rel="noopener noreferrer" href="https://github.com/Vidhi2012/Blockchain-Based-Voting-System">Vidhi2012 / Blockchain-Based-Voting-System</a></p></section>`;}
function updateBlockLabel() {
  const label = document.getElementById('snapshot-height');
  if (label && state.snapshot != null) label.textContent = '数据区块 #' + state.snapshot;
}
function render(){
  // Login may finish before the chain snapshot, or the administrator role
  // may resolve after the first paint. Hydrate the current scope once ready.
  if(state.token&&applications.context())applications.loadWhenReady();
  if(!canVisit(state.page,currentAccess(),policy.maintenance))state.page=state.wallet?'home':'wallet';
  const focused=document.activeElement,focusId=app.contains(focused)?focused.id:'';
  let selection;try{selection=[focused.selectionStart,focused.selectionEnd];}catch{}
  drafts.capture(app,renderContext);
  const markup=shell(({home:dashboard,signup:signupPage,detail,organizer,roster:()=>heading('人员名册','维护姓名和钱包地址，创建投票时直接勾选参与者。')+roster.markup(),audit:auditPage,settings,maintenance,admin:adminPage,participation,receipts,wallet:walletPage,help}[state.page]||dashboard)());
  const context = formContext();
  if (context === renderContext && markup === lastMarkup) {
    updateBlockLabel();
    return;
  }
  lastMarkup = markup;
  // Keep the live input nodes during background status updates only. No
  // password is copied into the form drafts, localStorage or generated HTML.
  const oldForm=document.getElementById('account-form');
  const retain=oldForm&&!state.walletBusy&&!oldForm.querySelector('input').disabled&&
    oldForm.dataset.modeId===auth.mode&&state.page==='wallet'&&!state.wallet;
  app.innerHTML = markup;
  if(retain)document.getElementById('account-form')?.replaceWith(oldForm);
  updateBlockLabel();
  renderContext=context;drafts.restore(app,renderContext);bind();
  const next=focusId?document.getElementById(focusId):null;
  if(next&&!next.disabled){next.focus({preventScroll:true});try{if(selection&&selection[0]!=null)next.setSelectionRange(...selection);}catch{}}
}
function clearDraft(form){const element=document.getElementById(form);element?.reset();drafts.clear(form,renderContext);}

async function refresh(more = false, {quiet = false, force = false} = {}) {
  if (!state.contract) return false;
  if (!force && refreshJob) {
    if (!more || refreshJob.more) return refreshJob.promise;
    // A refresh replaces the list. Append only after its new snapshot is ready.
    const version = refreshEpoch;
    if (!await refreshJob.promise || version !== refreshEpoch || state.loaded >= state.count) return false;
    return refresh(true, {quiet});
  }

  const {contract, provider, wallet: account} = state;
  const selectedId = state.page === 'detail' ? state.selected?.id : null;
  const version = ++refreshEpoch;
  const current = () => version === refreshEpoch && contract === state.contract;
  state.loading = !quiet || !state.loaded;
  if (!quiet) render();

  async function read() {
    try {
      const paging = more
        ? {previous: state.loaded, snapshot: state.snapshot, count: state.count}
        : {pageSize: Math.max(24, state.loaded)};
      const page = await readElectionPage(contract, provider, {...paging, summary: net().chainId === 71});
      if (!current()) return false;
      const roles = await readRoles(contract, account, page.snapshot);
      const selected = selectedId ? await readElection(contract, selectedId, page.snapshot) : null;
      if (!current()) return false;
      const previous = state.eligibility;
      let eligibility = null;
      if (selected && !selected.published && state.page === 'detail' && state.selected?.id === selectedId &&
          previous && previous.snapshot <= page.snapshot) {
        // Equal counts can hide a removal and an addition. Replay the event delta.
        try {
          eligibility = await readEligibility(contract, provider, selectedId, {blockTag: page.snapshot});
        } catch (error) {
          if (current() && state.eligibility === previous) {
            state.eligibility = null;
            toast('资格名单读取失败：' + errorText(error), true);
          }
        }
        if (!current()) return false;
      }
      state.snapshot = page.snapshot;
      state.count = page.count;
      state.loaded = page.loaded;
      state.elections = more ? [...state.elections, ...page.entries] : page.entries;
      state.error = '';
      state.role = roles.organizer;
      state.admin = roles.admin;
      state.rolesReady = Boolean(account);
      if (selected && state.selected?.id === selectedId && state.page === 'detail') {
        if (selected.published) {
          cancelEligibilityRead();
          state.eligibility = null;
        } else if (state.eligibility && state.eligibility.snapshot <= page.snapshot) {
          state.eligibility = eligibility;
        }
        if (!state.eligibility || state.eligibility.snapshot <= page.snapshot) state.selected = selected;
        await voterState(page.snapshot);
      }
      if (current() && state.page === 'participation') await loadParticipation({quiet:true, blockTag:page.snapshot});
      return current();
    } catch (error) {
      if (current()) {
        state.error = errorText(error);
        invalidateRoles();
      }
      return false;
    } finally {
      if (current()) {
        refreshJob = null;
        state.loading = false;
        render();
      }
    }
  }
  refreshJob = {more, promise: read()};
  return refreshJob.promise;
}
async function loadAll(){
  if(state.scanning||state.pending||state.walletBusy)return;
  state.scanning=true;render();
  try{while(state.loaded<state.count){const previous=state.loaded;await refresh(true);if(state.loaded<=previous)break;}}
  finally{state.scanning=false;render();}
}

async function loadConnection(){
  policy.assert(state.config);
  const epoch=++connectionEpoch;
  invalidateRoles();
  cancelReads();
  state.provider?.destroy();
  Object.assign(state,{
    snapshot:null,eligibility:null,contract:null,provider:null,elections:[],selected:null,
    audit:null,auditId:null,receipts:[],count:0,loaded:0,error:''
  });
  render();
  try{
    if(!state.artifact){
      const response=await fetch('/contract.json');
      if(!response.ok)throw Error('合约编译产物缺失，请先执行 npm run compile');
      const artifact=await response.json();
      if(epoch!==connectionEpoch)return;
      state.artifact=artifact;
    }
    if(!state.config.address)return;
    const {provider,contract}=await connectRead(state.config,state.artifact);
    if(epoch!==connectionEpoch){provider.destroy();return;}
    Object.assign(state,{provider,contract});
    await refresh();
  }catch(e){
    if(epoch===connectionEpoch){state.error=errorText(e);render();}
  }
}
async function wallet(){if(state.pending||state.walletBusy||state.batching)return;navigate('wallet');}
async function ensureSigner(){
  policy.assert(state.config);
  validateRpc(state.config.rpc||net().rpc);
  if(!state.wallet)throw Error('请先在“我的账户”连接钱包');
  const epoch=walletEpoch;
  if(!state.walletProvider){state.walletProvider=new ManagedRpcProvider(state.config.rpc||net().rpc,undefined,{cacheTimeout:-1});state.walletProvider.pollingInterval=1000;}
  const chainId=(await state.walletProvider.getNetwork()).chainId;
  if(Number(chainId)!==net().chainId)throw Error('节点网络不一致');await checkNetwork(state.walletProvider,net().chainId);
  if(epoch!==walletEpoch)throw Error('账户已切换，请重新操作');
  if(session){
    const current=session;
    if(current.chainId!==net().chainId)throw Error('请断开钱包并重新连接当前网络');
    return walletSigner(current,state.walletProvider,()=>session===current&&walletEpoch===epoch);
  }
  state.signer=vault.signer.connect(state.walletProvider);return state.signer;
}
async function transact(label,prepare,expected,{validate=()=>{},refreshAfter=true}={}){
  if(state.pending||state.walletBusy)return;
  state.pending=true;state.tx={label,status:'preparing'};render();
  try{
    if(!state.contract)throw Error('请先连接投票合约');
    const contract=state.contract,network=net(),address=state.config.address;
    const epoch=walletEpoch,signer=await ensureSigner(),account=await signer.getAddress();
    await validate();
    const request=await prepare(signer);
    await assertRequestAccess(contract,request,account);
    if(!request.to||getAddress(request.to)!==getAddress(address))throw Error('交易目标与当前投票合约不一致');
    const prepared=await prepareTransaction(signer,request,network.chainId);
    if(epoch!==walletEpoch||state.wallet!==account)throw Error('账户已锁定或切换，请重新操作');
    state.tx={label,status:'signing'};render();
    const yes=await confirmAction({wallet:session?(demo?'demo':'extension'):'local',title:label,rows:[['网络',network.name+' · '+network.chainId],['签名账户',account],['目标合约',address],[session?'预估手续费上限':'手续费上限',prepared.maximumFeeEth+' '+network.currency]],details:describeRequest(contract,request)});
    if(!yes){state.tx=null;toast('已取消，未签名或发送交易');return;}
    if(epoch!==walletEpoch||state.wallet!==account)throw Error('账户已锁定或切换，请重新操作');
    await assertRequestAccess(contract,request,account);
    await validate();
    if(epoch!==walletEpoch||state.wallet!==account)throw Error('账户已锁定或切换，请重新操作');
    const tx=await sendTracked(signer,prepared.request,{label,kind:'contract',contract:address,expected});
    state.tx={label,status:'pending',hash:tx.hash};render();
    const receipt=await waitForReceipt(signer.provider,tx.hash);
    if(receipt.from?.toLowerCase()!==account.toLowerCase()||receipt.to?.toLowerCase()!==address.toLowerCase())
      throw Error('交易回执的账户或目标合约不匹配，请核对钱包记录');
    if(receipt.status!==1){
      if(state.tx)state.tx.block=receipt.blockNumber;
      journal.save({hash:receipt.hash,chainId:network.chainId,status:'failed',block:receipt.blockNumber});
      if(receipt){
        try{await signer.provider.send('eth_call',[{from:account,to:address,data:request.data},receipt.raw.blockNumber]);}
        catch(e){throw Error(errorText(e));}
      }
      throw Error('交易执行失败，请按交易哈希检查回执');
    }
    const events=receipt.logs.flatMap(l=>{if(l.address.toLowerCase()!==address.toLowerCase())return [];try{const parsed=contract.interface.parseLog(l);return parsed?[parsed]:[];}catch{return [];}});
    if(expected&&!events.some(e=>e.name===expected))throw Error('交易回执缺少预期事件');
    journal.save({hash:receipt.hash,chainId:network.chainId,status:'success',block:receipt.blockNumber});
    if(epoch!==walletEpoch){toast('原账户交易已确认，请重新连接该账户查看记录');return;}
    if(expected==='VoteCast')clearDraft('vote-form');
    state.tx={label,status:'success',hash:receipt.hash,block:receipt.blockNumber};
    if(refreshAfter){
      const updated = await refresh(false, {force:true});
      if (updated) toast('交易已确认，链上记录已更新');
      else toast('交易已确认，页面数据尚未更新。请刷新查看，无需重复提交。', true);
    }
    return {receipt,events};
  }catch(e){const status=state.tx?.hash&&journal.list().some(r=>r.hash===state.tx.hash&&r.status==='pending')?'pending':'failed';state.tx={...state.tx,status,error:errorText(e)};toast(errorText(e),true);}finally{state.pending=false;render();}
}
async function voterState(blockTag){
  const account=state.wallet,accountEpoch=walletEpoch,readEpoch=++voterEpoch,contract=state.contract,id=state.selected?.id;
  state.voter=null;if(!account||!id)return;
  const options=blockTag==null?{}:{blockTag};
  const [eligible,v]=await Promise.all([contract.eligible(id,account,options),contract.getVote(id,account,options)]);
  if(accountEpoch===walletEpoch&&readEpoch===voterEpoch&&contract===state.contract&&state.selected?.id===id)state.voter={eligible,voted:v[0],optionId:Number(v[1])};
}
async function openElection(id){
  if(!state.contract)return toast('请先连接投票系统',true);
  const selection=++selectionEpoch,contract=state.contract;
  cancelEligibilityRead();
  try{const selected=await readElection(contract,id);if(selection!==selectionEpoch||contract!==state.contract)return;state.eligibility=null;state.selected=selected;await voterState();if(selection===selectionEpoch)navigate('detail');}catch(e){toast(errorText(e),true);}
}
async function loadParticipation({quiet=false,blockTag}={}){
  const account=state.wallet,accountEpoch=walletEpoch,readEpoch=++participationEpoch,contract=state.contract;
  if(!account||!contract)return;state.participationBusy=true;state.participationError='';if(!quiet)render();
  try{const options=blockTag==null?{}:{blockTag};const entries=await Promise.all(state.elections.filter(e=>e.published).map(async e=>{const [eligible,v]=await Promise.all([contract.eligible(e.id,account,options),contract.getVote(e.id,account,options)]);return [e.id,{eligible,voted:v[0],optionId:Number(v[1])}];}));
    if(accountEpoch===walletEpoch&&readEpoch===participationEpoch&&contract===state.contract)state.participation=Object.fromEntries(entries);
  }catch(e){if(accountEpoch===walletEpoch&&readEpoch===participationEpoch&&contract===state.contract){state.participation={};state.participationError='资格读取失败，请刷新重试：'+errorText(e);}}
  finally{if(accountEpoch===walletEpoch&&readEpoch===participationEpoch&&contract===state.contract){state.participationBusy=false;if(!quiet)render();}}
}
async function lookupOrganizer(){
  if(!state.admin||!state.wallet)throw Error('仅系统管理员可以查询管理权限');
  const address=$('#organizer-address').value.trim();if(!isAddress(address))throw Error('请输入有效钱包地址');
  const accountEpoch=walletEpoch,contract=state.contract;await assertAdmin(contract,state.wallet);const allowed=await contract.organizers(address);
  if(accountEpoch===walletEpoch&&contract===state.contract){state.roleLookup={address:getAddress(address),allowed};render();}
}
async function loadRoleHistory(){
  if(state.roleHistoryBusy||!state.admin)return;const accountEpoch=walletEpoch,contract=state.contract,provider=state.provider;
  state.roleHistoryBusy=true;render();try{await assertAdmin(contract,state.wallet);const from=Number(await contract.deploymentBlock()),to=Number(BigInt(await provider.send('eth_blockNumber',[])));const events=await queryLogs(contract,contract.filters.OrganizerChanged(),from,to);if(accountEpoch===walletEpoch&&contract===state.contract)state.roleHistory=events.map(e=>({address:e.args.account,allowed:e.args.allowed,hash:e.transactionHash,block:e.blockNumber}));}
  finally{if(accountEpoch===walletEpoch&&contract===state.contract){state.roleHistoryBusy=false;render();}}
}

async function audit(id){if(state.pending)return;state.pending=true;state.auditId=String(id);state.audit=null;render();try{state.audit=await auditElection(state.contract,state.provider,id,(done,total)=>{const el=document.querySelector('#audit-progress');if(el)el.textContent=`正在读取事件：区块 ${done} / ${total}`;});toast(state.audit.ok?'核验完成，统计一致':'发现不一致，请查看报告',!state.audit.ok);}catch(e){toast(errorText(e),true);}finally{state.pending=false;render();}}
let receiptRead = null;
function cancelReceiptRead() {
  receiptRead?.abort();
  receiptRead = null;
  state.receiptBusy = false;
  state.receiptError = '';
}

function showProgress(selector, label) {
  return (done, total) => {
    const element = document.querySelector(selector);
    if (element) element.textContent = label + ' · 区块 ' + done + ' / ' + total;
  };
}

async function loadReceipts() {
  cancelReceiptRead();
  const account = state.wallet || vaultInfo().active?.address ||
    (isAddress(params.get('voter') || '') ? getAddress(params.get('voter')) : '');
  const {contract, provider} = state;
  if (!contract || !account) return;
  const controller = new AbortController();
  receiptRead = controller;
  state.receiptBusy = true;
  render();
  try {
    const from = Number(await contract.deploymentBlock());
    const to = Number(BigInt(await provider.send('eth_blockNumber', [])));
    const events = await queryLogs(contract, contract.filters.VoteCast(null, account), from, to,
      showProgress('#receipt-progress', '正在读取选票'), {signal: controller.signal});
    if (controller !== receiptRead) return;
    state.receipts = events.reverse().map(e => ({
      chainId: net().chainId, contract: state.config.address, voter: e.args.voter,
      electionId: Number(e.args.electionId), optionId: Number(e.args.optionId),
      timestamp: Number(e.args.timestamp), transactionHash: e.transactionHash,
      blockNumber: e.blockNumber, logIndex: e.index
    }));
  } catch (error) {
    if (controller === receiptRead) state.receiptError = errorText(error);
  } finally {
    if (controller === receiptRead) {
      receiptRead = null;
      state.receiptBusy = false;
      render();
    }
  }
}
function share(id){const url=policy.share(location.origin,id,state.config);return navigator.clipboard.writeText(url).then(()=>toast('链接已复制，打开后进入同一投票系统')).catch(()=>toast(url));}

function journalPanel(){
  let records;try{records=journal.forNetwork(net().chainId).filter(r=>r.account?.toLowerCase()===activeAddress()?.toLowerCase()).slice(0,5);}catch(error){return `<p class="error-text">${esc(error.message)}</p>`;}
  if(!records.length)return '';
  return `<details class="panel transaction-history" ${records.some(r=>r.status==='pending')?'open':''}><summary>本机交易记录（刷新后可继续查询）</summary>${records.map(r=>`<div class="receipt-card"><p>${esc(r.label)} · ${r.status==='pending'?'待确认或发送结果未知':r.status==='success'?'已确认':r.status==='dismissed'?'已停止自动跟踪':'链上执行失败'} ${txLink(r.hash)}</p><div class="row"><button class="btn small secondary" data-resume="${r.hash}" ${state.pending||state.walletBusy?'disabled':''}>查询回执</button>${r.status==='pending'?`<button class="btn small ghost" data-dismiss="${r.hash}" ${state.pending||state.walletBusy?'disabled':''}>停止跟踪</button>`:''}</div></div>`).join('')}</details>`;
}
async function sendTracked(signer,request,meta){
  return broadcastTracked(signer,request,{...meta,chainId:net().chainId},journal,hash=>{state.tx={label:meta.label,status:'pending',hash};render();});
}
async function resumeTransaction(hash,{silent=false}={}){
  if(state.pending||state.walletBusy)return;
  const record=journal.forNetwork(net().chainId).find(r=>r.hash===hash);if(!record)return;
  const provider=state.provider||new ManagedRpcProvider(state.config.rpc||net().rpc),ownsProvider=provider!==state.provider;
  state.pending=true;if(!silent)render();
  try{
    await checkNetwork(provider,record.chainId);
    const receipt=await waitForReceipt(provider,hash,{timeoutMs:silent?0:15000,pollMs:2000});
    if(record.account&&receipt.from?.toLowerCase()!==record.account.toLowerCase())throw Error('回执账户与交易记录不一致');
    if(record.kind==='contract'&&receipt.to?.toLowerCase()!==record.contract.toLowerCase())throw Error('回执目标合约与交易记录不一致');
    if(receipt.status===1&&record.expected&&!receipt.logs.some(log=>{
      if(log.address.toLowerCase()!==record.contract.toLowerCase())return false;
      try{return new Contract(record.contract,state.artifact.abi,provider).interface.parseLog(log)?.name===record.expected;}catch{return false;}
    }))throw Error('回执缺少预期事件，请保留交易哈希并检查');
    if(record.kind==='deploy'&&receipt.status===1){
      await recoverDeployment(provider,hash,state.artifact,record.chainId);
      if(!silent&&policy.maintenance){state.config.address=receipt.contractAddress;saveConfig();await loadConnection();}
    }
    journal.save({hash,chainId:record.chainId,status:receipt.status===1?'success':'failed',block:receipt.blockNumber,contract:receipt.contractAddress||record.contract});
    state.tx={label:record.label,hash,status:receipt.status===1?'success':'failed',block:receipt.blockNumber};
    if(!silent){await refresh();toast(receipt.status===1?'交易已确认，未重复发送':'交易已打包但执行失败',receipt.status!==1);}
  }catch(error){if(!silent)toast(errorText(error),true);}
  finally{if(ownsProvider)provider.destroy();state.pending=false;render();}
}
async function restoreTransactions(){
  for(const record of journal.forNetwork(net().chainId).filter(r=>r.status==='pending'&&r.account?.toLowerCase()===activeAddress()?.toLowerCase()).slice(0,3))await resumeTransaction(record.hash,{silent:true});
}
async function dismissTransaction(hash){
  const record=journal.forNetwork(net().chainId).find(r=>r.hash===hash);if(!record)return;
  const yes=await confirmAction({title:'停止跟踪此交易',rows:[['交易哈希',hash]],details:'这只解除本机的重复提交限制，不会取消链上交易。交易仍可能成功，请先核对区块浏览器；再次创建可能产生重复活动。',button:'确认停止跟踪'});
  if(yes){journal.save({hash,chainId:record.chainId,status:'dismissed'});render();}
}
function cancelEligibilityRead(){
  eligibilityRead?.abort();
  eligibilityRead=null;
  state.eligibilityBusy=false;
}
async function loadEligibilityList(){
  const {selected,contract,provider}=state;
  if(!selected||!contract||state.page!=='detail'||state.batching||state.pending||state.walletBusy||eligibilityRead||
    !ballotAccess(selected,state.wallet,state.voter,state.rolesReady).canManage)return;
  const accountEpoch=walletEpoch,electionEpoch=selectionEpoch;
  const controller=new AbortController();
  const current=()=>eligibilityRead===controller&&accountEpoch===walletEpoch&&electionEpoch===selectionEpoch&&
    state.page==='detail'&&state.contract===contract&&state.selected?.id===selected.id;
  eligibilityRead=controller;
  state.eligibilityBusy=true;
  render();
  try{
    const result=await readEligibility(contract,provider,selected.id,{signal:controller.signal,onProgress:showProgress('#load-eligibility','正在核对')});
    if(current() && result.snapshot >= (state.eligibility?.snapshot ?? 0)){
      if(result.snapshot < state.snapshot)throw Error('名单快照已过期，请重新读取');
      setEligibilitySnapshot(result);
    }
  }catch(error){
    if(current()){
      state.eligibility=null;
      toast('资格名单读取失败：'+errorText(error),true);
    }
  }finally{
    if(eligibilityRead===controller){
      eligibilityRead=null;
      state.eligibilityBusy=false;
      render();
    }
  }
}
function setEligibilitySnapshot(result){
  state.eligibility=result;
  state.selected={...state.selected,eligibleCount:result.addresses.length};
}
async function publishElection(){
  if(state.batching||state.pending||state.walletBusy)return;
  cancelEligibilityRead();
  const {contract,provider,selected:{id,startsAt}}=state;
  const accountEpoch=walletEpoch,electionEpoch=selectionEpoch;
  let reviewed=state.eligibility;
  async function validate(){
    assertElectionStart(startsAt);
    const latest=await readEligibility(contract,provider,id);
    if(accountEpoch!==walletEpoch||electionEpoch!==selectionEpoch||state.contract!==contract||
       state.selected?.id!==id||state.page!=='detail')throw Error('账户或活动已切换，请重新核对');
    if(latest.snapshot < (reviewed?.snapshot ?? 0))throw Error('节点区块落后，请刷新后再发布');
    setEligibilitySnapshot(latest);
    if(reviewed && (reviewed.addresses.length!==latest.addresses.length ||
       reviewed.addresses.some((address,index)=>address!==latest.addresses[index]))){
      throw Error('资格名单已变化，请核对最新名单后重新发布');
    }
    reviewed=latest;
    assertElectionStart(startsAt);
  }
  await transact('发布活动并锁定规则',s=>contract.connect(s).publishElection.populateTransaction(id),
    'ElectionPublished',{validate});
}
async function updateEligibility(){
  if(state.batching||state.pending)return;
  const values=$('#voters').value.split(/[\s,，;；]+/).filter(Boolean);
  if(!values.length||values.length>10000||values.some(a=>!isAddress(a)))throw Error('请填写 1–10000 个有效钱包地址');
  const addresses=[...new Set(values.map(a=>getAddress(a).toLowerCase()))].map(getAddress);
  return submitEligibility(addresses,$('#eligibility-action').value==='add',state.selected.id);
}
async function submitEligibility(addresses,allowed,id){
  if(state.batching||state.pending)return;
  if(!state.selected||state.selected.id!==id||!ballotAccess(state.selected,state.wallet,state.voter,state.rolesReady).canManage)throw Error('只能在本场活动发布前登记资格');
  const batches=partition(addresses),account=state.wallet,contract=state.contract;
  const accountEpoch=walletEpoch,electionEpoch=selectionEpoch;
  const current=()=>accountEpoch===walletEpoch&&electionEpoch===selectionEpoch&&state.wallet===account&&
    state.page==='detail'&&state.contract===contract&&state.selected?.id===id;
  cancelEligibilityRead();
  state.batching=true;
  let done=0;
  try{
    for(let index=0;index<batches.length;index++){
      if(!current()||!state.wallet)throw Error('账户或活动已切换；已确认的批次保持有效');
      const result=await transact(`${allowed?'添加':'移除'}资格 · 批次 ${index+1}/${batches.length}`,
        signer=>contract.connect(signer).setEligibility.populateTransaction(id,batches[index],allowed),
        undefined,{refreshAfter:false});
      if(!result)break;
      done++;
    }
  }finally{
    state.batching=false;
    if(current()){
      if(done===batches.length)clearDraft('eligibility-form');
      if(done){
        state.eligibility=null;
        const error=state.tx?.error;
        const remaining=error?'；最后一批未确认：'+error:done<batches.length?'；其余批次可核对后再次提交':'';
        toast(`已确认 ${done}/${batches.length} 批名单变更${remaining}`,Boolean(error));
      }
      void refresh(false,{quiet:true,force:true}).then(updated=>{
        if (!current() || !done) return;
        if (updated) void loadEligibilityList();
        else toast('已确认的名单变更已上链，请刷新后核对最新资格。', true);
      });
    }
    render();
  }
}
function saveConfig(){localStorage.setItem('chainvote-config',JSON.stringify(state.config));}
const $=s=>document.querySelector(s);function listen(sel,event,fn){$(sel)?.addEventListener(event,fn);}
function safe(fn){return async e=>{e?.preventDefault();try{await fn(e);}catch(err){toast(errorText(err),true);}};}
function bind(){bindWallet();applications.bind(app,safe);document.querySelectorAll('[data-resume]').forEach(b=>b.onclick=safe(()=>resumeTransaction(b.dataset.resume)));document.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=safe(()=>dismissTransaction(b.dataset.dismiss)));document.querySelectorAll('[data-page]').forEach(b=>b.onclick=e=>{e.preventDefault();if(!state.pending&&!state.walletBusy&&!state.batching)navigate(b.dataset.page);});document.querySelectorAll('[data-election]').forEach(b=>b.onclick=()=>openElection(Number(b.dataset.election)));document.querySelectorAll('[data-audit]').forEach(b=>b.onclick=()=>{navigate('audit');audit(Number(b.dataset.audit));});document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;render();});document.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>download(`vote-receipt-${state.receipts[b.dataset.receipt].electionId}.json`,state.receipts[b.dataset.receipt]));
  roster.bind(app,safe,loadEligibilityList);
  for(const id of ['#connect-wallet','#organizer-connect','#receipt-connect'])listen(id,'click',wallet);
  listen('#search','input',e=>{state.search=e.target.value;const pos=e.target.selectionStart;render();$('#search')?.focus();$('#search')?.setSelectionRange(pos,pos);});listen('#retry-connection','click',safe(loadConnection));listen('#refresh','click',()=>state.contract?refresh():loadConnection());listen('#load-more','click',()=>refresh(true));listen('#load-all','click',loadAll);listen('#organizer-load-all','click',loadAll);
  listen('#vote-form','submit',safe(async()=>{const choice=Number(new FormData($('#vote-form')).get('option'));const id=state.selected.id;await transact('提交选票：'+state.selected.options[choice],s=>state.contract.connect(s).vote.populateTransaction(id,choice),'VoteCast');}));
  listen('#create-form','submit',safe(async()=>{const title=$('#title').value.trim(),description=$('#description').value.trim(),options=$('#options').value.split('\n').map(s=>s.trim()).filter(Boolean);const start=Math.floor(new Date($('#starts').value).getTime()/1000),end=Math.floor(new Date($('#ends').value).getTime()/1000);if(toUtf8Bytes(title).length>240||toUtf8Bytes(description).length>2400||options.some(s=>toUtf8Bytes(s).length>120))throw Error('标题、说明或选项超出 UTF-8 字节上限');if(options.length<2||options.length>20||new Set(options).size!==options.length)throw Error('请填写 2–20 个不重复选项');const result=await transact('创建投票草稿',s=>state.contract.connect(s).createElection.populateTransaction(title,description,options,start,end),'ElectionCreated',{validate:()=>assertElectionStart(start,'InvalidTime')});if(result){clearDraft('create-form');const e=result.events.find(e=>e.name==='ElectionCreated');await openElection(Number(e.args.electionId));}}));
  if(demo)listen('#fill-demo-voters','click',()=>{
    $('#voters').value=demo.members.slice(0,2).map(m=>m.address).join('\n');
  });
  listen('#eligibility-form','submit',safe(updateEligibility));
  listen('#load-eligibility','click',safe(loadEligibilityList));
  listen('#publish','click',safe(publishElection));
  listen('#grant-form','submit',safe(()=>grant(true)));listen('#revoke','click',safe(()=>grant(false)));
  listen('#audit-id','input',event=>{
    state.auditId=event.target.value;
    if(state.audit){state.audit=null;render();}
  });
  listen('#audit-form','submit',safe(()=>audit(Number($('#audit-id').value))));listen('#download-audit','click',()=>download(`chainvote-audit-${state.audit.electionId}.json`,{chainId:net().chainId,contract:state.config.address,generatedAt:new Date().toISOString(),...state.audit}));
  listen('#share-election','click',()=>share(state.selected.id));listen('#share-system','click',()=>share());
  listen('#network','change',e=>{$('#rpc').value=NETWORKS[e.target.value].rpc;$('#contract-address').value='';});
  listen('#settings-form','submit',safe(async()=>{if(!policy.maintenance)throw Error('正式系统不能在浏览器中更换配置');if(session)throw Error('请先断开浏览器钱包再更换配置');if(state.pending||state.walletBusy)return;const network=$('#network').value,rpc=$('#rpc').value.trim(),address=$('#contract-address').value.trim();validateRpc(rpc);if(address&&!isAddress(address))throw Error('合约地址格式不正确');state.walletProvider?.destroy();state.walletProvider=null;state.signer=null;state.balance=null;state.config={...state.config,network,rpc,address};state.tx=null;saveConfig();await loadConnection();if(!state.error)toast(address?'已校验并连接合约':'网络已保存，可解锁网页账户后部署合约');}));
  listen('#deploy-contract','click',safe(deploy));
  listen('#refresh-access','click',safe(()=>refresh(false,{force:true})));listen('#organizer-lookup','click',safe(lookupOrganizer));listen('#load-role-history','click',safe(loadRoleHistory));
  listen('#save-api','click',safe(async()=>{if(!policy.maintenance)throw Error('资料服务地址随系统版本配置');const base=$('#api-base').value.trim().replace(/\/$/,'');if(base){const u=new URL(base);if(u.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(u.hostname))throw Error('服务地址需要 HTTPS');}state.config.apiBase=base;state.apiBase=null;saveConfig();await probeProfile();render();toast(state.profileAvailable?'资料服务已连接':'资料服务不可用，请检查服务地址');}));
  listen('#profile-login','click',safe(profileLogin));listen('#profile-form','submit',safe(saveProfile));listen('#profile-logout','click',safe(profileLogout));listen('#profile-refresh','click',safe(probeProfile));
}
async function grant(allowed){
  const address=$('#organizer-address').value.trim(),accountEpoch=walletEpoch,contract=state.contract;
  if(!isAddress(address))throw Error('请输入有效钱包地址');
  const result=await transact(allowed?'授权组织方':'撤销组织方权限',s=>contract.connect(s).setOrganizer.populateTransaction(address,allowed),'OrganizerChanged');
  if(result){const current=await contract.organizers(address);if(accountEpoch===walletEpoch&&contract===state.contract){state.roleLookup={address:getAddress(address),allowed:current};state.roleHistory=null;render();}}
  return result;
}
async function deploy(){
  if(!policy.maintenance&&(!state.admin||!state.rolesReady))throw Error('仅正式系统管理员可以部署备用合约');
  if(!$('#deploy-confirm').checked)throw Error('请先勾选部署确认');
  if(policy.maintenance&&($('#network').value!==state.config.network||$('#rpc').value.trim()!==state.config.rpc))throw Error('请先保存当前网络配置');
  if(state.pending||state.walletBusy)return;
  state.pending=true;state.tx={label:'部署 CampusVoting 合约',status:'preparing'};render();
  try{
    const epoch=walletEpoch,signer=await ensureSigner(),account=await signer.getAddress(),network=net();
    if(demo)throw Error('本机演示使用预先部署的合约');
    if(!policy.maintenance)await assertAdmin(state.contract,account);
    const request=await new ContractFactory(state.artifact.abi,state.artifact.bytecode,signer).getDeployTransaction();
    const prepared=await prepareTransaction(signer,request,network.chainId);
    const yes=await confirmAction({wallet:session?'extension':'local',title:'部署新的投票合约',rows:[['网络',network.name+' · '+network.chainId],['管理员账户',account],[session?'预估手续费上限':'手续费上限',prepared.maximumFeeEth+' '+network.currency]],details:policy.maintenance?'部署后此账户成为此测试合约的管理员及组织者。':'这是备用部署，不会替换正式系统；首页、活动和资格继续使用现有正式合约。'});
    if(!yes){state.tx=null;toast('已取消部署，未发送交易');return;}
    if(epoch!==walletEpoch||state.wallet!==account)throw Error('账户已锁定或切换');
    if(!policy.maintenance)await assertAdmin(state.contract,account);
    if(epoch!==walletEpoch||state.wallet!==account)throw Error('账户已锁定或切换');
    const tx=await sendTracked(signer,prepared.request,{label:'部署 CampusVoting 合约',kind:'deploy',contract:''});
    state.tx={label:'部署 CampusVoting 合约',status:'pending',hash:tx.hash};render();
    const receipt=await waitForReceipt(signer.provider,tx.hash);
    if(receipt.from?.toLowerCase()!==account.toLowerCase())throw Error('部署回执账户与签名账户不匹配');
    if(receipt?.status===0)journal.save({hash:tx.hash,chainId:network.chainId,status:'failed',block:receipt.blockNumber});if(!receipt?.contractAddress||receipt.status!==1)throw Error('部署失败');
    if(!matchesRuntime(await signer.provider.getCode(receipt.contractAddress),state.artifact))throw Error('部署后的合约字节码不一致');
    journal.save({hash:receipt.hash,chainId:network.chainId,status:'success',block:receipt.blockNumber,contract:receipt.contractAddress});if(policy.maintenance){state.config.address=receipt.contractAddress;saveConfig();}
    download('deployment-'+state.config.network+'.json',{chainId:network.chainId,address:receipt.contractAddress,deploymentBlock:receipt.blockNumber,transactionHash:receipt.hash,admin:account});
    state.tx={label:'部署 CampusVoting 合约',status:'success',hash:receipt.hash,block:receipt.blockNumber};if(policy.maintenance)await loadConnection();toast(policy.maintenance?'测试合约已部署，当前账户为该合约管理员':'备用合约已部署并导出回执，正式系统保持不变');
  }catch(e){state.tx={...state.tx,status:state.tx?.hash&&journal.list().some(r=>r.hash===state.tx.hash&&r.status==='pending')?'pending':'failed',error:errorText(e)};toast(errorText(e),true);}finally{state.pending=false;render();}
}
async function api(path, options = {}, token = state.token) {
  try {
    return await requestProfile([baseOf(), ...apiEntries()], path, options, token);
  } catch (error) {
    if (error.status === 401 && token && token === state.token) {
      state.token = '';
      applications.reset();
      state.profileName = '';
      roster.reset();
      render();
    }
    throw error;
  }
}
async function revokeProfileSession(token,base=''){
  try{const result=await fetch(base+'/api/session',{method:'DELETE',headers:{Authorization:'Bearer '+token},keepalive:true,signal:AbortSignal.timeout(5000)});return result.ok||result.status===401;}catch{return false;}
}
async function probeProfile(){
  const entries=apiEntries(),operation=++profileProbeEpoch;state.profileChecking=true;render();
  let available=false,demo=false,chosen=null;
  for(const base of entries){
    if(operation!==profileProbeEpoch)return;
    try{
      const response=await fetch(base+'/api/health',{signal:AbortSignal.timeout(3000)});
      const result=await response.json();
      if(response.ok&&result.ok===true&&result.service==='chainvote-profile-api'&&['sqlite','d1'].includes(result.storage)&&result.votingAuthority==='smart-contract'){available=true;demo=result.dataScope==='demo';chosen=base;break;}
    }catch{}
  }
  if(operation!==profileProbeEpoch)return;
  state.apiBase=chosen;state.profileDemo=demo;state.profileAvailable=available;state.profileChecking=false;
  state.backend=available?(state.token?'资料服务已连接，已验证当前账户。':'资料服务已连接，可以签名登录。'):'资料服务暂不可用；链上投票可正常使用。';render();
}
async function profileLogin(){
  if(state.profileBusy)return;if(!state.wallet||demo)throw Error('请先连接钱包');
  const account=state.wallet,accountEpoch=walletEpoch,operation=++profileOpEpoch;
  const current=()=>operation===profileOpEpoch&&accountEpoch===walletEpoch&&state.wallet===account;
  state.profileBusy=true;render();let issuedToken='';
  try{
    const challenge=await api('/api/auth/challenge',{method:'POST',body:JSON.stringify({address:account})},'');
    if(!current())return;
    if(!challenge.message.startsWith('ChainVote wallet profile sign-in\nOrigin: '+location.origin+'\nAddress: '+account.toLowerCase()+'\n'))throw Error('资料服务的登录签名来源不匹配');
    const yes=await confirmAction({wallet:session?'extension':'local',title:'签名登录资料服务',rows:[['网站',location.origin],['签名账户',account],['手续费','不产生链上交易，不收取Gas']],details:challenge.message,button:'确认登录签名'});
    if(!yes)return;if(!current())throw Error('账户已锁定或切换');
    const signer=session?await ensureSigner():vault.signer;
    if(!current())return;
    const signature=await signer.signMessage(challenge.message);if(!current())return;
    const result=await api('/api/auth/verify',{method:'POST',body:JSON.stringify({nonce:challenge.nonce,signature})},'');issuedToken=result.token;
    if(!current()){void revokeProfileSession(issuedToken,baseOf());return;}
    const profile=await api('/api/profile',{},issuedToken);if(!current()){void revokeProfileSession(issuedToken,baseOf());return;}
    if(profile.address.toLowerCase()!==account.toLowerCase())throw Error('资料账户与当前钱包不一致');
    drafts.clear('profile-form',renderContext);const old=state.token;state.token=issuedToken;state.profileName=profile.displayName;state.backend='已验证当前账户，资料可以跨设备重新读取。';if(old)void revokeProfileSession(old,baseOf());
  }catch(e){if(issuedToken&&issuedToken!==state.token)void revokeProfileSession(issuedToken,baseOf());throw e;}
  finally{if(current()){state.profileBusy=false;render();}}
}
async function saveProfile(){
  if(state.profileBusy)return;if(!state.wallet||!state.token)throw Error('请先签名登录资料服务');
  const name=$('#display-name').value.trim(),token=state.token,accountEpoch=walletEpoch,operation=++profileOpEpoch;
  state.profileBusy=true;render();
  try{const profile=await api('/api/profile',{method:'PUT',body:JSON.stringify({displayName:name})},token);if(accountEpoch===walletEpoch&&operation===profileOpEpoch&&state.token===token){state.profileName=profile.displayName;drafts.clear('profile-form',renderContext);const input=$('#display-name');if(input)input.value=profile.displayName;state.backend='已保存资料昵称：'+profile.displayName;toast('资料已保存');}}
  catch(e){if(e.status===401&&accountEpoch===walletEpoch&&operation===profileOpEpoch){state.token='';state.profileName='';state.backend='资料登录已过期，请重新签名登录。';}throw e;}
  finally{if(accountEpoch===walletEpoch&&operation===profileOpEpoch){state.profileBusy=false;render();}}
}
async function profileLogout(){
  if(state.profileBusy)return;const token=state.token,base=baseOf(),accountEpoch=walletEpoch,operation=++profileOpEpoch;
  state.token='';roster.reset();state.profileName='';state.profileBusy=true;render();const revoked=token?await revokeProfileSession(token,base):true;
  if(accountEpoch===walletEpoch&&operation===profileOpEpoch){state.profileBusy=false;state.backend=revoked?'已退出资料登录，钱包解锁状态保持不变。':'本机已退出；远端服务暂不可达，会话将在到期后失效。';render();}
}
async function passwordLogin(){
  if(state.walletBusy||state.pending||state.profileBusy||!signupEnabled||session||namedAccount())return;
  const {mode}=auth;
  auth.name=$('#username').value.trim();
  const password=$('#account-password').value;
  if(mode==='register'&&password!==$('#account-repeat').value){
    $('#account-repeat').setCustomValidity('两次输入的密码不一致');
    $('#account-repeat').reportValidity();
    $('#account-repeat').oninput=e=>e.target.setCustomValidity('');
    return;
  }
  const backup=mode==='bind'?localVault.exportBackup():null;
  auth.error='';
  auth.progress=mode==='register'?'正在创建钱包…':'正在验证账号…';
  state.walletBusy=true;
  render();
  const epoch=walletEpoch;
  try{
    const result=await authenticate({mode,name:auth.name,password,backup,api,origin:location.origin,
      progress:value=>{
        auth.progress=value>=1?'正在验证钱包身份…':(mode==='register'?'正在加密钱包 ':'正在解锁钱包 ')+Math.round(100*value)+'%';
        const el=$('#auth-progress');if(el)el.textContent=auth.progress;
      },
      onLock:()=>{
        if(vault===localVault||vault.unlocked)return;
        vault=localVault;
        Object.assign(auth,{mode:'login',name:'',error:'',progress:''});
        syncWallet();render();
      }});
    if(epoch!==walletEpoch||!result.vault.unlocked){
      result.vault.lock();
      void revokeProfileSession(result.token,baseOf());
      throw Error('账户状态已变化，请重新登录');
    }
    localVault.lock();
    vault=result.vault;
    syncWallet();
    Object.assign(state,{token:result.token,profileAvailable:true,backend:'已验证当前账户'});
    Object.assign(auth,{mode:'login',name:'',error:'',progress:''});
    state.walletBusy=false;render();
    const saved=walletEpoch;
    void refreshBalance();
    void api('/api/profile',{},result.token).then(profile=>{
      if(saved===walletEpoch&&state.token===result.token){state.profileName=profile.displayName;render();}
    }).catch(()=>{});
    await refresh(false,{force:true});
    if(saved!==walletEpoch)return;
    resumeSignup();
    toast(mode==='register'?'注册成功，已自动登录':mode==='bind'?'绑定成功，钱包地址保持不变':'登录成功');
    await restoreTransactions();
  }catch(error){
    auth.error=errorText(error);
    if(state.wallet)toast(auth.error,true);
  }finally{state.walletBusy=false;render();}
}
function walletPage(){
  const reminder=signupReturn!==null?`<p class="ballot-access">正在申请${signupReturn?'活动 #'+signupReturn:'校园预报名'}。登录后将返回报名页。</p>`:'';

  const busy=state.walletBusy||state.pending||state.profileBusy;
  const profileHtml=profileMarkup({unified:namedAccount(),unlocked:Boolean(state.wallet),available:state.profileAvailable,checking:state.profileChecking,busy:state.profileBusy,loggedIn:Boolean(state.token),displayName:state.profileName,status:state.backend,demo:state.profileDemo});
  const roles=roleSummaryMarkup(currentAccess());
  if(signupEnabled&&namedAccount()){
    return signedInAccount({name:vault.active.label,address:state.wallet,balance:state.balance,network:net(),busy,roles,
      profile:profileHtml});
  }
  if(signupEnabled&&!session&&auth.mode!=='legacy'&&(!state.wallet||auth.mode==='bind'))
    return accountEntry({...auth,busy,connecting,nativeApp,local:vaultInfo().active,returning:signupReturn!==null,icon});
  if(session)return reminder+connectedWalletMarkup({address:session.address,busy,balance:state.balance,network:net(),demo,profileHtml})+roles;
  const browser=net().chainId===71&&!nativeApp?browserConnectMarkup({busy,connecting,unlocked:vault.unlocked}):'';
  const legacy=signupEnabled?`<section class="row panel"><strong>本机网页账户</strong>
    ${!state.wallet?'<button class="btn secondary" data-mode="login">返回用户名登录</button>':''}
    ${vaultInfo().active?'<button class="btn" data-mode="bind">为当前钱包绑定用户名</button>':''}</section>`:'';
  return reminder+legacy+browser+roles+walletMarkup({profileHtml,official:!policy.maintenance,info:vaultInfo(),unlocked:vault.unlocked,busy,connecting,progress:state.walletProgress,balance:state.balance,network:net().name,currency:net().currency,faucet:net().faucet,local:state.config.network==='local'&&['127.0.0.1','localhost'].includes(location.hostname)});}
function describeRequest(contract,request){
  const p=contract.interface.parseTransaction({data:request.data});if(!p)return '';
  const a=p.args;
  if(p.name==='vote')return '活动 #'+a[0]+'\n你的选择：'+(state.selected?.options[Number(a[1])]??'选项 '+(Number(a[1])+1))+'\n选择将公开上链，投票后不能修改或撤回。';
  if(p.name==='createElection')return '标题：'+a[0]+'\n选项：'+[...a[2]].join('、')+'\n开始：'+date(Number(a[3]))+'\n截止：'+date(Number(a[4]));
  if(p.name==='setEligibility')return '活动 #'+a[0]+'\n'+(a[2]?'添加':'移除')+'以下地址的投票资格：\n'+[...a[1]].join('\n');
  if(p.name==='publishElection')return '发布活动 #'+a[0]+'，合资格地址 '+state.eligibility.addresses.length+' 个。发布后，选项、时间和资格名单均无法修改。';
  if(p.name==='setOrganizer')return (a[1]?'授予':'撤销')+'组织方权限：\n'+a[0];
  return '';
}
async function refreshBalance(){
  const account=activeAddress();if(!account)return;
  try{
    if(!state.walletProvider){state.walletProvider=new ManagedRpcProvider(state.config.rpc||net().rpc,undefined,{cacheTimeout:-1});state.walletProvider.pollingInterval=1000;}
    const provider=state.walletProvider,network=net().chainId;await checkNetwork(provider,network);
    if(Number((await provider.getNetwork()).chainId)!==network)throw Error('RPC 网络不匹配');
    const balance=await provider.getBalance(account);
    if(provider!==state.walletProvider||activeAddress()!==account)return;
    state.balance=formatEther(balance);
    const el=$('#wallet-balance');if(el)el.textContent=state.balance+' '+net().currency;
  }catch(e){const el=$('#wallet-balance');if(el)el.textContent='读取失败：'+errorText(e);}
}
function disconnectBrowser(){
  unwatch?.();
  unwatch=null;
  session=null;
  syncWallet();
  render();
  toast('已断开本页钱包连接。要继续使用，请重新连接钱包。');
}
async function connectBrowser(login=false){
  if(state.pending||state.walletBusy||state.batching||session||net().chainId!==71)return;
  connecting=true;
  state.walletBusy=true;
  render();
  try{
    const connected=await connectBrowserWallet(window.ethereum);
    let token;
    if(login){
      const signer=walletSigner(connected,null,()=>!session&&state.walletBusy);
      token=await signInWallet(signer,api,location.origin);
      const [chain,accounts]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>connected.wallet.request({method})));
      if(Number(chain)!==connected.chainId||accounts[0]?.toLowerCase()!==connected.address.toLowerCase()){
        void revokeProfileSession(token,baseOf());
        throw Error('钱包已切换，请重新登录');
      }
    }
    vault.lock();
    session=connected;
    unwatch=watchWallet(session,disconnectBrowser);
    syncWallet();
    if(token)Object.assign(state,{token,profileAvailable:true,backend:'已通过 MetaMask 登录'});
    render();
    await refresh(false,{force:true});
    if(session===connected)toast('浏览器钱包已连接，交易请在钱包中确认');
  }finally{
    state.walletBusy=false;
    connecting=false;
    render();
    void refreshBalance();
  }
  resumeSignup();
  await restoreTransactions();
}
async function runVaultTask(action){
  if(state.walletBusy||state.pending)return;
  state.walletBusy=true;state.walletProgress=0;render();
  try{
    await action(value=>{state.walletProgress=Math.round(value*100);const el=$('#wallet-progress');if(el)el.textContent='正在加密或解密账户，请稍候… '+state.walletProgress+'%';});
    syncWallet();await refresh();toast(vault.unlocked?'账户已解锁，签名前会显示确认窗口':'加密账户已导入，请使用原密码解锁');
  }finally{state.walletBusy=false;render();resumeSignup();await refreshBalance();}
}
function bindWallet(){
  app.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>authMode(b.dataset.mode));
  if($('#account-form'))$('#account-form').onsubmit=safe(passwordLogin);
  listen('#account-logout','click',()=>{if(namedAccount()&&!state.walletBusy&&!state.pending){vault.lock();toast('已退出登录，钱包已锁定');}});
  listen('#connect-browser','click',safe(()=>connectBrowser(Boolean($('#account-form')))));
  listen('#disconnect-browser','click',disconnectBrowser);
  if(demo)document.querySelectorAll('[data-member]').forEach(button=>button.onclick=safe(async()=>{
    if(state.pending||state.walletBusy||state.batching)return;
    const index=Number(button.dataset.member);
    if(state.wallet===demo.members[index].address)return;
    selectMember(index);
    render();
    await refresh(false,{force:true});
    if(state.page==='wallet')void refreshBalance();
    if(state.page==='receipts')void loadReceipts();
    await restoreTransactions();
  }));
  listen('#create-wallet-form','submit',safe(async()=>{
    const label=$('#account-label').value.trim(),password=$('#new-wallet-password').value,repeat=$('#repeat-wallet-password').value;
    if(password!==repeat)throw Error('两次输入的密码不一致');
    await runVaultTask(progress=>vault.create(label,password,progress));
  }));
  listen('#unlock-form','submit',safe(async()=>{const password=$('#unlock-password').value;await runVaultTask(progress=>vault.unlock(password,progress));}));
  listen('#wallet-select','change',safe(async e=>{
    if(state.pending||state.walletBusy)return;
    const address=e.target.value;state.walletBusy=true;
    try{vault.select(address);syncWallet();await refresh(false,{force:true});}
    finally{state.walletBusy=false;render();await refreshBalance();}
  }));
  listen('#lock-account','click',()=>{if(state.pending||state.walletBusy)return;vault.lock();syncWallet();render();toast('账户已锁定');});
  listen('#export-account','click',safe(async()=>{const a=vault.active;download('chainvote-wallet-'+a.address+'.json',vault.exportBackup());if(!androidApp){vault.markBackedUp();render();toast('已发起加密备份下载，请确认文件保存成功');}}));
  listen('#import-wallet-form','submit',safe(async()=>{const file=$('#wallet-backup-file').files[0];if(!file)throw Error('请选择备份文件');if(file.size>131072)throw Error('钱包备份不能超过 128 KB');const text=await file.text();await runVaultTask(()=>vault.importBackup(text));}));
  listen('#copy-account','click',safe(async()=>{await navigator.clipboard.writeText(activeAddress());toast('公开账户地址已复制');}));
  listen('#wallet-balance-refresh','click',refreshBalance);
  listen('#local-fund','click',safe(async()=>{
    if(state.config.network!=='local'||!['127.0.0.1','localhost'].includes(location.hostname))throw Error('仅支持本机测试链');
    const address=vault.active?.address;if(!address)throw Error('请先创建账户');
    const response=await fetch('/api/local/fund',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address}),signal:AbortSignal.timeout(20000)});
    const result=await response.json();if(!response.ok)throw Error(result.error||'领取失败');
    await refreshBalance();toast('1 ETH 本地测试币已到账，仅用于本地开发');
  }));
}

async function init(){if(demo)selectMember(0);else syncWallet();render();try{if(policy.maintenance&&!state.config.address&&!params.has('contract')){try{const d=await fetch('/deployment.'+state.config.network+'.json').then(r=>r.json());if(isAddress(d.address||'')&&d.chainId===net().chainId)state.config={...state.config,address:d.address};}catch{}}
    if(signupEnabled&&params.get('apply')==='1'&&!params.has('election'))navigate('signup');
    else if(signupEnabled&&['register','login'].includes(params.get('account')))navigate('wallet');
    await loadConnection();render();
    // The profile probe can stall on an unreachable entry; never let it hold
    // back the first paint of on-chain data.
    if(!demo)void probeProfile().catch(()=>{});
    void restoreTransactions().catch(()=>{});
    if(params.has('election')&&state.contract)await openElection(Number(params.get('election')));
  }catch(e){state.error=errorText(e);render();}}
setInterval(()=>{
  if(document.hidden||backgroundBusy||state.pending||state.walletBusy||state.loading||state.scanning||state.batching||!['home','detail','organizer','admin','participation','wallet','settings','maintenance','signup'].includes(state.page))return;
  backgroundBusy=true;refresh(false,{quiet:true}).finally(()=>{backgroundBusy=false;});
},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!state.pending&&!state.walletBusy&&!state.loading&&['home','detail','organizer','admin','participation','wallet','settings','maintenance','signup'].includes(state.page))refresh(false,{quiet:true});});
init();
