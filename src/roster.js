import {getAddress} from 'ethers';
import {confirmAction} from './confirm-dialog.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const same=(a,b)=>Boolean(a&&b&&a.toLowerCase()===b.toLowerCase());
export const rosterScope=c=>[c.owner?.toLowerCase(),c.chainId,c.contract?.toLowerCase()].join(':');
const unchanged=(a,b)=>a&&b&&a.id===b.id&&a.version===b.version&&same(a.address,b.address)&&a.name===b.name&&a.group===b.group;

export class RosterSelection {
  choices=new Map();
  selected(key){return this.choices.get(String(key))||new Map();}
  choose(key,people,checked){
    const selected=new Map(this.selected(key));
    for(const p of people){if(checked)selected.set(p.id,{...p});else selected.delete(p.id);}
    this.choices.set(String(key),selected);
  }
  clear(key){this.choices.delete(String(key));}
  reconcile(people){
    const live=new Map(people.map(p=>[p.id,p]));let removed=0;
    for(const selected of this.choices.values())for(const [id,p] of selected)if(!unchanged(p,live.get(id))){selected.delete(id);removed++;}
    return removed;
  }
  validate(key,people){
    const live=new Map(people.map(p=>[p.id,p])),selected=[...this.selected(key).values()];
    if(!selected.length)throw Error('请先勾选本场参与人员');
    if(selected.some(p=>!unchanged(p,live.get(p.id))))throw Error('所选人员资料已变化，请刷新名册并重新勾选');
    return selected.map(p=>({...p}));
  }
}

export function filterPeople(people,query='',group=''){
  const search=query.trim().toLocaleLowerCase();
  return people.filter(p=>(!group||p.group===group)&&(!search||[p.name,p.address,p.group].some(v=>v.toLocaleLowerCase().includes(search))));
}

// Names stay in memory and the authenticated host database, never in localStorage or on chain.
export class RosterController {
  constructor({context,api,render,toast,login,submit}){
    Object.assign(this,{context,api,render,toast,login,submit});this.reset();
  }
  reset(){this.scope='';this.people=[];this.loaded=false;this.busy=false;this.error='';this.query='';this.group='';this.editing=null;this.form=null;this.selections=new RosterSelection();this.job=(this.job||0)+1;}
  sync(){const scope=rosterScope(this.context());if(scope!==this.scope){this.reset();this.scope=scope;}}
  current(c){const next=this.context();return rosterScope(next)===rosterScope(c)&&next.token===c.token&&next.owner===c.owner;}
  acceptPeople(people){
    const removed=this.selections.reconcile(people);this.people=people;this.loaded=true;
    if(this.group&&!people.some(p=>p.group===this.group))this.group='';
    return removed;
  }
  path(id,c=this.context()){
    const query=new URLSearchParams();if(c.electionId)query.set('electionId',c.electionId);
    return '/api/roster'+(id?'/'+id:'')+(query.size?'?'+query:'');
  }
  async fetchPeople(c){
    const result=await this.api(this.path('',c),{},c.token);
    if(!same(result.owner,c.owner)||result.authority?.chainId!==c.chainId||!same(result.authority?.contract,c.contract))throw Error('名册服务与当前投票系统不一致，请使用对应的后端');
    return result.people;
  }
  async load(){
    this.sync();const c=this.context();if(this.busy||!c.token)return;
    const job=++this.job;this.busy=true;this.error='';this.render();
    try{
      const people=await this.fetchPeople(c);if(!this.current(c)||job!==this.job)return;
      const removed=this.acceptPeople(people);
      if(this.editing&&!people.some(p=>unchanged(p,this.editing)))this.editing=null;
      if(removed)this.toast('部分人员资料已变更，已清除对应勾选，请重新核对');
    }catch(error){if(this.current(c)&&job===this.job){this.error=error.message;this.loaded=false;this.people=[];}}
    finally{if(this.current(c)&&job===this.job){this.busy=false;this.render();}}
  }
  async save(body,id){
    const c=this.context(),job=++this.job;this.busy=true;this.error='';this.render();
    try{
      await this.api(this.path(id,c),{method:id?'PUT':'POST',body:JSON.stringify(body)},c.token);
      if(!this.current(c)||job!==this.job)return;
      this.editing=null;this.form=null;this.render();document.querySelector('#roster-person-form')?.reset();
      const people=await this.fetchPeople(c);if(!this.current(c)||job!==this.job)return;
      this.acceptPeople(people);this.toast(id?'人员资料已更新；既有活动资格保持原样':'人员已加入名册，可在多场活动中勾选');
    }catch(error){if(this.current(c)&&job===this.job)this.error=error.message;}
    finally{if(this.current(c)&&job===this.job){this.busy=false;this.render();}}
  }
  async remove(person){
    const c=this.context();
    const yes=await confirmAction({title:'从人员名册删除',rows:[['姓名',person.name],['钱包地址',person.address]],details:'只删除名册资料，不撤销任何活动已登记的链上资格。',button:'删除人员'});
    if(!yes||!this.current(c)||this.busy)return;
    const job=++this.job;this.busy=true;this.render();
    try{
      const path=this.path(person.id,c);
      await this.api(path+(path.includes('?')?'&':'?')+'version='+person.version,{method:'DELETE'},c.token);
      if(!this.current(c)||job!==this.job)return;
      this.acceptPeople(this.people.filter(p=>p.id!==person.id));if(this.editing?.id===person.id){this.editing=null;this.form=null;}
      this.toast('已删除名册资料，链上资格未改变');
    }catch(error){if(this.current(c)&&job===this.job)this.error=error.message;}
    finally{if(this.current(c)&&job===this.job){this.busy=false;this.render();}}
  }
  async apply(allowed){
    if(this.busy)return;const c=this.context(),key=c.electionId;
    if(!c.canSelect||!key||c.page!=='detail')throw Error('只有本场创建者可在发布前登记资格');
    this.busy=true;this.error='';this.render();
    let chosen;
    try{
      const people=await this.fetchPeople(c);if(!this.current(c)||this.context().electionId!==key||this.context().page!=='detail')throw Error('账户或活动已切换，请重新核对');
      chosen=this.selections.validate(key,people);this.people=people;this.loaded=true;
      const yes=await confirmAction({title:allowed?'核对勾选人员并登记资格':'移除勾选人员的资格',rows:[['活动编号','#'+key],['人数',String(chosen.length)]],details:chosen.map(p=>`${p.name}${p.group?'（'+p.group+'）':''}\n${p.address}`).join('\n\n'),button:allowed?'继续登记':'继续移除'});
      if(!yes)return;
      if(!this.current(c)||this.context().electionId!==key||this.context().page!=='detail'||!this.context().canSelect)throw Error('账户、活动或权限已变化');
      // Revalidate after the review dialog, before the first on-chain transaction.
      this.selections.validate(key,await this.fetchPeople(c));
      if(!this.current(c)||this.context().electionId!==key||this.context().page!=='detail')throw Error('账户或活动已切换');
      await this.submit(chosen.map(p=>getAddress(p.address)),allowed,key);
    }catch(error){if(this.current(c))this.error=error.message;throw error;}
    finally{if(this.current(c)){this.busy=false;this.render();}}
  }
  markup({picker=false,chainAddresses=null,chainBusy=false}={}){
    this.sync();const c=this.context();if(!c.canManage)return '';
    const disabled=this.busy||c.pending,selected=this.selections.selected(c.electionId),people=filterPeople(this.people,this.query,this.group);
    const known=chainAddresses===null?null:new Set(chainAddresses.map(a=>a.toLowerCase()));
    const groups=[...new Set(this.people.map(p=>p.group).filter(Boolean))].sort();
    const editing=this.editing,form=this.form||editing;
    return `<section class="panel roster-panel" aria-labelledby="roster-heading"><div class="row spread"><h2 id="roster-heading">${picker?'从人员名册选择投票人员':'人员名册'}</h2>${picker?'<button class="btn small ghost" data-page="roster">维护人员资料</button>':''}</div>
      <p class="muted">名册按当前管理账户独立保存，姓名由管理者核实。加入名册不会自动授予投票资格；姓名和分组不上链。</p>
      ${!c.available?'<p class="error-text">资料服务未连接，名册暂不可用；仍可通过下方地址输入登记资格。</p><button class="btn secondary" id="profile-refresh">重新检测资料服务</button>':!c.token?'<p class="muted">先用当前钱包签名登录资料服务，再读取自己的名册。</p><button class="btn secondary" id="roster-login">签名登录并读取名册</button>':`<div class="row"><button class="btn small secondary" id="roster-refresh" ${disabled?'disabled':''}>${this.busy?'正在处理…':'刷新名册'}</button><span class="muted">${this.loaded?'共 '+this.people.length+' 人':'尚未读取名册'}</span></div>
      ${this.loaded?`<div class="roster-filters"><div class="field"><label for="roster-search">搜索姓名、地址或分组</label><input id="roster-search" value="${esc(this.query)}" placeholder="输入姓名或地址" ${disabled?'disabled':''}/></div><div class="field"><label for="roster-group">分组</label><select id="roster-group" ${disabled?'disabled':''}><option value="">全部分组</option>${groups.map(g=>`<option ${this.group===g?'selected':''} value="${esc(g)}">${esc(g)}</option>`).join('')}</select></div></div>
      ${picker?`<div class="row roster-actions"><button id="roster-select-visible" class="btn small secondary" ${disabled||!people.length?'disabled':''}>勾选当前筛选结果</button><button id="roster-clear-selection" class="btn small ghost" ${disabled?'disabled':''}>清空本次勾选</button><span role="status" class="muted">已勾选 ${selected.size} 人 · 当前筛选 ${people.length} 人</span></div>`:''}
      <div class="table-wrap roster-table"><table><thead><tr>${picker?'<th>选择</th>':''}<th>姓名</th><th>分组</th><th>钱包地址</th><th>${picker?'本场链上资格':'操作'}</th></tr></thead><tbody>${people.map(p=>`<tr>${picker?`<td><input type="checkbox" data-roster-choice="${p.id}" aria-label="选择${esc(p.name)} ${esc(p.address)}" ${selected.has(p.id)?'checked':''} ${disabled?'disabled':''}/></td>`:''}<td class="roster-name">${esc(p.name)}</td><td>${esc(p.group||'—')}</td><td class="mono roster-address">${esc(p.address)}</td><td>${picker?(known===null?'尚未核对':known.has(p.address.toLowerCase())?'<span class="success-text">已登记</span>':'未登记'):`<div class="row"><button class="btn small ghost" data-roster-edit="${p.id}" ${disabled?'disabled':''}>编辑</button><button class="btn small ghost danger-btn" data-roster-delete="${p.id}" ${disabled?'disabled':''}>删除</button></div>`}</td></tr>`).join('')||`<tr><td colspan="5">${this.people.length?'没有匹配人员，请调整筛选':'名册暂无人员，请先维护人员资料'}</td></tr>`}</tbody></table></div>
      ${picker?`<p class="muted">勾选只是本次操作的选择，尚未登记上链。取消勾选不会撤销已登记资格；需要撤销时请勾选人员并点击“移除资格”。名册资料修改也不会改变既有活动。</p><div class="row"><button class="btn secondary" id="roster-register" ${disabled||!selected.size?'disabled':''}>为勾选人员登记资格</button><button class="btn ghost danger-btn" id="roster-revoke" ${disabled||!selected.size?'disabled':''}>移除勾选人员资格</button><button class="btn small ghost" id="roster-check-chain" ${disabled||chainBusy?'disabled':''}>${chainBusy?'正在核对…':'核对链上资格'}</button></div>`:''}`:''}
      ${!picker?`<h3>${editing?'编辑人员':'添加人员'}</h3><form id="roster-person-form"><div class="form-grid"><div class="field"><label for="roster-name">姓名</label><input id="roster-name" required maxlength="40" value="${esc(form?.name||'')}" ${disabled?'disabled':''}/></div><div class="field"><label for="roster-person-group">班级／分组（可选）</label><input id="roster-person-group" maxlength="60" value="${esc(form?.group||'')}" ${disabled?'disabled':''}/></div></div><div class="field"><label for="roster-address">钱包地址</label><input id="roster-address" required value="${esc(form?.address||'')}" placeholder="0x…" ${disabled?'disabled':''}/><small>请核实此人与钱包地址的对应关系。姓名允许重复，同一名册的地址不能重复。</small></div><div class="row"><button class="btn" ${disabled?'disabled':''}>${editing?'保存人员修改':'添加到人员名册'}</button>${editing?'<button type="button" id="roster-cancel-edit" class="btn ghost">取消编辑</button>':''}</div></form>`:''}`}
      ${this.error?`<p class="error-text" role="alert">${esc(this.error)}</p>`:''}</section>`;
  }
  bind(root,safe,checkChain){
    const on=(selector,event,fn)=>root.querySelector(selector)?.addEventListener(event,safe(fn));
    on('#roster-login','click',async()=>{await this.login();if(this.context().token)await this.load();});
    on('#roster-refresh','click',()=>this.load());
    on('#roster-search','input',e=>{this.query=e.target.value;this.render();});
    on('#roster-group','change',e=>{this.group=e.target.value;this.render();});
    on('#roster-select-visible','click',()=>{this.selections.choose(this.context().electionId,filterPeople(this.people,this.query,this.group),true);this.render();});
    on('#roster-clear-selection','click',()=>{this.selections.clear(this.context().electionId);this.render();});
    root.querySelectorAll('[data-roster-choice]').forEach(el=>el.onchange=()=>{if(this.busy||this.context().pending)return;this.selections.choose(this.context().electionId,this.people.filter(p=>p.id===el.dataset.rosterChoice),el.checked);this.render();});
    root.querySelectorAll('[data-roster-edit]').forEach(el=>el.onclick=()=>{this.editing={...this.people.find(p=>p.id===el.dataset.rosterEdit)};this.form=null;this.render();root.querySelector('#roster-name')?.focus();});
    root.querySelectorAll('[data-roster-delete]').forEach(el=>el.onclick=safe(()=>this.remove(this.people.find(p=>p.id===el.dataset.rosterDelete))));
    on('#roster-cancel-edit','click',()=>{this.editing=null;this.form=null;root.querySelector('#roster-person-form')?.reset();this.render();});
    for(const [selector,key] of [['#roster-name','name'],['#roster-person-group','group'],['#roster-address','address']])on(selector,'input',e=>{this.form={name:'',group:'',address:'',...(this.form||this.editing),[key]:e.target.value};});
    on('#roster-person-form','submit',()=>this.save({name:root.querySelector('#roster-name').value,group:root.querySelector('#roster-person-group').value,address:root.querySelector('#roster-address').value,...(this.editing?{version:this.editing.version}:{})},this.editing?.id));
    on('#roster-register','click',()=>this.apply(true));on('#roster-revoke','click',()=>this.apply(false));on('#roster-check-chain','click',checkChain);
  }
}
