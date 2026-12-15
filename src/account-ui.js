const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function accountEntry({mode,name,error,busy,progress,connecting,nativeApp,local,returning,icon}){
  const register=mode==='register',bind=mode==='bind',disabled=busy?'disabled':'';
  const title=bind?'绑定原钱包':register?'创建账号':'欢迎回来';
  return `<section class="account-entry">
    <div class="account-intro">
      <div class="account-logo">${icon('ballot')} ChainVote</div>
      <div><h1>校园投票</h1><p>${returning?'登录后自动返回报名页，继续提交参与申请。':'登录后可以报名、参与投票和查看自己的选票。'}</p></div>
      <svg class="ballot-art" viewBox="0 0 310 218" aria-hidden="true">
        <circle cx="150" cy="114" r="96" fill="#245947"/>
        <path d="M22 177h257M14 185h207" stroke="#719780"/>
        <path d="M52 114l44-34h133l26 34v64H52z" fill="#96be94"/>
        <path d="M53 114h202v64H53z" fill="#dcefaa"/>
        <path d="M85 100h132" stroke="#163d32" stroke-width="6"/>
        <path d="M96 99L77 55l99-42 36 86z" fill="#fffdf2"/>
        <path d="M126 65l20 9 17-37" stroke="#265f4f" stroke-width="8" fill="none"/>
        <path d="M54 60V42m-9 9h18m184 10V43m-9 9h18" stroke="#dbef99" stroke-width="3"/>
      </svg>
      <div class="account-note">${icon('shield')} 登录不投票，每笔交易另行确认</div>
    </div>
    <div class="account-side">
      ${bind?'':`<div class="account-tabs">${[['login','登录'],['register','注册']].map(([value,label])=>`<button type="button" data-mode="${value}" aria-pressed="${mode===value}" ${disabled}>${label}</button>`).join('')}</div>`}
      <h2>${title}</h2>
      ${returning?'<p class="mobile-return">完成后自动返回报名页</p>':''}
      ${bind?`<p class="muted">输入原钱包密码，绑定后保留现有地址和资格。</p><p class="mono">${esc(local?.address)}</p>`:''}
      <form id="account-form" data-mode-id="${mode}">
        <div class="field"><label for="username">用户名</label><input id="username" name="username" required maxlength="24" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="${mode==='login'?'请输入用户名':'2–24 个汉字、字母、数字、_ 或 -'}" value="${esc(name)}" ${disabled}></div>
        <div class="field"><label for="account-password">${bind?'原钱包密码':'密码'}</label>
          <input id="account-password" name="password" type="password" required minlength="12" maxlength="256" autocomplete="${register?'new-password':'current-password'}" placeholder="${register?'至少 12 个字符，请使用独立的长密码':'请输入密码'}" ${disabled}></div>
        ${register?`<div class="field"><label for="account-repeat">确认密码</label><input type="password" id="account-repeat" required minlength="12" maxlength="256" autocomplete="new-password" placeholder="再次输入密码" ${disabled}></div>`:''}
        ${mode==='login'?'<details class="account-help"><summary>忘记密码？</summary><p>钱包需要原密码解密，平台无法重置。请检查密码管理器。若原钱包仍可解锁，请先下载加密备份。</p></details>':
        `<p class="account-hint">${bind?'绑定后':'注册会自动生成钱包，'}服务器只保存加密钱包和登录校验信息。请记住密码，平台无法找回。</p>`}
        ${error?`<p role="alert" class="error-text">${esc(error)}</p>`:''}
        <button class="btn" id="account-submit" ${disabled}>${busy?'<span id="auth-progress">'+esc(progress||'处理中…')+'</span>':bind?'确认绑定并登录':register?'注册并登录':'登录'}</button>
      </form>
      ${bind?`<button class="account-alt" data-mode="legacy" ${disabled}>返回本机账户</button>`:`
      <div class="account-divider">其他登录方式</div>
      ${nativeApp?'<p class="account-hint">使用 MetaMask 时，请在支持钱包的浏览器中访问原网站。</p>':`<button class="btn secondary" id="connect-browser"  ${disabled}>${icon('wallet')}${connecting?'请在钱包中确认…':'使用 MetaMask 登录'}</button>`}
      <button class="account-alt" data-mode="legacy" ${disabled}>使用原来的网页账户或导入备份</button>`}
    </div></section>`;
}

export function signedInAccount({name,address,balance,network,busy,profile,roles}){
  const disabled=busy?'disabled':'';
  return `<section class="panel"><div class="row spread"><h1>${esc(name)}</h1><button class="btn secondary" id="account-logout" ${disabled}>退出登录</button></div>
    <p class="muted">已登录 · 闲置 10 分钟将自动锁定。请保存加密备份，恢复钱包需要原密码。</p>
    <dl class="definition"><dt>钱包地址</dt><dd class="mono">${esc(address)}</dd><dt>当前网络</dt><dd>${esc(network.name)}</dd>
      <dt>余额</dt><dd id="wallet-balance">${balance==null?'正在读取':esc(balance)+' '+esc(network.currency)}</dd></dl>
    <div class="row wallet-actions">
      <button class="btn secondary" id="export-account" ${disabled}>下载加密备份</button>
      <button class="btn secondary" id="copy-account">复制地址</button>
      <button class="btn secondary" id="wallet-balance-refresh">刷新余额</button>
      <a class="btn secondary" href="${esc(network.faucet)}" target="_blank" rel="noopener noreferrer">领取测试 CFX</a>
      <button class="btn" data-page="signup">自助报名</button></div></section>${roles}${profile}`;
}
