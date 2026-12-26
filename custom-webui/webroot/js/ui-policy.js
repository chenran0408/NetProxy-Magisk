import { esc } from './ui-dashboard.js';
import {
  DEFAULT_EXCLUDE_REGEX,
  REGION_PRESETS,
  autoSubgroupTag,
  buildRegionRegex,
  delayClass,
  detectSelectedRegions,
  findReferencedAutoSubgroups,
  resolveEffectiveSelection,
} from './config-logic.js';

export function renderPolicy(container, state, actions) {
  const snapshot = state.policySnapshot;
  const allGroups = snapshot?.groups || [];
  if (!allGroups.length) {
    container.innerHTML = `<div class="card empty-state">${state.connectionState === 'connected' ? '暂无策略组，点击右上角「新建」添加' : '连接模块后将在此展示策略组'}</div>`;
    return;
  }

  const hiddenAutos = state.showAutoSubgroups ? new Set() : findReferencedAutoSubgroups(allGroups);
  const visibleGroups = allGroups.filter((g) => !hiddenAutos.has(g.tag));
  if (!visibleGroups.length) {
    container.innerHTML = `<div class="card empty-state">暂无可显示的策略组</div>`;
    return;
  }

  let activeTag = state.activePolicyTag;
  if (!visibleGroups.some((g) => g.tag === activeTag)) {
    activeTag = visibleGroups[0].tag;
    state.activePolicyTag = activeTag;
  }
  const activeGroup = visibleGroups.find((g) => g.tag === activeTag);
  const resolved = resolveEffectiveSelection(activeGroup, allGroups, state.delayCache);

  const tabsHtml = visibleGroups.map((g) => {
    const isAct = g.tag === activeTag;
    return `<button class="chip ${isAct ? 'is-active' : ''}" data-act="pick-group" data-tag="${esc(g.tag)}" type="button">${esc(g.tag)}</button>`;
  }).join('');

  const allItems = activeGroup.items || [];
  const searchQuery = (state.policySearch || '').trim().toLowerCase();
  let items = searchQuery
    ? allItems.filter((it) => (it.display_name || it.tag || '').toLowerCase().includes(searchQuery))
    : [...allItems];
  if (state.sortPolicyByDelay) {
    items.sort((a, b) => {
      const aAuto = hiddenAutos.has(a.tag) || (allGroups.find((g) => g.tag === a.tag)?.type === 'urltest') ? 0 : 1;
      const bAuto = hiddenAutos.has(b.tag) || (allGroups.find((g) => g.tag === b.tag)?.type === 'urltest') ? 0 : 1;
      if (aAuto !== bAuto) return aAuto - bAuto;
      const ad = a.url_test_delay || state.delayCache.get(a.tag) || 0;
      const bd = b.url_test_delay || state.delayCache.get(b.tag) || 0;
      if (ad > 0 && bd > 0) return ad - bd;
      if (ad > 0) return -1;
      if (bd > 0) return 1;
      return 0;
    });
  }
  const delaySummary = resolved.delay > 0 ? `<span class="delay-badge ${delayClass(resolved.delay)}">${resolved.delay} ms</span>` : '<span class="card-sub">未测速</span>';
  const currentLine = resolved.viaAuto
    ? `自动选择 → <strong>${esc(resolved.leafTag)}</strong>`
    : `<strong>${esc(resolved.leafTag || resolved.directSelected || '未选择')}</strong>`;

  const nodesHtml = items.map((item) => {
    const isSelected = item.tag === activeGroup.selected;
    const isAutoChild = hiddenAutos.has(item.tag) || (allGroups.find((g) => g.tag === item.tag)?.type === 'urltest');
    let subLabel = item.type || '';
    let delay = item.url_test_delay || state.delayCache.get(item.tag) || 0;

    if (isAutoChild) {
      const child = allGroups.find((g) => g.tag === item.tag);
      const childResolved = resolveEffectiveSelection(child, allGroups, state.delayCache);
      subLabel = childResolved.leafTag ? `自动 · ${childResolved.leafTag}` : '自动测速优选';
      if (!delay && childResolved.delay > 0) delay = childResolved.delay;
    }

    const delayHtml = delay > 0
      ? `<span class="delay-badge ${delayClass(delay)}">${delay} ms</span>`
      : `<span>${esc(item.tag === 'direct' ? '直连' : item.tag === 'block' ? '拦截' : '—')}</span>`;

    return `
      <button class="node-card ${isSelected ? 'is-selected' : ''}" data-act="select-node" data-group="${esc(activeGroup.tag)}" data-member="${esc(item.tag)}" ${!activeGroup.selectable ? 'disabled' : ''} type="button">
        <div class="node-name">${esc(item.display_name || item.tag)}</div>
        <div class="node-meta">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(subLabel)}</span>
          ${delayHtml}
        </div>
      </button>
    `;
  }).join('');

  const wasSearchFocused = document.activeElement?.id === 'policy-search';
  const prevCaret = wasSearchFocused ? document.activeElement.selectionStart : null;

  container.innerHTML = `
    <div class="chip-scroll">${tabsHtml}</div>

    <div class="policy-summary">
      <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
        ${currentLine} &nbsp;${delaySummary}
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0">
        <button class="btn btn-sm ${state.sortPolicyByDelay ? 'btn-soft' : ''}" data-act="toggle-sort" type="button">延迟排序</button>
        <button class="btn btn-sm btn-soft" data-act="test-group" data-tag="${esc(activeGroup.tag)}" ${state.testingPolicy ? 'disabled' : ''} type="button">
          ${state.testingPolicy ? '测速中…' : '测速'}
        </button>
        <button class="btn btn-sm" data-act="edit-group" data-tag="${esc(activeGroup.tag)}" type="button">编辑</button>
      </div>
    </div>

    ${allItems.length > 8 ? `
      <input id="policy-search" class="input" style="padding:8px 12px" placeholder="搜索当前组节点 (${allItems.length})…" value="${esc(state.policySearch || '')}">
    ` : ''}

    <div class="grid-nodes">
      ${nodesHtml || '<div class="empty-state" style="grid-column:1/-1">该策略组暂无匹配节点</div>'}
    </div>
  `;

  const searchBox = container.querySelector('#policy-search');
  if (searchBox) {
    if (wasSearchFocused) {
      searchBox.focus();
      if (typeof prevCaret === 'number') searchBox.setSelectionRange(prevCaret, prevCaret);
    }
    searchBox.addEventListener('input', (e) => {
      state.policySearch = e.target.value;
      renderPolicy(container, state, actions);
    });
  }

  container.querySelectorAll('[data-act="pick-group"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.activePolicyTag = el.dataset.tag;
      state.policySearch = '';
      renderPolicy(container, state, actions);
    });
  });

  container.querySelectorAll('[data-act="select-node"]').forEach((el) => {
    el.addEventListener('click', () => actions.selectMember(el.dataset.group, el.dataset.member));
  });

  container.querySelector('[data-act="toggle-sort"]')?.addEventListener('click', () => {
    actions.toggleSortPolicyByDelay();
  });

  container.querySelector('[data-act="test-group"]')?.addEventListener('click', (e) => {
    actions.testDelay(e.currentTarget.dataset.tag);
  });

  container.querySelector('[data-act="edit-group"]')?.addEventListener('click', (e) => {
    actions.openPolicyEditor(e.currentTarget.dataset.tag);
  });
}

export function renderPolicyEditorSheet(panel, { originalTag, outboundsDoc, providers, onSave, onDelete, onClose }) {
  const parsed = JSON.parse(outboundsDoc);
  const list = Array.isArray(parsed) ? parsed : (parsed.outbounds || []);
  const existing = originalTag ? list.find((o) => o && o.tag === originalTag) : null;
  const autoTag = originalTag ? autoSubgroupTag(originalTag) : '';
  const hasAuto = originalTag
    ? Boolean(list.find((o) => o && o.tag === autoTag && o.type === 'urltest') && (existing?.outbounds || []).includes(autoTag))
    : true;

  let draftTag = existing?.tag || '';
  let draftInclude = existing?.include || '';
  let draftExclude = existing ? (existing.exclude || '') : DEFAULT_EXCLUDE_REGEX;
  const selectedRegions = new Set(detectSelectedRegions(draftInclude));
  let includeAuto = hasAuto;
  let useAll = existing ? Boolean(existing.use_all_providers) : true;
  const selectedProviders = new Set(existing?.providers || []);
  let confirmDelete = false;

  const isBuiltin = originalTag === 'Proxy' || originalTag === 'Auto';

  const render = () => {
    const regionChips = REGION_PRESETS.map((r) => `
      <button type="button" class="chip ${selectedRegions.has(r.id) ? 'is-active' : ''}" data-region="${r.id}">${r.label}</button>
    `).join('');

    const providerChecks = (providers || []).map((p) => `
      <label class="chip ${selectedProviders.has(p) ? 'is-active' : ''}" style="cursor:pointer">
        <input type="checkbox" data-prov="${esc(p)}" ${selectedProviders.has(p) ? 'checked' : ''} style="display:none">
        ${esc(p)}
      </label>
    `).join('');

    panel.innerHTML = `
      <div class="sheet-head">
        <h2 class="sheet-title">${originalTag ? `编辑策略组 · ${esc(originalTag)}` : '新建策略组'}</h2>
        <button class="btn btn-sm" data-act="close" type="button">关闭</button>
      </div>

      <div class="field">
        <label class="field-label">策略组名称</label>
        <input id="pe-tag" class="input" placeholder="例如：香港、AI、流媒体" value="${esc(draftTag)}" ${originalTag ? 'disabled' : ''}>
      </div>

      <div class="field">
        <div class="kv-row">
          <div>
            <div class="field-label" style="color:var(--text)">包含自动选择（Auto）</div>
            <div class="card-sub">自动创建测速优选节点，并自动剔除直连</div>
          </div>
          <button id="pe-auto" type="button" class="switch ${includeAuto ? 'is-on' : ''}"></button>
        </div>
      </div>

      <div class="field">
        <label class="field-label">快捷地区筛选（点选自动生成匹配规则）</label>
        <div class="chip-row" id="pe-regions">${regionChips}</div>
      </div>

      <div class="field">
        <label class="field-label">节点包含正则（include，可留空）</label>
        <input id="pe-include" class="input" placeholder="留空表示不限制地区" value="${esc(draftInclude)}">
      </div>

      <div class="field">
        <label class="field-label">节点排除正则（exclude，可留空）</label>
        <input id="pe-exclude" class="input" placeholder="例如：过期|剩余流量|官网" value="${esc(draftExclude)}">
      </div>

      <div class="field">
        <div class="kv-row" style="margin-bottom:6px">
          <label class="field-label" style="color:var(--text)">包含全部订阅节点</label>
          <button id="pe-useall" type="button" class="switch ${useAll ? 'is-on' : ''}"></button>
        </div>
        ${!useAll && providerChecks ? `<div class="chip-row" id="pe-providers">${providerChecks}</div>` : ''}
      </div>

      <div id="pe-err" class="banner banner-danger" style="display:none;margin-bottom:10px"></div>

      <div class="sheet-actions">
        ${originalTag && !isBuiltin ? `<button class="btn btn-danger" id="pe-del" type="button" style="margin-right:auto">${confirmDelete ? '确认删除？' : '删除'}</button>` : ''}
        <button class="btn" data-act="close" type="button">取消</button>
        <button class="btn btn-primary" id="pe-save" type="button">校验并保存</button>
      </div>
    `;

    panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));

    const includeInput = panel.querySelector('#pe-include');
    const excludeInput = panel.querySelector('#pe-exclude');
    const tagInput = panel.querySelector('#pe-tag');

    tagInput?.addEventListener('input', () => { draftTag = tagInput.value; });
    includeInput?.addEventListener('input', () => { draftInclude = includeInput.value; });
    excludeInput?.addEventListener('input', () => { draftExclude = excludeInput.value; });

    panel.querySelector('#pe-auto')?.addEventListener('click', () => {
      includeAuto = !includeAuto;
      panel.querySelector('#pe-auto').classList.toggle('is-on', includeAuto);
    });

    panel.querySelector('#pe-useall')?.addEventListener('click', () => {
      useAll = !useAll;
      render();
    });

    panel.querySelectorAll('[data-region]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const id = chip.dataset.region;
        if (selectedRegions.has(id)) selectedRegions.delete(id);
        else selectedRegions.add(id);
        chip.classList.toggle('is-active', selectedRegions.has(id));
        draftInclude = buildRegionRegex([...selectedRegions]);
        includeInput.value = draftInclude;
        if (!originalTag && !draftTag.trim() && selectedRegions.size === 1) {
          const preset = REGION_PRESETS.find((r) => r.id === id);
          if (preset) {
            draftTag = preset.label;
            tagInput.value = draftTag;
          }
        }
      });
    });

    panel.querySelectorAll('[data-prov]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const p = cb.dataset.prov;
        if (cb.checked) selectedProviders.add(p);
        else selectedProviders.delete(p);
        cb.parentElement.classList.toggle('is-active', cb.checked);
      });
    });

    panel.querySelector('#pe-del')?.addEventListener('click', async () => {
      const btn = panel.querySelector('#pe-del');
      if (!confirmDelete) {
        confirmDelete = true;
        btn.textContent = '确认删除？';
        setTimeout(() => { if (confirmDelete) { confirmDelete = false; btn.textContent = '删除'; } }, 3000);
        return;
      }
      btn.disabled = true;
      try {
        await onDelete(originalTag);
      } catch (e) {
        const errBox = panel.querySelector('#pe-err');
        errBox.textContent = e.message || '删除失败';
        errBox.style.display = 'flex';
        confirmDelete = false;
        btn.textContent = '删除';
        btn.disabled = false;
      }
    });

    panel.querySelector('#pe-save')?.addEventListener('click', async () => {
      const saveBtn = panel.querySelector('#pe-save');
      const errBox = panel.querySelector('#pe-err');
      errBox.style.display = 'none';
      const draft = {
        originalTag,
        tag: originalTag || tagInput.value.trim(),
        includeAuto,
        useAll,
        providers: useAll ? [] : [...selectedProviders],
        include: includeInput.value.trim(),
        exclude: excludeInput.value.trim(),
        outbounds: (existing?.outbounds || []).filter((x) => x !== autoTag),
      };
      if (!draft.tag) {
        errBox.textContent = '请填写策略组名称';
        errBox.style.display = 'flex';
        return;
      }
      if (!draft.useAll && draft.providers.length === 0 && draft.outbounds.length === 0) {
        errBox.textContent = '请开启「包含全部订阅节点」或至少选择一个订阅';
        errBox.style.display = 'flex';
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = '校验中…';
      try {
        await onSave(draft);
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
