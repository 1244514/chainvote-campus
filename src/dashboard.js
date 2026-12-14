const filters = [['all','全部'], ['2','进行中'], ['1','待开始'], ['3','已结束'], ['0','草稿']];

export function dashboardView(state, {heading, empty, card, icon, esc, canCreate, signup}) {
  const {elections, loaded, count, snapshot, loading, scanning, filter, search} = state;
  const active = elections.filter(e => e.phase === 2).length;
  const ended = elections.filter(e => e.phase === 3).length;
  const votes = elections.reduce((sum, e) => sum + e.totalVotes, 0);
  const stats = [['全部活动', count], ['进行中', active], ['已结束', ended], ['有效选票', votes]];
  const matches = elections.filter(e =>
    (filter === 'all' || e.phase === Number(filter)) &&
    e.title.toLowerCase().includes(search.trim().toLowerCase())
  );
  const create = canCreate ? `<button class="btn" data-page="organizer">${icon('plus')}创建投票</button>` : '';
  const actions=signup?`<div class="row"><button class="btn ${canCreate?'secondary':''}" data-page="signup">${icon('users')}${esc(signup)}</button>${create}</div>`:create;
  const paging = loaded < count;
  let content;
  if (!state.contract) {
    content = state.error
      ? empty('暂时无法连接投票系统', '请检查网络后重新连接。', '<button class="btn secondary" id="retry-connection">重新连接</button>')
      : '<div class="loading" role="status">正在连接投票系统…</div>';
  } else if (loading && !loaded) {
    content = '<div class="loading" role="status">正在读取链上活动…</div>';
  } else if (matches.length) {
    content = `<div class="cards">${matches.map(card).join('')}</div>`;
  } else if (state.error && !loaded) {
    content = empty('活动读取失败', '请稍后刷新链上数据。');
  } else {
    content = count ? empty('未找到匹配的投票', '请调整筛选条件或搜索关键词。')
      : empty('暂无投票活动', '组织方创建活动后，这里将显示投票详情。');
  }

  return `${heading('投票广场', '查看活动、参与投票或核对链上计票结果。', actions)}
    <section class="stats overview" aria-label="链上数据概览">
      ${stats.map(([label, value]) => `<div class="stat">
        <div class="stat-top">${label}</div>
        <div class="stat-value">${snapshot == null ? '—' : value}</div>
      </div>`).join('')}
    </section>
    <section aria-label="投票活动">
      <div class="toolbar">
        <div class="tabs" role="tablist" aria-label="活动状态">
          ${filters.map(([value, text]) => `<button role="tab" aria-selected="${filter === value}"
            data-filter="${value}" class="${filter === value ? 'active' : ''}">${text}</button>`).join('')}
        </div>
        <div class="list-actions">
          <label class="search">${icon('search')}<input id="search" aria-label="搜索活动" placeholder="搜索活动标题" value="${esc(search)}"/></label>
          <button class="btn small ghost" id="refresh" ${loading || !state.contract ? 'disabled' : ''}>${icon('refresh')}${loading ? '刷新中' : '刷新'}</button>
        </div>
      </div>
      ${paging ? `<p class="muted">已加载 ${loaded} / ${count} 场。状态统计、票数和搜索仅覆盖已加载的活动。
        <button class="btn small ghost" id="load-all" ${scanning ? 'disabled' : ''}>${scanning ? '正在读取…' : '加载全部'}</button></p>` : ''}
      ${content}
      ${paging ? '<div class="row more-activities"><button id="load-more" class="btn secondary">加载更多活动</button></div>' : ''}
    </section>
    <div class="bottom-strip">
      <span>${icon('shield')}${state.contract ? '合约字节码已校验' : '等待合约校验'}</span>
      <span id="snapshot-height"></span>
    </div>`;
}
