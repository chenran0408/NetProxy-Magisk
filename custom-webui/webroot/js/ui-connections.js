import { esc } from './ui-dashboard.js';
import { formatBytes, formatSpeed } from './config-logic.js';

/**
 * Live Connections / Requests Sheet (v9.1.1+ SSE `connections` topic)
 */
export function renderConnectionsSheet(panel, { getConnections, onCloseOne, onCloseAll, onClose }) {
  let query = '';
  let onlyActive = true;

  const getFiltered = () => {
    const snap = getConnections() || { online: false, total: 0, items: [] };
    const q = query.trim().toLowerCase();
    const list = (snap.items || [])
      .filter((c) => (!onlyActive || !c.closed_at_ms))
      .filter((c) => {
        if (!q) return true;
        return (
          (c.domain || '').toLowerCase().includes(q) ||
          (c.destination || '').toLowerCase().includes(q) ||
          (c.app || '').toLowerCase().includes(q) ||
          (c.outbound || '').toLowerCase().includes(q)
        );
      });
    return { snap, list };
  };

  const renderListOnly = () => {
    const { snap, list } = getFiltered();
    const subEl = panel.querySelector('#cn-sub');
    const allBtn = panel.querySelector('#cn-close-all');
    const listEl = panel.querySelector('#cn-list');
    if (subEl) subEl.textContent = snap.online ? `活跃 ${list.length} 条 · 总计 ${snap.total || list.length}` : '等待实时连接流（需 v9.1+ 核心运行中）';
    if (allBtn) allBtn.disabled = !list.length;
    if (!listEl) return;

    listEl.innerHTML = list.length ? list.slice(0, 120).map((c) => {
      const host = c.domain || c.destination || '未知目标';
      const chain = Array.isArray(c.chain) && c.chain.length ? c.chain.join(' → ') : (c.outbound || '');
      const rate = (c.download_rate || c.upload_rate)
        ? `↓${formatSpeed(c.download_rate || 0)} · ↑${formatSpeed(c.upload_rate || 0)}`
        : `↓${formatBytes(c.download || 0)} · ↑${formatBytes(c.upload || 0)}`;
      return `
        <div class="app-row" style="cursor:default;justify-content:space-between;align-items:flex-start">
          <div class="app-info">
            <div class="app-label">${esc(host)}</div>
            <div class="app-pkg">${esc(c.app || c.network || '')}${chain ? ` · ${esc(chain)}` : ''}</div>
            <div class="app-pkg" style="color:var(--accent-text)">${esc(rate)}</div>
          </div>
          ${!c.closed_at_ms ? `<button class="btn btn-sm btn-danger" data-kill="${esc(c.id)}" type="button">断开</button>` : '<span class="card-sub">已结束</span>'}
        </div>
      `;
    }).join('') : '<div class="empty-state">暂无匹配的连接记录</div>';

    listEl.querySelectorAll('[data-kill]').forEach((b) => {
      b.addEventListener('click', () => onCloseOne(b.dataset.kill));
    });
  };

  panel.innerHTML = `
    <div class="sheet-head">
      <div>
        <h2 class="sheet-title">实时连接</h2>
        <div id="cn-sub" class="card-sub"></div>
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm btn-danger" id="cn-close-all" type="button">全断</button>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:10px">
      <input id="cn-search" class="input" style="flex:1" placeholder="筛选域名、应用或出站节点…" value="">
      <button id="cn-toggle-active" class="btn btn-sm btn-soft" type="button">仅活跃</button>
    </div>

    <div id="cn-list" class="app-picker-list" style="max-height:54vh"></div>
  `;

  panel.querySelector('[data-act="close"]')?.addEventListener('click', onClose);
  const closeAllBtn = panel.querySelector('#cn-close-all');
  closeAllBtn?.addEventListener('click', () => {
    if (closeAllBtn.dataset.armed !== '1') {
      closeAllBtn.dataset.armed = '1';
      closeAllBtn.textContent = '确认？';
      setTimeout(() => {
        if (closeAllBtn.dataset.armed === '1') {
          closeAllBtn.dataset.armed = '0';
          closeAllBtn.textContent = '全断';
        }
      }, 3000);
      return;
    }
    closeAllBtn.dataset.armed = '0';
    closeAllBtn.textContent = '全断';
    onCloseAll();
  });

  const toggleBtn = panel.querySelector('#cn-toggle-active');
  toggleBtn?.addEventListener('click', () => {
    onlyActive = !onlyActive;
    toggleBtn.textContent = onlyActive ? '仅活跃' : '含已关闭';
    toggleBtn.classList.toggle('btn-soft', onlyActive);
    renderListOnly();
  });

  panel.querySelector('#cn-search')?.addEventListener('input', (e) => {
    query = e.target.value;
    renderListOnly();
  });

  renderListOnly();
  return renderListOnly;
}

/**
 * Traffic Usage Statistics Sheet (v9.1.1+ GET /traffic/usage)
 */
export function renderTrafficUsageSheet(panel, { loadUsage, onClear, onClose }) {
  let period = 'day';
  let dim = 'apps';
  let filterDim = '';
  let filterVal = '';
  let data = null;
  let loading = true;
  let err = '';

  const dimToApi = { apps: 'app', domains: 'domain', nodes: 'node' };
  const apiDimLabel = { app: '应用', domain: '域名', node: '节点' };

  const render = () => {
    const totalUp = data?.total?.upload || 0;
    const totalDown = data?.total?.download || 0;
    const directTotal = (data?.direct?.upload || 0) + (data?.direct?.download || 0);
    const list = (data && Array.isArray(data[dim])) ? data[dim] : [];
    const maxBytes = Math.max(1, ...list.map((x) => (x.upload || 0) + (x.download || 0)));

    panel.innerHTML = `
      <div class="sheet-head">
        <div>
          <h2 class="sheet-title">流量统计</h2>
          ${filterDim ? `<div class="card-sub">筛选 ${esc(apiDimLabel[filterDim] || filterDim)}：${esc(filterVal || '未知')}</div>` : ''}
        </div>
        <div style="display:flex;gap:6px">
          ${filterDim ? `<button class="btn btn-sm btn-soft" id="tu-back" type="button">返回全部</button>` : `<button class="btn btn-sm btn-danger" id="tu-clear" type="button">清空</button>`}
          <button class="btn btn-sm" data-act="close" type="button">关闭</button>
        </div>
      </div>

      <div class="segmented" style="margin-bottom:10px">
        <button class="seg-btn ${period === 'day' ? 'is-active' : ''}" data-period="day" type="button">今日</button>
        <button class="seg-btn ${period === 'week' ? 'is-active' : ''}" data-period="week" type="button">本周</button>
        <button class="seg-btn ${period === 'month' ? 'is-active' : ''}" data-period="month" type="button">本月</button>
      </div>

      ${err ? `<div class="banner banner-danger" style="margin-bottom:10px">${esc(err)}</div>` : ''}

      <div class="grid-2" style="margin-bottom:12px">
        <div class="card" style="padding:11px 12px;box-shadow:none">
          <div class="card-sub">总流量</div>
          <div class="stat-value" style="font-size:17px">${esc(formatBytes(totalUp + totalDown))}</div>
          <div class="card-sub">↓${esc(formatBytes(totalDown))} · ↑${esc(formatBytes(totalUp))}</div>
        </div>
        <div class="card" style="padding:11px 12px;box-shadow:none">
          <div class="card-sub">国内直连</div>
          <div class="stat-value" style="font-size:17px">${esc(formatBytes(directTotal))}</div>
          <div class="card-sub">代理 ${esc(formatBytes(Math.max(0, totalUp + totalDown - directTotal)))}</div>
        </div>
      </div>

      <div class="segmented" style="margin-bottom:10px">
        <button class="seg-btn ${dim === 'apps' ? 'is-active' : ''}" data-dim="apps" type="button">按应用</button>
        <button class="seg-btn ${dim === 'domains' ? 'is-active' : ''}" data-dim="domains" type="button">按域名</button>
        <button class="seg-btn ${dim === 'nodes' ? 'is-active' : ''}" data-dim="nodes" type="button">按节点</button>
      </div>

      <div class="app-picker-list" style="max-height:42vh">
        ${loading ? '<div class="empty-state">正在加载统计…</div>' : list.length ? list.slice(0, 40).map((item) => {
          const sum = (item.upload || 0) + (item.download || 0);
          const pct = Math.max(4, Math.round((sum / maxBytes) * 100));
          return `
            <div class="app-row" data-drill="${esc(item.name || '')}" style="cursor:pointer;flex-direction:column;align-items:stretch;gap:4px">
              <div class="kv-row">
                <span class="app-label" style="max-width:68%">${esc(item.name || '未知')}</span>
                <span class="card-sub" style="font-weight:600">${esc(formatBytes(sum))} ›</span>
              </div>
              <div class="usage-bar-bg"><div class="usage-bar-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        }).join('') : '<div class="empty-state">当前周期暂无流量记录</div>'}
      </div>
    `;

    panel.querySelector('[data-act="close"]')?.addEventListener('click', onClose);
    panel.querySelector('#tu-back')?.addEventListener('click', () => {
      filterDim = '';
      filterVal = '';
      fetchPeriod();
    });
    panel.querySelector('#tu-clear')?.addEventListener('click', async () => {
      const btn = panel.querySelector('#tu-clear');
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = '确认？';
        setTimeout(() => { if (btn.dataset.armed === '1') { btn.dataset.armed = '0'; btn.textContent = '清空'; } }, 3000);
        return;
      }
      await onClear();
      fetchPeriod();
    });
    panel.querySelectorAll('[data-period]').forEach((b) => {
      b.addEventListener('click', () => {
        if (period === b.dataset.period) return;
        period = b.dataset.period;
        fetchPeriod();
      });
    });
    panel.querySelectorAll('[data-dim]').forEach((b) => {
      b.addEventListener('click', () => {
        dim = b.dataset.dim;
        render();
      });
    });
    panel.querySelectorAll('[data-drill]').forEach((row) => {
      row.addEventListener('click', () => {
        filterDim = dimToApi[dim] || 'app';
        filterVal = row.dataset.drill;
        if (dim === 'apps') dim = 'domains';
        else if (dim === 'domains') dim = 'nodes';
        else dim = 'apps';
        fetchPeriod();
      });
    });
  };

  const fetchPeriod = async () => {
    loading = true;
    err = '';
    render();
    try {
      data = await loadUsage({ period, dimension: filterDim, value: filterVal });
    } catch (e) {
      err = e.message || '加载失败（需 NetProxy v9.1+）';
    } finally {
      loading = false;
      render();
    }
  };

  fetchPeriod();
}

/**
 * Per-App Proxy Policy Sheet (inbound/app)
 */
export function renderAppProxySheet(panel, { appCfg, apps, onSave, onClose }) {
  let enabled = Boolean(appCfg?.enabled);
  let mode = appCfg?.mode === 'whitelist' ? 'whitelist' : 'blacklist';
  const proxySet = new Set(Array.isArray(appCfg?.proxy_apps) ? appCfg.proxy_apps : []);
  const bypassSet = new Set(Array.isArray(appCfg?.bypass_apps) ? appCfg.bypass_apps : []);
  let query = '';
  let hideSystem = true;

  const activeSet = () => (mode === 'whitelist' ? proxySet : bypassSet);

  const render = () => {
    const sel = activeSet();
    const q = query.trim().toLowerCase();
    const sorted = [...(apps || [])]
      .filter((a) => (!hideSystem || !a.system || sel.has(a.package_name)))
      .filter((a) => !q || (a.label || '').toLowerCase().includes(q) || (a.package_name || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const ac = sel.has(a.package_name) ? 0 : 1;
        const bc = sel.has(b.package_name) ? 0 : 1;
        if (ac !== bc) return ac - bc;
        return (a.label || a.package_name).localeCompare(b.label || b.package_name, 'zh-CN');
      });

    panel.innerHTML = `
      <div class="sheet-head">
        <h2 class="sheet-title">分应用代理</h2>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>

      <div class="field">
        <div class="kv-row">
          <div>
            <div class="field-label" style="color:var(--text)">启用分应用代理</div>
            <div class="card-sub">关闭时默认代理全部应用</div>
          </div>
          <button id="ap-enabled" class="switch ${enabled ? 'is-on' : ''}" type="button"></button>
        </div>
      </div>

      <div class="segmented" style="margin-bottom:10px">
        <button class="seg-btn ${mode === 'blacklist' ? 'is-active' : ''}" data-mode="blacklist" type="button">黑名单（勾选绕过）</button>
        <button class="seg-btn ${mode === 'whitelist' ? 'is-active' : ''}" data-mode="whitelist" type="button">白名单（仅勾选代理）</button>
      </div>

      <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">
        <input id="ap-search" class="input" style="flex:1;min-width:160px;padding:8px 10px" placeholder="搜索应用名或包名…" value="${esc(query)}">
        <button id="ap-sys" class="btn btn-sm ${!hideSystem ? 'btn-soft' : ''}" type="button">${hideSystem ? '含系统' : '隐藏系统'}</button>
        <button id="ap-smart" class="btn btn-sm btn-soft" type="button">智能选${mode === 'whitelist' ? '海外' : '国内'}</button>
        <button id="ap-clear" class="btn btn-sm" type="button">清空(${sel.size})</button>
      </div>

      <div class="app-picker-list" style="max-height:44vh">
        ${sorted.length ? sorted.slice(0, 160).map((a) => {
          const checked = sel.has(a.package_name);
          return `
            <label class="app-row ${checked ? 'is-checked' : ''}">
              <input class="app-check" type="checkbox" data-pkg="${esc(a.package_name)}" ${checked ? 'checked' : ''}>
              <div class="app-info">
                <div class="app-label">${esc(a.label || a.package_name)}</div>
                <div class="app-pkg">${esc(a.package_name)}</div>
              </div>
            </label>
          `;
        }).join('') : '<div class="empty-state">未找到匹配应用</div>'}
      </div>

      <div id="ap-err" class="banner banner-danger" style="display:none;margin-top:10px"></div>

      <div class="sheet-actions">
        <button class="btn" data-act="close" type="button">取消</button>
        <button class="btn btn-primary" id="ap-save" type="button">校验并保存</button>
      </div>
    `;

    panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));
    panel.querySelector('#ap-enabled')?.addEventListener('click', () => { enabled = !enabled; render(); });
    panel.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => { mode = b.dataset.mode; render(); });
    });
    panel.querySelector('#ap-sys')?.addEventListener('click', () => { hideSystem = !hideSystem; render(); });
    panel.querySelector('#ap-clear')?.addEventListener('click', () => { sel.clear(); render(); });
    panel.querySelector('#ap-smart')?.addEventListener('click', () => {
      sel.clear();
      for (const a of apps || []) {
        if (a.system) continue;
        if (mode === 'whitelist' && a.domestic === false) sel.add(a.package_name);
        if (mode === 'blacklist' && a.domestic === true) sel.add(a.package_name);
      }
      render();
    });
    const search = panel.querySelector('#ap-search');
    if (search) {
      search.addEventListener('input', (e) => {
        query = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = panel.querySelector('#ap-search');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }
    panel.querySelectorAll('[data-pkg]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) sel.add(cb.dataset.pkg);
        else sel.delete(cb.dataset.pkg);
        render();
      });
    });
    panel.querySelector('#ap-save')?.addEventListener('click', async () => {
      const btn = panel.querySelector('#ap-save');
      const errBox = panel.querySelector('#ap-err');
      errBox.style.display = 'none';
      btn.disabled = true;
      btn.textContent = '校验中…';
      try {
        await onSave({
          enabled,
          mode,
          proxy_apps: [...proxySet],
          bypass_apps: [...bypassSet],
        });
      } catch (e) {
        errBox.textContent = e.message || '保存失败';
        errBox.style.display = 'flex';
        btn.disabled = false;
        btn.textContent = '校验并保存';
      }
    });
  };

  render();
}

/**
 * Raw JSON Config Editor Sheet (with validate -> PUT)
 */
export function renderJsonConfigSheet(panel, { targets, readTarget, saveTarget, onClose }) {
  let current = targets[0] || 'singbox/config.json';
  let revision = '';
  let content = '';
  let loading = true;
  let err = '';

  const render = () => {
    panel.innerHTML = `
      <div class="sheet-head">
        <h2 class="sheet-title">原始 JSON 配置</h2>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:10px">
        <select id="jc-target" class="select" style="flex:1">
          ${targets.map((t) => `<option value="${esc(t)}" ${t === current ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        </select>
        <button id="jc-fmt" class="btn btn-sm" type="button">格式化</button>
      </div>

      <textarea id="jc-text" class="textarea" style="min-height:46vh;line-height:1.45" ${loading ? 'disabled' : ''}>${esc(loading ? '正在读取…' : content)}</textarea>

      <div id="jc-err" class="banner banner-danger" style="display:${err ? 'flex' : 'none'};margin-top:10px">${esc(err)}</div>

      <div class="sheet-actions">
        <button class="btn" data-act="close" type="button">取消</button>
        <button class="btn btn-primary" id="jc-save" ${loading ? 'disabled' : ''} type="button">校验并保存</button>
      </div>
    `;

    panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));
    panel.querySelector('#jc-target')?.addEventListener('change', (e) => {
      current = e.target.value;
      load();
    });
    panel.querySelector('#jc-fmt')?.addEventListener('click', () => {
      const ta = panel.querySelector('#jc-text');
      const errBox = panel.querySelector('#jc-err');
      try {
        ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
        errBox.style.display = 'none';
      } catch (e) {
        errBox.textContent = `JSON 语法错误：${e.message}`;
        errBox.style.display = 'flex';
      }
    });
    panel.querySelector('#jc-save')?.addEventListener('click', async () => {
      const ta = panel.querySelector('#jc-text');
      const btn = panel.querySelector('#jc-save');
      const errBox = panel.querySelector('#jc-err');
      errBox.style.display = 'none';
      try {
        JSON.parse(ta.value);
      } catch (e) {
        errBox.textContent = `JSON 语法错误：${e.message}`;
        errBox.style.display = 'flex';
        return;
      }
      btn.disabled = true;
      btn.textContent = '校验中…';
      try {
        await saveTarget(current, revision, ta.value);
      } catch (e) {
        errBox.textContent = e.message || '保存失败';
        errBox.style.display = 'flex';
        btn.disabled = false;
        btn.textContent = '校验并保存';
      }
    });
  };

  const load = async () => {
    loading = true;
    err = '';
    render();
    try {
      const doc = await readTarget(current);
      revision = doc.revision;
      content = doc.content;
    } catch (e) {
      err = e.message || '读取失败';
      content = '';
    } finally {
      loading = false;
      render();
    }
  };

  load();
}
