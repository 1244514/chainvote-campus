const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function confirmAction({ title, rows, details = '', button = '确认并签名' }) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog'); dialog.className = 'sign-dialog';
    dialog.setAttribute('aria-labelledby', 'sign-dialog-title');
    dialog.innerHTML = `<form method="dialog"><div class="eyebrow">SIGN ON THIS DEVICE</div><h2 id="sign-dialog-title">${esc(title)}</h2><p class="muted">请核对以下内容。签名在当前浏览器中完成。</p><dl class="definition">${rows.map(([key, value]) => `<dt>${esc(key)}</dt><dd class="mono">${esc(value)}</dd>`).join('')}</dl>${details ? `<p class="muted prewrap">${esc(details)}</p>` : ''}<div class="row" style="margin-top:24px;justify-content:flex-end"><button class="btn secondary" value="cancel" autofocus>取消</button><button class="btn" value="confirm">${esc(button)}</button></div></form>`;
    const finish = () => { const yes = dialog.returnValue === 'confirm'; dialog.remove(); resolve(yes); };
    dialog.addEventListener('close', finish, { once: true }); document.body.append(dialog); dialog.showModal();
  });
}
