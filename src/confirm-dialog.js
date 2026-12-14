const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function confirmAction({ title, rows, wallet='local', details = '', button = '确认并签名' }) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog'); dialog.className = 'sign-dialog';
    dialog.setAttribute('aria-labelledby', 'sign-dialog-title');
    dialog.innerHTML = `<form method="dialog"><div class="eyebrow">${wallet==='demo'?'本机演示链':wallet==='extension'?'浏览器钱包':'本机签名'}</div><h2 id="sign-dialog-title">${esc(title)}</h2><p class="muted">请核对以下内容。${wallet==='demo'?'确认后由本机测试节点使用演示账户签名。':wallet==='extension'?'下一步请在钱包弹窗核对并确认，最终费用以钱包显示为准。':'签名在当前浏览器中完成。'}</p><dl class="definition">${rows.map(([key, value]) => `<dt>${esc(key)}</dt><dd class="mono">${esc(value)}</dd>`).join('')}</dl>${details ? `<p class="muted prewrap">${esc(details)}</p>` : ''}<div class="row" style="margin-top:24px;justify-content:flex-end"><button class="btn secondary" value="cancel" autofocus>取消</button><button class="btn" value="confirm">${esc(button)}</button></div></form>`;
    const finish = () => { const yes = dialog.returnValue === 'confirm'; dialog.remove(); resolve(yes); };
    dialog.addEventListener('close', finish, { once: true }); document.body.append(dialog); dialog.showModal();
  });
}
