import {ballotAccess} from './access.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function navigationItems(access,maintenance=false,demo=false,signup=false){
  const items=[['home','grid','投票广场']];
  if(signup)items.push(['signup','users',access.admin?'预报名审核':'自助报名']);
  if(access.authenticated)items.push(['participation','ballot','我的参与'],['receipts','ballot','我的选票']);
  items.push(['wallet','wallet',signup&&!access.authenticated?'登录 / 注册':'我的账户']);
  if(access.canManage)items.push(['organizer','users',access.organizer?'组织方工作台':'我的活动管理']);
  if(!demo&&access.canManage)items.push(['roster','users','人员名册']);
  if(access.admin)items.push(['admin','shield','管理员中心']);
  items.push(['audit','shield','公开核验'],['settings','settings','系统信息']);
  if(!demo&&(access.admin||maintenance))items.push(['maintenance','settings',maintenance?'开发维护环境':'系统维护']);
  items.push(['help','book','使用指南']);return items;
}

export function canVisit(page,access,maintenance=false){
  if(page==='roster')return access.canManage;
  if(page==='admin')return access.admin;
  if(page==='maintenance')return maintenance||access.admin;
  if(['participation','organizer'].includes(page))return access.authenticated;
  return ['home','signup','wallet','receipts','detail','audit','settings','help'].includes(page);
}

export function adminMarkup({access,pending,lookup,history,historyBusy},{heading,txPanel,txLink}){
  if(!access.admin)return '';
  return `${heading('管理员中心','授予或撤销组织方权限。每场投票的资格由该场创建者在发布前管理。')}${txPanel()}
  <section class="panel"><h2>组织方权限管理</h2><p class="muted">系统管理员可以授权其他账户创建活动。撤销后不能新建活动；原创建者仍可管理自己的未发布草稿。管理员不能改动他人的名单、已发布规则或选票。</p>
  <form id="grant-form"><div class="field"><label for="organizer-address">组织方钱包地址</label><input id="organizer-address" placeholder="0x…" required/></div><div class="row"><button class="btn secondary" ${pending?'disabled':''}>授予组织方权限</button><button type="button" class="btn ghost danger-btn" id="revoke" ${pending?'disabled':''}>撤销组织方权限</button><button type="button" class="btn ghost" id="organizer-lookup" ${pending?'disabled':''}>查询当前权限</button></div></form>
  <p id="organizer-status" role="status" class="muted">${lookup?`${esc(lookup.address)}：${lookup.allowed?'已获得组织方权限':'没有组织方权限'}`:'输入公开钱包地址，可以先查询再授权。'}</p></section>
  <section class="panel"><div class="row spread"><h2>链上授权记录</h2><button class="btn secondary" id="load-role-history" ${pending||historyBusy?'disabled':''}>${historyBusy?'正在读取授权记录…':'读取授权记录'}</button></div><p class="muted">记录来自当前合约的授权事件，展示最近50条。</p>${history?`<div class="table-wrap"><table><thead><tr><th>账户</th><th>操作</th><th>区块</th><th>交易</th></tr></thead><tbody>${history.slice(-50).reverse().map(r=>`<tr><td class="mono">${esc(r.address)}</td><td>${r.allowed?'授予组织方':'撤销组织方'}</td><td>#${r.block}</td><td>${txLink(r.hash)}</td></tr>`).join('')}</tbody></table></div>`:''}</section>`;
}

export function systemMarkup({config,network,connected,maintenance,demo},{heading}){
  return `${heading(demo?'本机演示系统':maintenance?'当前测试系统':'正式投票系统','此处可以核对系统身份。投票资格、规则和票数以链上记录为准。')}
  <section class="panel"><h2>系统身份</h2><dl class="definition"><dt>系统状态</dt><dd>${demo?'本机隔离演示':maintenance?'独立开发维护环境':'固定正式系统'}</dd><dt>网络</dt><dd>${esc(network.name)}</dd><dt>网络 ID</dt><dd>${network.chainId}</dd><dt>合约地址</dt><dd class="mono">${esc(config.address||'尚未配置')}</dd><dt>公开读取节点</dt><dd class="mono">${esc(config.rpc)}</dd><dt>连接校验</dt><dd>${connected?'运行字节码已校验':'正在连接或连接暂不可用'}</dd></dl><p class="muted">${demo?'所有活动和账户仅在当前进程中有效，重启演示后重置。':maintenance?'维护环境可以测试其他合约，不改变已发布的正式系统。':'正式站只读取这一份指定合约。其他人部署的合约不会出现在本系统。分享链接和旧浏览器配置不能替换正式合约。'}</p><div class="row"><button id="share-system" class="btn secondary">复制系统链接</button><button id="refresh" class="btn ghost">重新读取链上数据</button></div></section>
  <section class="panel"><h2>权限规则</h2><p class="muted">管理员管理组织方；组织方管理自己活动的资格名单并发布。每个账户的投票资格按活动分别确定。活动发布后名单冻结，管理员也不能改票。</p><p class="muted">本版本是公开投票，地址和选择可被任何人核验。不同身份的功能界面不会把公开链上数据变为保密数据。</p></section>`;
}

export function officialMaintenanceMarkup({access,pending,network},{heading,txPanel}){
  if(!access.admin)return '';
  return `${heading('系统维护','仅系统管理员可操作。正式系统的合约配置随版本发布，不在浏览器中更换。')}${txPanel()}
  <section class="panel"><h2>部署备用合约</h2><p class="muted">备用部署用于管理员维护验证，部署后会下载回执，不会替换正式合约或把备用活动加入首页。启用新正式合约需要单独发布系统配置，并保留旧数据入口。</p><label class="checkline"><input id="deploy-confirm" type="checkbox"/>我确认在${esc(network.name)}部署备用合约，并理解正式系统保持不变。</label><button class="btn secondary" id="deploy-contract" ${pending?'disabled':''}>部署备用合约</button></section>`;
}

export function participationMarkup({wallet,elections,status,loading,loaded,count},{heading,empty,card}){
  if(!wallet)return empty('先解锁自己的账户','解锁后可读取每场活动的资格。');
  return `${heading('我的参与','资格按活动分别确定，管理员和组织方也需要单独获得本场资格。','<button class="btn secondary" id="refresh-access">刷新身份与资格</button>')}
  <p class="muted mono">当前账户：${esc(wallet)}</p>${loading?'<div class="loading">正在核对本场资格…</div>':elections.length?`<div class="cards">${elections.map(e=>`<div><p class="ballot-access" role="status">${esc(ballotAccess(e,wallet,status[e.id]).label)}</p>${card(e)}</div>`).join('')}</div>`:empty('暂无已发布活动','活动发布后可以在这里查看你的资格。')}
  ${loaded<count?`<p class="muted">已加载${loaded}/${count}场活动。</p><button class="btn secondary" id="load-all">读取更多活动并核对资格</button>`:''}`;
}

export function roleSummaryMarkup(access){
  return `<section class="panel role-summary"><div class="row spread"><h2>当前身份：${esc(access.label)}</h2><button id="refresh-access" class="btn small secondary">刷新身份与资格</button></div><p class="muted">一个账户可同时具有多种权限；投票资格需要在每场活动中单独检查。解锁、切换账户或链上授权变化后，功能入口会更新。</p>${access.authenticated?'<button class="btn small ghost" data-page="organizer">查找我创建的活动</button>':''}</section>`;
}
