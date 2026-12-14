import qrCode from 'qrcode-generator';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statuses={pending:'待审核',approved:'审核通过',rejected:'未通过'};
export const route=(id,review)=>'/api/roster?resource=applications&electionId='+id+'&view='+(review?'review':'mine');
export function registrationLink(origin,id){
  const url=new URL('/',origin);
  url.searchParams.set('apply','1');
  if(id)url.searchParams.set('election',String(id));
  return url.href;
}
export function qrImage(link){
  const code=qrCode(0,'M');
  code.addData(link);
  code.make();
  return code.createDataURL(10,40);
}
export function validateApproval(person,data){
  const fresh=data.applications.find(p=>p.address===person.address);
  if(!data.open||fresh?.status!=='approved'||fresh.version!==person.version||fresh.election!==person.election)
    throw Error('名单已关闭或报名信息有变，请刷新后重新核对');
}

export class Applications {
  constructor(actions){Object.assign(this,actions);this.reset();}
  reset(){
    this.seq=(this.seq||0)+1;
    this.scope=null;this.data=null;this.error='';this.busy=false;this.offset=0;this.form={};
  }
  current(c){
    const next=this.context();
    return next&&c.id===next.id&&c.token===next.token&&c.account===next.account&&c.review===next.review;
  }
  sync(){
    const c=this.context();
    if(!this.scope||!this.current(this.scope)){
      this.reset();this.scope=c;
    }
    return c;
  }
  loadWhenReady(){
    const c=this.sync();
    if(!c?.token||c.pending||this.busy||this.data||this.error||this.queued===this.seq)return;
    const seq=this.seq;
    this.queued=seq;
    queueMicrotask(()=>{
      if(seq!==this.seq)return;
      this.queued=null;
      if(this.current(c)&&!this.data&&!this.error&&!this.busy)void this.run();
    });
  }
  async run(job){
    const c=this.sync();
    if(!c||!c.token||this.busy||c.pending)return;
    const seq=++this.seq;
    const ok=()=>this.seq===seq&&this.current(c);
    this.busy=true;this.error='';this.render();
    try{
      if(job)await job(c,ok);
      if(!ok())return;
      const data=await this.api(route(c.id,c.review),{},c.token);
      if(!ok())return;
      if(data.election!==c.id)throw Error('报名活动编号不匹配');
      this.data=data;
      if(c.review&&this.offset>=data.applications.length)this.offset=0;
    }catch(e){
      if(ok()){this.error=e.message;this.data=null;}
      else if(e.status===401)this.toast('登录已过期，请重新签名',true);
    }finally{
      if(this.seq===seq){this.busy=false;this.render();}
    }
  }
  post(body,withdrawId){
    return this.run(async(c,ok)=>{
      await this.api(route(withdrawId??c.id,c.review),{method:'POST',body:JSON.stringify(body)},c.token);
      if(!ok())return;
      this.form={};
      this.toast(({apply:'申请已提交，请等待审核',withdraw:'报名资料已删除',approve:'审核通过，登记到活动后才有投票资格',reject:'已退回申请'})[body.action]);
    });
  }
  async register(person){
    return this.run(async(c,ok)=>{
      const validate=async()=>{
        if(!ok())throw Error('活动或账户已切换');
        const fresh=await this.api(route(c.id,true),{},c.token);
        if(!ok())throw Error('请重新打开本场审核');
        validateApproval(person,fresh);
      };
      await this.grant(person.address,c.id,validate);
    });
  }
  markup(){
    const c=this.sync();
    if(!c)return '';
    const link=registrationLink(location.origin,c.id);
    if(this.link!==link){this.link=link;this.image=qrImage(link);}
    const disabled=this.busy||c.pending?'disabled':'';
    const code=`<aside class="signup-qr"><img width="156" height="156" src="${this.image}" alt="${c.id?'本场报名':'校园预报名'}二维码">
      <strong>${c.id?'扫码报名本场活动':'扫码预报名'}</strong>
      <div class="row"><a download="ChainVote-${c.id||'campus'}.gif" href="${this.image}">下载二维码</a>
      <button id="copy-signup">复制链接</button></div></aside>`;
    const title=c.review?(c.id?'本场资格审核':'预报名审核'):(c.id?'申请本场投票资格':'校园投票预报名');
    const intro=c.id?'活动发布或到达开始时间后停止报名。通过审核后，创建者还需在链上登记资格。':
      '预报名由平台管理员审核，可用于管理员创建的活动。其他组织方的活动请扫描该场专属码。';
    let content;
    if(!c.account)content=`<p class="muted">使用用户名和密码登录后填写报名资料。首次注册会自动创建钱包，也可使用 MetaMask。</p>
       <button class="btn" id="signup-wallet">登录 / 注册</button>`;
    else if(!c.token)content=`<p class="mono">${esc(c.account)}</p><p class="muted">签名验证钱包归属，不产生交易或手续费。</p>
       <button class="btn" id="signup-login" ${disabled}>${c.pending?'处理中…':c.review?'签名进入审核':'签名进入报名'}</button>`;
    else content=`<div class="row spread"><span class="mono">${esc(c.account)}</span>
       <button class="btn small secondary" id="signup-reload" ${disabled}>${this.busy?'处理中…':c.review?'刷新申请':'刷新状态'}</button></div>
       ${this.error?`<p class="error-text" role="alert">${esc(this.error)}</p>`:''}
       ${this.data?(c.review?this.review(c,disabled):this.mine(c,disabled)):''}`;
    return `<section class="panel signup-panel" id="signup-panel">
      <div class="signup-head"><div><h2>${title}</h2><p class="muted">${intro}</p>${content}</div>${code}</div>
      ${c.review&&this.data?this.table(c,disabled):''}
      ${this.data?.history?.length?`<h3>我的活动报名资料</h3>
      <p class="muted">删除报名资料不会撤销已登记的链上资格。</p>
      <div class="signup-list">${this.data.history.map((p,i)=>`<article><strong>活动 #${p.election}</strong>
      <div class="row"><button class="btn small secondary" data-election="${p.election}" ${disabled}>查看活动</button>
      <button class="btn small ghost" data-withdraw="${i}" ${disabled}>删除报名资料</button></div></article>`).join('')}</div>`:''}</section>`;
  }
  mine(c,disabled){
    const {application:p,open,eligible}=this.data;
    const status=(eligible||c.eligible)?'已登记上链':p?statuses[p.status]:'';
    const detail=eligible||c.eligible?'已获得本场资格，请在投票时间内提交选票。':
      p?.status==='approved'?(c.id?'等待组织方登记上链。':'等待管理员将地址登记到具体活动，可在“我的参与”查看已发布活动的资格。'):
      p?.status==='rejected'?(p.note||'请核对资料后重新申请。'):'';
    const summary=`${status?`<p class="ballot-access" role="status">${status}　${esc(detail)}</p>`:''}
      ${p?`<p class="muted">${esc(p.name)} · ${esc(p.className||'未填班级')} <button id="withdraw-application" class="btn small ghost" ${disabled}>撤回并删除资料</button></p>`:''}`;
    if(!open||eligible||c.eligible||(p&&p.status!=='rejected'))return summary;
    return summary+`<form id="application-form">
      <div class="form-grid"><div class="field"><label for="applicant">姓名或约定称呼</label>
      <input id="applicant" required maxlength="40" autocomplete="off" value="${esc(this.form.name??p?.name)}" ${disabled}></div>
      <div class="field"><label for="applicant-class">班级或分组（选填）</label>
      <input id="applicant-class" maxlength="60" autocomplete="off" value="${esc(this.form.className??p?.className)}" ${disabled}></div></div>
      <label class="checkline"><input id="application-consent" type="checkbox" required ${this.form.consent?'checked':''} ${disabled}>
      我同意将称呼、班级和钱包地址保存在平台数据库，供${c.id?'本场创建者':'平台管理员'}审核。姓名和班级不上链，登记后的地址及选票公开。</label>
      <p class="muted">请勿填写证件号码、密码、私钥或助记词。</p>
      <button class="btn" ${disabled}>${p?'修改并重新申请':'提交申请'}</button></form>`;
  }
  review(c){
    const rows=this.data.applications;
    return `<p class="muted">共 ${rows.length} 人，待审核 ${rows.filter(p=>p.status==='pending').length} 人。请先核实身份，每人只登记一个地址。
      ${c.id?'审核后点“登记上链”，确认钱包交易，再锁定规则并发布。':'通过后，可在你创建的活动草稿中登记这些地址。'}</p>`;
  }
  table(c,disabled){
    const rows=this.data.applications;
    const disabledWrite=disabled||(!this.data.open?'disabled':'');
    return `<div class="signup-list">${rows.slice(this.offset,this.offset+10).map((p,i)=>{
      const registered=c.members?.some(a=>a.toLowerCase()===p.address);
      const action=(key,label)=>`<button class="btn small ${key==='reject'?'secondary':''}" data-review="${key}" data-index="${this.offset+i}" ${disabledWrite}>${label}</button>`;
      return `<article><div><strong>${esc(p.name)}</strong>　${esc(p.className)}
        <div class="mono">${esc(p.address)}</div>${p.note?`<small>${esc(p.note)}</small>`:''}</div>
        <div class="row"><span>${registered?'已登记上链':statuses[p.status]}${!p.election&&c.id?' · 预报名':''}</span>
        ${registered?'':p.status==='pending'?action('approve','通过')+action('reject','退回'):
        p.status==='approved'&&c.id?action('grant','登记上链'):''}</div></article>`;
    }).join('')}</div>${rows.length>10?`<div class="row"><button id="previous-apps" class="btn secondary" ${this.offset?disabled:'disabled'}>上一页</button>
    ${1+this.offset/10} / ${Math.ceil(rows.length/10)}<button id="next-apps" class="btn secondary" ${this.offset+10<rows.length?disabled:'disabled'}>下一页</button></div>`:''}`;
  }
  bind(root,safe){
    const panel=root.querySelector('#signup-panel');
    if(!panel)return;
    const on=(selector,fn,event='click')=>{
      const el=panel.querySelector(selector);
      if(el)el.addEventListener(event,safe(fn));
    };
    on('#signup-wallet',this.wallet);
    on('#signup-login',async()=>{
      const before=this.context();
      await this.login();
      const after=this.context();
      if(after?.token&&after.account===before.account&&after.id===before.id)await this.run();
    });
    on('#signup-reload',()=>this.run());
    on('#copy-signup',async()=>{
      try{await navigator.clipboard.writeText(this.link);this.toast('已复制报名链接');}
      catch{this.toast(this.link);}
    });
    const values=()=>({
      name:panel.querySelector('#applicant').value.trim(),className:panel.querySelector('#applicant-class').value.trim(),
      consent:panel.querySelector('#application-consent').checked
    });
    panel.querySelector('#application-form')?.addEventListener('input',()=>{this.form=values();});
    on('#application-form',()=>this.post({action:'apply',...values(),version:this.data.application?.version}),'submit');
    on('#withdraw-application',()=>{
      if(window.confirm('确认删除报名资料？已登记到区块链的投票资格不会随之撤销。'))return this.post({action:'withdraw',version:this.data.application.version});
    });
    for(const button of panel.querySelectorAll('[data-withdraw]'))button.onclick=safe(()=>{
      const p=this.data.history[Number(button.dataset.withdraw)];
      if(window.confirm('确认删除活动 #'+p.election+' 的报名资料？'))return this.post({action:'withdraw',version:p.version},p.election);
    });
    for(const button of panel.querySelectorAll('[data-review]'))button.onclick=safe(()=>{
      const p=this.data.applications[Number(button.dataset.index)],action=button.dataset.review;
      if(action==='grant')return this.register(p);
      const note=action==='reject'?window.prompt('退回 '+p.name+' 的申请，填写原因（选填，最多 100 字）',''):'';
      if(note===null||action==='approve'&&!window.confirm('确认通过 '+p.name+' 的申请？请核对地址：\n'+p.address))return;
      return this.post({action,address:p.address,version:p.version,note});
    });
    on('#previous-apps',()=>{this.offset-=10;this.render();});
    on('#next-apps',()=>{this.offset+=10;this.render();});
  }
}
