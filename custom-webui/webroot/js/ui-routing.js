import { esc } from './ui-dashboard.js';
import {
  SIMPLE_RULE_FIELDS,
  extractEditableRouteRules,
  findReferencedAutoSubgroups,
  missingAiCorePackages,
} from './config-logic.js';

function targetLabel(tag) {
  if (tag === 'Proxy') return '代理 (Proxy)';
  if (tag === 'direct') return '直连';
  if (tag === 'block') return '拦截';
  return tag;
}

function targetBadgeClass(tag) {
  if (tag === 'direct') return 'tag-badge tag-direct';
  if (tag === 'block') return 'tag-badge tag-block';
  return 'tag-badge';
}

export function renderRouting(container, state, actions) {
  if (!state.mainConfig) {
    container.innerHTML = `<div class="card empty-state">${state.connectionState === 'connected' ? '正在读取路由规则…' : '连接模块后将在此管理路由规则'}</div>`;
    return;
  }

  let parsed;
  try {
    parsed = extractEditableRouteRules(state.mainConfig.content);
  } catch (e) {
    container.innerHTML = `<div class="banner banner-danger">配置解析失败：${esc(e.message)}</div>`;
    return;
  }

  const allItems = parsed.items;
  const targets = ['ALL', ...new Set(allItems.map((i) => i.target))];
  const filter = state.routingFilter || 'ALL';
  const filtered = filter === 'ALL' ? allItems : allItems.filter((i) => i.target === filter);
  const appNames = state.appNameMap || new Map();

  const filterChips = targets.map((t) => `
    <button class="chip ${filter === t ? 'is-active' : ''}" data-filter="${esc(t)}" type="button">
      ${esc(t === 'ALL' ? `全部 (${allItems.length})` : targetLabel(t))}
    </button>
  `).join('');

  const listHtml = filtered.map((item) => {
    const fieldMeta = SIMPLE_RULE_FIELDS.find((f) => f.key === item.field);
    let title = '';
    if (item.field === 'package_name') {
      const names = item.values.map((pkg) => appNames.get(pkg) || pkg);
      title = names.slice(0, 3).join(' · ') + (names.length > 3 ? ` 等 ${names.length} 个应用` : '');
    } else {
      title = item.values.slice(0, 2).join(', ') + (item.values.length > 2 ? ` (+${item.values.length - 2})` : '');
    }
    return `
      <div class="rule-item" data-edit-idx="${item.index}">
        <div class="rule-main">
          <div class="rule-title">${esc(title)}</div>
          <div class="rule-sub">${esc(fieldMeta?.label || item.field)} · ${item.values.length} 项</div>
        </div>
        <span class="${targetBadgeClass(item.target)}">${esc(targetLabel(item.target))}</span>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="chip-scroll">${filterChips}</div>
    ${listHtml || '<div class="card empty-state">暂无匹配的自定义路由规则，点击右上角「新建」添加</div>'}
  `;

  container.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.routingFilter = btn.dataset.filter;
      renderRouting(container, state, actions);
    });
  });

  container.querySelectorAll('[data-edit-idx]').forEach((row) => {
    row.addEventListener('click', () => {
      const idx = Number.parseInt(row.dataset.editIdx, 10);
      const item = allItems.find((i) => i.index === idx);
      if (item) actions.openRuleEditor(item);
    });
  });
}

export function renderRuleEditorSheet(panel, { existing, groups, apps, onSave, onDelete, onClose }) {
  const hiddenAutos = findReferencedAutoSubgroups(groups || []);
  const customTargets = (groups || [])
    .filter((g) => !hiddenAutos.has(g.tag) && g.tag !== 'Proxy' && g.tag !== 'direct' && g.tag !== 'block')
    .map((g) => g.tag);
  const targetOptions = ['Proxy', 'direct', 'block', ...customTargets];

  let target = existing?.target || 'Proxy';
  if (!targetOptions.includes(target)) targetOptions.push(target);
  let field = existing?.field || 'package_name';
  let textValue = (existing?.values || []).join('\n');
  const selectedPackages = new Set(field === 'package_name' ? (existing?.values || []) : []);
  let appQuery = '';
  let showManualPkg = false;
  let confirmDelete = false;

  const render = () => {
    const missingAi = field === 'package_name' ? missingAiCorePackages([...selectedPackages], target) : [];

    // Sort apps: checked apps ALWAYS on top, then alphabetical by label
    const q = appQuery.trim().toLowerCase();
    const sortedApps = [...(apps || [])]
      .filter((a) => !q || (a.label || '').toLowerCase().includes(q) || (a.package_name || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const ac = selectedPackages.has(a.package_name) ? 0 : 1;
        const bc = selectedPackages.has(b.package_name) ? 0 : 1;
        if (ac !== bc) return ac - bc;
        return (a.label || a.package_name).localeCompare(b.label || b.package_name, 'zh-CN');
      });

    panel.innerHTML = `
      <div class="sheet-head">
        <h2 class="sheet-title">${existing ? '编辑路由规则' : '新建路由规则'}</h2>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>

      <div class="field">
        <label class="field-label">路由目标</label>
        <select id="re-target" class="select">
          ${targetOptions.map((t) => `<option value="${esc(t)}" ${t === target ? 'selected' : ''}>${esc(targetLabel(t))}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label class="field-label">匹配方式</label>
        <select id="re-field" class="select">
          ${SIMPLE_RULE_FIELDS.map((f) => `<option value="${f.key}" ${f.key === field ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}
        </select>
      </div>

      ${field === 'package_name' ? `
        <div class="field">
          <div class="kv-row">
            <label class="field-label">已安装应用（已选 ${selectedPackages.size} 项，已置顶）</label>
            <button id="re-toggle-manual" class="btn btn-sm" type="button">${showManualPkg ? '隐藏手动输入' : '手动包名'}</button>
          </div>
          ${missingAi.length ? `
            <button id="re-ai-fill" class="btn btn-soft" type="button" style="width:100%">
              ✨ 补齐 ChatGPT / Gemini Google 核心依赖（+${missingAi.length}）
            </button>
          ` : ''}
          <input id="re-app-search" class="input" placeholder="搜索应用名称或包名…" value="${esc(appQuery)}">
          <div class="app-picker-list" id="re-app-list">
            ${sortedApps.length ? sortedApps.slice(0, 120).map((a) => {
              const checked = selectedPackages.has(a.package_name);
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
          ${showManualPkg ? `
            <textarea id="re-manual-pkgs" class="textarea" placeholder="每行一个包名，例如 com.openai.chatgpt">${esc([...selectedPackages].join('\n'))}</textarea>
          ` : ''}
        </div>
      ` : `
        <div class="field">
          <label class="field-label">匹配值（每行一项）</label>
          <textarea id="re-values" class="textarea" placeholder="${field === 'domain_suffix' ? 'openai.com\ngoogle.com' : field === 'port' ? '443\n8443' : '每行输入一项'}">${esc(textValue)}</textarea>
        </div>
      `}

      <div id="re-err" class="banner banner-danger" style="display:none;margin-bottom:10px"></div>

      <div class="sheet-actions">
        ${existing ? `<button class="btn btn-danger" id="re-del" type="button" style="margin-right:auto">删除</button>` : ''}
        <button class="btn" data-act="close" type="button">取消</button>
        <button class="btn btn-primary" id="re-save" type="button">校验并保存</button>
      </div>
    `;

    panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));

    panel.querySelector('#re-target')?.addEventListener('change', (e) => {
      if (field !== 'package_name') {
        textValue = panel.querySelector('#re-values')?.value ?? textValue;
      }
      target = e.target.value;
      render();
    });

    panel.querySelector('#re-values')?.addEventListener('input', (e) => {
      textValue = e.target.value;
    });

    panel.querySelector('#re-field')?.addEventListener('change', (e) => {
      if (field !== 'package_name') {
        textValue = panel.querySelector('#re-values')?.value ?? textValue;
      }
      field = e.target.value;
      render();
    });

    panel.querySelector('#re-toggle-manual')?.addEventListener('click', () => {
      showManualPkg = !showManualPkg;
      render();
    });

    panel.querySelector('#re-ai-fill')?.addEventListener('click', () => {
      missingAi.forEach((p) => selectedPackages.add(p));
      render();
    });

    const searchInput = panel.querySelector('#re-app-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        appQuery = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const nextInput = panel.querySelector('#re-app-search');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    panel.querySelectorAll('[data-pkg]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const pkg = cb.dataset.pkg;
        if (cb.checked) selectedPackages.add(pkg);
        else selectedPackages.delete(pkg);
        render();
      });
    });

    panel.querySelector('#re-manual-pkgs')?.addEventListener('change', (e) => {
      selectedPackages.clear();
      e.target.value.split('\n').map((s) => s.trim()).filter(Boolean).forEach((p) => selectedPackages.add(p));
      render();
    });

    panel.querySelector('#re-del')?.addEventListener('click', async () => {
      const btn = panel.querySelector('#re-del');
      if (!confirmDelete) {
        confirmDelete = true;
        btn.textContent = '确认删除？';
        setTimeout(() => { if (confirmDelete) { confirmDelete = false; btn.textContent = '删除'; } }, 3000);
        return;
      }
      btn.disabled = true;
      try {
        await onDelete(existing.index);
      } catch (e) {
        const errBox = panel.querySelector('#re-err');
        errBox.textContent = e.message || '删除失败';
        errBox.style.display = 'flex';
        confirmDelete = false;
        btn.textContent = '删除';
        btn.disabled = false;
      }
    });

    panel.querySelector('#re-save')?.addEventListener('click', async () => {
      const saveBtn = panel.querySelector('#re-save');
      const errBox = panel.querySelector('#re-err');
      errBox.style.display = 'none';

      let values = [];
      if (field === 'package_name') {
        const manualBox = panel.querySelector('#re-manual-pkgs');
        if (manualBox) {
          values = manualBox.value.split('\n').map((s) => s.trim()).filter(Boolean);
        } else {
          values = [...selectedPackages];
        }
      } else {
        values = (panel.querySelector('#re-values')?.value || '').split('\n').map((s) => s.trim()).filter(Boolean);
      }

      if (!values.length) {
        errBox.textContent = '请至少选择或填写一项匹配内容';
        errBox.style.display = 'flex';
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = '校验中…';
      try {
        await onSave({ editIndex: existing ? existing.index : null, field, values, target });
      } catch (e) {
        errBox.textContent = e.message || '保存失败';
        errBox.style.display = 'flex';
        saveBtn.disabled = false;
        saveBtn.textContent = '校验并保存';
      }
    });
  };

  render();
}
