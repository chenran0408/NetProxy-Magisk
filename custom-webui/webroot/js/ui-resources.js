import { esc } from './ui-dashboard.js';
import { formatBytes } from './config-logic.js';

export function renderResources(container, state, actions) {
  const groups = state.catalogGroups || [];
  if (!groups.length) {
    container.innerHTML = `<div class="card empty-state">${state.connectionState === 'connected' ? '暂无订阅或节点分组，点击右上角「添加」导入' : '连接模块后将在此管理订阅与节点'}</div>`;
    return;
  }

  const cards = groups.map((g) => {
    const isSub = g.type === 'subscription';
    const usage = g.usage;
    let usageLine = '';
    if (usage && typeof usage.total === 'number' && usage.total > 0) {
      const used = (usage.upload || 0) + (usage.download || 0);
      usageLine = `已用 ${formatBytes(used)} / ${formatBytes(usage.total)}`;
    }
    return `
      <div class="card">
        <div class="card-header" style="margin-bottom:8px">
          <div style="min-width:0;cursor:pointer;flex:1" data-act="open-nodes" data-id="${esc(g.id)}">
            <div class="card-title">${esc(g.name || g.id)}${g.expired ? ' <span class="tag-badge tag-block" style="margin-left:6px">已过期</span>' : ''}</div>
            <div class="card-sub">${isSub ? '订阅' : '本地分组'} · ${g.node_count || 0} 节点${usageLine ? ` · ${esc(usageLine)}` : ''}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end">
            <button class="btn btn-sm" data-act="open-nodes" data-id="${esc(g.id)}" type="button">节点</button>
            ${isSub ? `<button class="btn btn-sm" data-act="edit-sub" data-id="${esc(g.id)}" type="button">编辑</button>` : ''}
            ${isSub ? `<button class="btn btn-sm btn-soft" data-act="upd-sub" data-id="${esc(g.id)}" type="button">更新</button>` : ''}
            ${g.id !== 'default' ? `<button class="btn btn-sm btn-danger" data-act="del-sub" data-id="${esc(g.id)}" data-name="${esc(g.name || g.id)}" type="button">删除</button>` : ''}
          </div>
        </div>
        ${g.last_error ? `<div class="banner banner-danger" style="padding:8px 10px;font-size:12px">${esc(g.last_error)}</div>` : ''}
      </div>
    `;
  }).join('');

  container.innerHTML = cards;

  container.querySelectorAll('[data-act="open-nodes"]').forEach((el) => {
    el.addEventListener('click', () => {
      const grp = groups.find((x) => x.id === el.dataset.id);
      if (grp) actions.openGroupNodes(grp);
    });
  });
  container.querySelectorAll('[data-act="edit-sub"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const grp = groups.find((x) => x.id === btn.dataset.id);
      if (grp) actions.openEditSubscription(grp);
    });
  });
  container.querySelectorAll('[data-act="upd-sub"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.updateSubscription(btn.dataset.id, btn));
  });
  container.querySelectorAll('[data-act="del-sub"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = '确认？';
        setTimeout(() => {
          if (btn.dataset.armed === '1') {
            btn.dataset.armed = '0';
            btn.textContent = '删除';
          }
        }, 3000);
        return;
      }
      actions.deleteSubscription(btn.dataset.id, btn.dataset.name, btn);
    });
  });
}

export function renderGroupNodesSheet(panel, { group, nodes, onExport, onDelete, onClose }) {
  let query = '';
  let items = [...(nodes || [])];

  const render = () => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter((n) =>
      !q ||
      (n.tag || '').toLowerCase().includes(q) ||
      (n.server || '').toLowerCase().includes(q) ||
      (n.protocol || '').toLowerCase().includes(q),
    );

    panel.innerHTML = `
      <div class="sheet-head">
        <div>
          <h2 class="sheet-title">${esc(group.name || group.id)}</h2>
          <div class="card-sub">${group.type === 'subscription' ? '订阅分组' : '本地分组'} · 共 ${items.length} 个节点</div>
        </div>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>

      <div class="field">
        <input id="gn-search" class="input" placeholder="搜索节点名、协议或服务器…" value="${esc(query)}">
      </div>

      <div class="app-picker-list" style="max-height:52vh">
        ${filtered.length ? filtered.map((n) => `
          <div class="app-row" style="cursor:default;justify-content:space-between">
            <div class="app-info">
              <div class="app-label">${esc(n.tag)}</div>
              <div class="app-pkg">${esc(n.protocol || '')}${n.server ? ` · ${esc(n.server)}${n.port ? `:${n.port}` : ''}` : ''}</div>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0">
              <button class="btn btn-sm btn-soft" data-exp="${esc(n.tag)}" type="button">复制</button>
              <button class="btn btn-sm btn-danger" data-del="${esc(n.tag)}" type="button">删除</button>
            </div>
          </div>
        `).join('') : '<div class="empty-state">暂无匹配节点</div>'}
      </div>
    `;

    panel.querySelector('[data-act="close"]')?.addEventListener('click', onClose);

    const search = panel.querySelector('#gn-search');
    if (search) {
      search.addEventListener('input', (e) => {
        query = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = panel.querySelector('#gn-search');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }

    panel.querySelectorAll('[data-exp]').forEach((btn) => {
      btn.addEventListener('click', () => onExport(group.id, btn.dataset.exp, btn));
    });

    panel.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.textContent = '确认？';
          setTimeout(() => {
            if (btn.dataset.armed === '1') {
              btn.dataset.armed = '0';
              btn.textContent = '删除';
            }
          }, 3000);
          return;
        }
        const tag = btn.dataset.del;
        btn.disabled = true;
        const ok = await onDelete(group.id, tag);
        if (ok) {
          items = items.filter((n) => n.tag !== tag);
          render();
        } else {
          btn.dataset.armed = '0';
          btn.textContent = '删除';
          btn.disabled = false;
        }
      });
    });
  };

  render();
}

export function renderEditSubscriptionSheet(panel, { settings, onSave, onClose }) {
  let autoUpdate = Boolean(settings.auto_update);
  const hours = Math.max(1, Math.round((settings.update_interval_seconds || 86400) / 3600));
  const viaProxy = settings.update_via_proxy || 'auto';

  panel.innerHTML = `
    <div class="sheet-head">
      <h2 class="sheet-title">编辑订阅 · ${esc(settings.name || settings.id)}</h2>
      <button class="btn btn-sm" data-act="close" type="button">关闭</button>
    </div>

    <div class="field">
      <label class="field-label">订阅名称</label>
      <input id="es-name" class="input" value="${esc(settings.name || '')}">
    </div>

    <div class="field">
      <label class="field-label">订阅链接 (URL)</label>
      <input id="es-url" class="input" value="${esc(settings.url || '')}">
    </div>

    <div class="field">
      <div class="kv-row">
        <label class="field-label" style="color:var(--text)">启用定时自动更新</label>
        <button id="es-auto" type="button" class="switch ${autoUpdate ? 'is-on' : ''}"></button>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:12px">
      <div class="field" style="margin-bottom:0">
        <label class="field-label">更新周期（小时）</label>
        <input id="es-hours" class="input" type="number" min="1" max="720" value="${hours}">
      </div>
      <div class="field" style="margin-bottom:0">
        <label class="field-label">更新网络路径</label>
        <select id="es-via" class="select">
          <option value="auto" ${viaProxy === 'auto' ? 'selected' : ''}>自动 (auto)</option>
          <option value="proxy" ${viaProxy === 'proxy' ? 'selected' : ''}>走代理 (proxy)</option>
          <option value="direct" ${viaProxy === 'direct' ? 'selected' : ''}>直连 (direct)</option>
        </select>
      </div>
    </div>

    <div class="field">
      <label class="field-label">包含正则（include，可留空）</label>
      <input id="es-include" class="input" value="${esc(settings.include || '')}" placeholder="留空表示全部保留">
    </div>

    <div class="field">
      <label class="field-label">排除正则（exclude，可留空）</label>
      <input id="es-exclude" class="input" value="${esc(settings.exclude || '')}" placeholder="例如：剩余流量|过期|官网">
    </div>

    <div id="es-err" class="banner banner-danger" style="display:none;margin-bottom:10px"></div>

    <div class="sheet-actions">
      <button class="btn" data-act="close" type="button">取消</button>
      <button class="btn btn-primary" id="es-save" type="button">保存修改</button>
    </div>
  `;

  panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));
  panel.querySelector('#es-auto')?.addEventListener('click', () => {
    autoUpdate = !autoUpdate;
    panel.querySelector('#es-auto').classList.toggle('is-on', autoUpdate);
  });

  panel.querySelector('#es-save')?.addEventListener('click', async () => {
    const btn = panel.querySelector('#es-save');
    const errBox = panel.querySelector('#es-err');
    errBox.style.display = 'none';
    const name = panel.querySelector('#es-name').value.trim();
    const url = panel.querySelector('#es-url').value.trim();
    const intervalHours = Math.max(1, Number.parseInt(panel.querySelector('#es-hours').value, 10) || 24);
    if (!name || !url) {
      errBox.textContent = '订阅名称和链接不能为空';
      errBox.style.display = 'flex';
      return;
    }
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      await onSave({
        name,
        url,
        auto_update: autoUpdate,
        update_interval_seconds: intervalHours * 3600,
        update_via_proxy: panel.querySelector('#es-via').value,
        include: panel.querySelector('#es-include').value.trim(),
        exclude: panel.querySelector('#es-exclude').value.trim(),
      });
    } catch (e) {
      errBox.textContent = e.message || '保存失败';
      errBox.style.display = 'flex';
      btn.disabled = false;
      btn.textContent = '保存修改';
    }
  });
}

export function renderAddSubscriptionSheet(panel, { localGroups, onAddSub, onImportNodes, onCreateLocalGroup, onClose }) {
  let mode = 'sub';
  const locals = (localGroups || []).length ? localGroups : [{ id: 'default', name: 'default' }];

  const render = () => {
    panel.innerHTML = `
      <div class="sheet-head">
        <h2 class="sheet-title">添加资源</h2>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>

      <div class="segmented" style="margin-bottom:14px">
        <button class="seg-btn ${mode === 'sub' ? 'is-active' : ''}" data-mode="sub" type="button">添加订阅</button>
        <button class="seg-btn ${mode === 'node' ? 'is-active' : ''}" data-mode="node" type="button">导入节点</button>
        <button class="seg-btn ${mode === 'local' ? 'is-active' : ''}" data-mode="local" type="button">本地分组</button>
      </div>

      ${mode === 'sub' ? `
        <div class="field">
          <label class="field-label">订阅名称</label>
          <input id="sub-name" class="input" placeholder="例如：主力机场">
        </div>
        <div class="field">
          <label class="field-label">订阅地址 (URL)</label>
          <input id="sub-url" class="input" placeholder="https://...">
        </div>
      ` : mode === 'node' ? `
        <div class="field">
          <label class="field-label">导入到分组</label>
          <select id="node-group" class="select">
            ${locals.map((g) => `<option value="${esc(g.id)}">${esc(g.name || g.id)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field-label">节点链接或 JSON / Base64</label>
          <textarea id="node-content" class="textarea" placeholder="vless://... / trojan://... / ss://..."></textarea>
        </div>
      ` : `
        <div class="field">
          <label class="field-label">本地分组名称</label>
          <input id="local-name" class="input" placeholder="例如：自建节点、备用专线">
        </div>
      `}

      <div id="res-err" class="banner banner-danger" style="display:none;margin-bottom:10px"></div>

      <div class="sheet-actions">
        <button class="btn" data-act="close" type="button">取消</button>
        <button class="btn btn-primary" id="res-submit" type="button">确认添加</button>
      </div>
    `;

    panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));
    panel.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        mode = b.dataset.mode;
        render();
      });
    });

    panel.querySelector('#res-submit')?.addEventListener('click', async () => {
      const btn = panel.querySelector('#res-submit');
      const errBox = panel.querySelector('#res-err');
      errBox.style.display = 'none';
      btn.disabled = true;
      btn.textContent = '提交中…';
      try {
        if (mode === 'sub') {
          const name = panel.querySelector('#sub-name').value.trim();
          const url = panel.querySelector('#sub-url').value.trim();
          if (!name || !url) throw new Error('请填写订阅名称和地址');
          await onAddSub({ name, url, auto_update: true, update_interval_seconds: 86400 });
        } else if (mode === 'node') {
          const content = panel.querySelector('#node-content').value.trim();
          const group_id = panel.querySelector('#node-group').value;
          if (!content) throw new Error('请粘贴节点内容');
          await onImportNodes({ content, group_id });
        } else {
          const name = panel.querySelector('#local-name').value.trim();
          if (!name) throw new Error('请填写本地分组名称');
          await onCreateLocalGroup(name);
        }
      } catch (e) {
        errBox.textContent = e.message || '添加失败';
        errBox.style.display = 'flex';
        btn.disabled = false;
        btn.textContent = '确认添加';
      }
    });
  };

  render();
}
