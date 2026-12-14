const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function connectedWalletMarkup({address,busy,balance,network,demo,profileHtml}){
  const disabled=busy?'disabled':'';
  return `<section class="panel"><div class="row spread"><h2>${demo?'演示账户':'浏览器钱包'}</h2><span class="badge active">已连接</span></div>
    <p class="muted">${demo?'选择上方身份即可切换测试地址。所有演示地址均由本机测试节点管理。':'交易由钱包确认并发送。本站不保存扩展钱包的私钥。切换账户或网络后请重新连接。'}</p>
    <dl class="definition"><dt>账户地址</dt><dd class="mono">${esc(address)}</dd><dt>当前网络</dt><dd>${esc(network.name)} · ${network.chainId}</dd>
    <dt>测试币余额</dt><dd id="wallet-balance">${balance==null?'正在读取':esc(balance)+' '+esc(network.currency)}</dd></dl>
    <div class="row wallet-actions"><button class="btn secondary" id="copy-account" ${disabled}>复制地址</button>
    <button class="btn secondary" id="wallet-balance-refresh" ${disabled}>刷新余额</button>
    ${demo?'':`<a class="btn secondary" href="${esc(network.faucet)}" target="_blank" rel="noopener noreferrer">领取测试 CFX</a>
    <button class="btn ghost" id="disconnect-browser" ${disabled}>断开当前连接</button>`}</div></section>
    ${demo?`<section class="panel"><h2>可用演示地址</h2><dl class="definition">${demo.members.map(m=>`<dt>${esc(m.label)}</dt><dd class="mono">${esc(m.address)}</dd>`).join('')}</dl></section>`:profileHtml}`;
}

export function browserConnectMarkup({busy,connecting,unlocked}){
  return `<section class="panel wallet-connect"><div><h2>连接浏览器钱包</h2>
    <p>使用 MetaMask 等兼容钱包，在 Conflux eSpace 测试网确认交易。${unlocked?'连接成功后将锁定网页账户。':'无需导入私钥或助记词。'}</p></div>
    <button id="connect-browser" class="btn" ${busy?'disabled':''}>${connecting?'等待钱包确认…':'连接浏览器钱包'}</button></section>`;
}

export function walletMarkup({info,unlocked,busy,connecting,progress,balance,network,local,currency='联盟链配额',faucet='',official=false,profileHtml=''}){
  const a=info.active,disabled=busy?'disabled':'';
  return `<div class="page-head"><div><h1>我的网页账户</h1><p class="subtitle">创建、解锁与签名均在本机浏览器完成，无需安装钱包扩展。</p></div>${unlocked?'<span class="badge active">账户已解锁</span>':a?'<span class="badge">账户已锁定</span>':'<span class="badge">尚未创建或导入账户</span>'}</div>
  ${info.error?`<p class="error-text">${esc(info.error)}。原有数据未被覆盖。</p>`:''}
  ${busy&&!connecting?`<div class="transaction-panel" role="status" id="wallet-progress">正在加密或解密账户，请稍候… ${progress}%</div>`:''}
  <div class="details-grid"><section>
  ${a?`<div class="panel"><h2>当前账户</h2><div class="field"><label for="wallet-select">切换本机账户</label><select id="wallet-select" ${disabled}>${info.accounts.map(x=>`<option value="${esc(x.address)}" ${x.address===a.address?'selected':''}>${esc(x.label)} · ${esc(x.address.slice(0,8))}…${esc(x.address.slice(-4))}</option>`).join('')}</select><small>切换账户会立即锁定，需使用对应密码重新解锁。</small></div><dl class="definition"><dt>账户地址</dt><dd class="mono">${esc(a.address)}</dd><dt>当前网络</dt><dd>${esc(network)}</dd><dt>${faucet?'测试币余额':'联盟链执行配额'}</dt><dd id="wallet-balance">${balance==null?'正在读取或尚未读取':esc(balance)+' '+esc(currency)}</dd></dl><div class="row" style="margin-top:18px"><button class="btn small secondary" id="copy-account" ${disabled}>复制地址</button><button class="btn small secondary" id="wallet-balance-refresh" ${disabled}>刷新余额</button>${unlocked?`<button class="btn small ghost" id="lock-account" ${disabled}>立即锁定</button>`:''}</div>
  ${!unlocked?`<form id="unlock-form" style="margin-top:22px"><div class="field"><label for="unlock-password">解锁密码</label><input id="unlock-password" type="password" autocomplete="current-password" required maxlength="256" ${disabled}/></div><button class="btn" ${disabled}>解锁账户</button></form>`:'<p class="muted">账户已解锁，功能按链上身份和本场资格开放。每笔链上操作都会先显示确认窗口；闲置 10 分钟后自动锁定。</p>'}
  <h3>加密备份</h3><p class="muted">备份包含加密私钥，恢复时仍需原密码。请将文件保存到可靠位置。密码遗失无法通过网站找回。</p><button class="btn secondary" id="export-account" ${disabled}>下载加密备份</button>${!a.backedUp?'<p class="notice">新账户尚未导出备份。清除浏览器数据前，请先保存备份文件。</p>':'<p class="muted">请确认备份文件已实际保存，并妥善保管账户密码。</p>'}</div>`:''}
  ${profileHtml}<div class="panel"><h2>${a?'创建另一个测试账户':'创建第一个测试账户'}</h2><form id="create-wallet-form"><div class="field"><label for="account-label">账户名称</label><input id="account-label" placeholder="例如：组织方、投票者甲" required maxlength="40" autocomplete="off" ${disabled}/></div><div class="form-grid"><div class="field"><label for="new-wallet-password">设置账户密码</label><input id="new-wallet-password" type="password" autocomplete="new-password" required minlength="12" maxlength="256" ${disabled}/><small>至少 12 个字符，建议使用独立的长密码。</small></div><div class="field"><label for="repeat-wallet-password">再次输入密码</label><input id="repeat-wallet-password" type="password" autocomplete="new-password" required minlength="12" maxlength="256" ${disabled}/></div></div><button class="btn" ${disabled}>创建网页账户</button></form></div>
  <div class="panel"><h2>从加密备份恢复</h2><p class="muted">可恢复本系统导出的备份及支持的 V3 scrypt 加密钱包。导入后仍需密码解锁。</p><form id="import-wallet-form"><div class="field"><label for="wallet-backup-file">选择钱包备份文件</label><input id="wallet-backup-file" type="file" accept=".json,application/json" required ${disabled}/></div><button class="btn secondary" ${disabled}>导入加密备份</button></form></div>
  </section><aside><div class="panel"><h2>开始参与投票</h2><div class="help-steps"><div class="help-step"><h3>创建并备份账户</h3><p>加密账户保存在当前浏览器。更换设备时导入备份文件。</p></div><div class="help-step"><h3>准备链上费用</h3><p>${faucet?'在官方水龙头填写上方公开地址，完成验证后领取测试 CFX，然后刷新余额。不需要真实资金。':local?'本机测试环境可领取本地测试币。':'将公开地址提供给联盟链管理员，由其配置执行配额。'}</p></div><div class="help-step"><h3>确认本场资格</h3><p>${official?'把公开地址交给本场组织方登记资格。在“我的参与”查看资格和投票状态，无需部署合约。':'使用组织方提供的系统链接参与投票；独立测试部署在维护环境进行。'}</p></div></div>${faucet?`<a class="btn secondary" href="${esc(faucet)}" target="_blank" rel="noopener noreferrer" style="margin-top:20px">领取测试 CFX</a>`:''}${local&&a?`<button class="btn secondary" id="local-fund" style="margin-top:20px" ${disabled}>领取本地测试币</button>`:''}</div><div class="panel"><h2>账户由你保管</h2><p class="muted">密码和明文私钥不会提交给资料后端。页面刷新后需要重新解锁。钱包地址可以提供给组织方登记资格；每人仍须经组织方审核后参加投票。</p><p class="muted">${official?'正式站只连接指定的投票合约。系统管理员、组织方和本场投票资格分别从链上核对。':'同一网页账户可在维护环境切换测试网络，余额与合约地址互不通用。'}</p></div></aside></div>`;
}
