import {
  NetProxyClient,
  loadConnectionSettings,
  saveConnectionSettings,
} from './api.js';
import {
  applyPolicyGroupDraft,
  deleteNativeRouteRule,
  deletePolicyGroup,
  setAdBlock,
  setProxyIpv6Block,
  stripInvalidUrltestMembers,
  upsertNativeRouteRule,
} from './config-logic.js';
import { renderDashboard } from './ui-dashboard.js';
import { renderPolicy, renderPolicyEditorSheet } from './ui-policy.js';
import { renderRouting, renderRuleEditorSheet } from './ui-routing.js';
import {
  renderAddSubscriptionSheet,
  renderEditSubscriptionSheet,
  renderGroupNodesSheet,
  renderResources,
} from './ui-resources.js';
import { renderConnectionSheet, renderSettings } from './ui-settings.js';
import {
  renderAppProxySheet,
  renderConnectionsSheet,
  renderJsonConfigSheet,
  renderTrafficUsageSheet,
} from './ui-connections.js';

const TAB_TITLES = {
  dashboard: '仪表盘',
  policy: '代理',
  routing: '路由规则',
  resources: '资源',
  settings: '设置',
};

const state = {
  tab: 'dashboard',
  booted: false,
  connection: loadConnectionSettings(),
  connectionState: 'loading', // loading | connected | error
  connectionError: '',
  info: null,
  status: null,
  mode: null,
  latestTraffic: null,
  trafficHistory: [],
  cpuPercent: null,
  lastCpuSample: null,
  serviceBusy: false,
  policySnapshot: null,
  activePolicyTag: '',
  policySearch: '',
  testingPolicy: false,
  delayCache: new Map(),
  delayCacheCore: 0,
  catalogGroups: [],
  mainConfig: null, // { target, content, revision }
  inboundEbpf: null,
  inboundTun: null,
  inboundApp: null,
  autoStartCfg: null,
  connectionsSnapshot: null,
  apps: [],
  appNameMap: new Map(),
  routingFilter: 'ALL',
  showAutoSubgroups: localStorage.getItem('np_show_auto') === '1',
  sortPolicyByDelay: localStorage.getItem('np_sort_delay') === '1',
  theme: localStorage.getItem('np_theme') || 'system',
  logKind: 'core',
  logContent: '',
};

const client = new NetProxyClient(state.connection);
let sseAbort = null;
let sseReconnectTimer = null;
let onConnectionsUpdate = null;

// DOM refs
const els = {
  title: document.getElementById('page-title'),
  connPill: document.getElementById('conn-pill'),
  connText: document.getElementById('conn-pill-text'),
  topActions: document.getElementById('top-actions'),
  topProgress: document.getElementById('top-progress'),
  bootSkeleton: document.getElementById('boot-skeleton'),
  views: {
    dashboard: document.getElementById('view-dashboard'),
    policy: document.getElementById('view-policy'),
    routing: document.getElementById('view-routing'),
    resources: document.getElementById('view-resources'),
    settings: document.getElementById('view-settings'),
  },
  navButtons: [...document.querySelectorAll('.nav-item')],
  sheetBackdrop: document.getElementById('sheet-backdrop'),
  sheetPanel: document.getElementById('sheet-panel'),
  toastHost: document.getElementById('toast-host'),
};

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  els.toastHost.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function setProgress(active) {
  els.topProgress.hidden = !active;
}

function applyTheme(mode) {
  state.theme = mode;
  try { localStorage.setItem('np_theme', mode); } catch {}
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

function updateConnPill() {
  els.connPill.className = `conn-pill is-${state.connectionState === 'connected' ? 'ok' : state.connectionState}`;
  els.connText.textContent = state.connectionState === 'connected'
    ? '已连接'
    : (state.connectionState === 'loading' ? '正在连接…' : '未连接');
}

function openSheet(renderFn) {
  els.sheetPanel.innerHTML = '';
  renderFn(els.sheetPanel);
  els.sheetBackdrop.hidden = false;
  document.body.classList.add('sheet-open');
}

function closeSheet() {
  els.sheetBackdrop.hidden = true;
  els.sheetPanel.innerHTML = '';
  document.body.classList.remove('sheet-open');
  onConnectionsUpdate = null;
}

els.sheetBackdrop.addEventListener('click', (e) => {
  if (e.target === els.sheetBackdrop) closeSheet();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.sheetBackdrop.hidden) closeSheet();
});

function renderTopActions() {
  const t = state.tab;
  els.topActions.innerHTML = '';
  if (t === 'policy' && state.connectionState === 'connected') {
    els.topActions.innerHTML = `<button class="btn btn-sm btn-primary" id="act-new-group" type="button">+ 新建组</button>`;
    els.topActions.querySelector('#act-new-group')?.addEventListener('click', () => actions.openPolicyEditor(null));
  } else if (t === 'routing' && state.connectionState === 'connected') {
    els.topActions.innerHTML = `<button class="btn btn-sm btn-primary" id="act-new-rule" type="button">+ 新建规则</button>`;
    els.topActions.querySelector('#act-new-rule')?.addEventListener('click', () => actions.openRuleEditor(null));
  } else if (t === 'resources' && state.connectionState === 'connected') {
    els.topActions.innerHTML = `
      <button class="btn btn-sm btn-soft" id="act-upd-all" type="button">全部更新</button>
      <button class="btn btn-sm btn-primary" id="act-add-res" type="button">+ 添加</button>
    `;
    els.topActions.querySelector('#act-upd-all')?.addEventListener('click', () => actions.updateAllSubscriptions());
    els.topActions.querySelector('#act-add-res')?.addEventListener('click', () => actions.openAddResourceSheet());
  }
}

function renderActiveView() {
  els.title.textContent = TAB_TITLES[state.tab] || 'NetProxy';
  updateConnPill();
  renderTopActions();

  if (state.booted) {
    els.bootSkeleton.hidden = true;
    for (const [key, sec] of Object.entries(els.views)) {
      sec.hidden = key !== state.tab;
    }
  }

  if (state.tab === 'dashboard') renderDashboard(els.views.dashboard, state, actions);
  else if (state.tab === 'policy') renderPolicy(els.views.policy, state, actions);
  else if (state.tab === 'routing') renderRouting(els.views.routing, state, actions);
  else if (state.tab === 'resources') renderResources(els.views.resources, state, actions);
  else if (state.tab === 'settings') renderSettings(els.views.settings, state, actions);
}

function switchTab(tab) {
  state.tab = tab;
  els.navButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
  renderActiveView();
  if (tab === 'routing' && state.connectionState === 'connected') {
    if (!state.mainConfig) refreshMainConfig();
    if (!state.apps.length) refreshAndroidApps();
  } else if (tab === 'policy' && state.connectionState === 'connected') {
    refreshPolicyGroups();
  } else if (tab === 'settings' && state.connectionState === 'connected') {
    if (!state.mainConfig) refreshMainConfig();
    refreshInboundConfigs();
  } else if (tab === 'resources' && state.connectionState === 'connected') {
    refreshCatalog();
  }
}

function mergeDelayCache(snapshot) {
  if (!snapshot) return;
  const coreId = snapshot.core_started_at_millis || 0;
  if (coreId && coreId !== state.delayCacheCore) {
    state.delayCache.clear();
    state.delayCacheCore = coreId;
  }
  for (const g of snapshot.groups || []) {
    for (const item of g.items || []) {
      if (item.url_test_delay > 0) {
        state.delayCache.set(item.tag, item.url_test_delay);
      }
    }
  }
}

function updateCpuSample(procTicks, sysTicks, cpuCount) {
  if (typeof procTicks !== 'number' || typeof sysTicks !== 'number') return;
  const prev = state.lastCpuSample;
  state.lastCpuSample = { procTicks, sysTicks };
  if (!prev) return;
  const dProc = procTicks - prev.procTicks;
  const dSys = sysTicks - prev.sysTicks;
  if (dProc >= 0 && dSys > 0) {
    const pct = (dProc / dSys) * (cpuCount || 1) * 100;
    state.cpuPercent = Math.min(100, Math.max(0, pct));
  }
}

async function refreshMainConfig() {
  try {
    state.mainConfig = await client.readConfig('singbox/config.json');
    if (state.tab === 'routing' || state.tab === 'settings') renderActiveView();
  } catch (e) {
    // ignore if unavailable
  }
}

async function refreshInboundConfigs() {
  try {
    const [ebpf, tun, appCfg, autoStart] = await Promise.all([
      client.readConfig('inbound/ebpf').catch(() => null),
      client.readConfig('inbound/tun').catch(() => null),
      client.readConfig('inbound/app').catch(() => null),
      client.readConfig('netproxy/auto_start').catch(() => null),
    ]);
    if (ebpf) state.inboundEbpf = ebpf;
    if (tun) state.inboundTun = tun;
    if (appCfg) state.inboundApp = appCfg;
    if (autoStart) state.autoStartCfg = autoStart;
    if (state.tab === 'settings') renderActiveView();
  } catch {}
}

async function refreshAndroidApps() {
  try {
    const data = await client.getAndroidApps();
    const list = [];
    const seen = new Set();
    for (const u of data?.users || []) {
      for (const a of u.apps || []) {
        if (!seen.has(a.package_name)) {
          seen.add(a.package_name);
          list.push(a);
          state.appNameMap.set(a.package_name, a.label || a.package_name);
        }
      }
    }
    state.apps = list;
    if (state.tab === 'routing') renderActiveView();
  } catch {
    // non-android or unavailable
  }
}

async function sanitizeUrltestGroupsIfHasNodes() {
  const hasNodes = (state.catalogGroups || []).some((g) => (g.node_count || 0) > 0);
  if (!hasNodes) return;
  const groups = state.policySnapshot?.groups || [];
  const needsClean = groups.some((g) => g.type === 'urltest' && (g.items || []).some((i) => i.tag === 'block' || i.tag === 'direct'));
  if (!needsClean) return;
  try {
    const cfg = await client.readConfig('singbox/outbounds');
    const { changed, content } = stripInvalidUrltestMembers(cfg.content);
    if (!changed) return;
    await client.applyConfig('singbox/outbounds', cfg.revision, content);
    await refreshPolicyGroups();
  } catch {
    // non-fatal; leave existing config untouched
  }
}

async function refreshCatalog() {
  try {
    const data = await client.getCatalogGroups();
    state.catalogGroups = Array.isArray(data) ? data : (data?.groups || []);
    if (state.tab === 'resources') renderActiveView();
    sanitizeUrltestGroupsIfHasNodes();
  } catch {}
}

async function refreshPolicyGroups() {
  try {
    state.policySnapshot = await client.getPolicyGroups();
    mergeDelayCache(state.policySnapshot);
    if (state.tab === 'policy') renderActiveView();
  } catch {}
}

function stopSse() {
  if (sseReconnectTimer) { clearTimeout(sseReconnectTimer); sseReconnectTimer = null; }
  if (sseAbort) { sseAbort.abort(); sseAbort = null; }
}

function startSse(backoffMs = 1500) {
  stopSse();
  const controller = new AbortController();
  sseAbort = controller;

  client.watchEvents(['status', 'traffic', 'groups', 'subscriptions', 'connections'], controller.signal, (event, data) => {
    backoffMs = 1500;
    if (event === 'status') {
      state.status = data;
      updateCpuSample(data.process_cpu_ticks, data.system_cpu_ticks, data.cpu_count);
      if (state.tab === 'dashboard') renderDashboard(els.views.dashboard, state, actions);
    } else if (event === 'traffic') {
      const coreId = state.status?.core_started_at_millis || 0;
      if (!data.available || (coreId && data.started_at_millis !== coreId)) {
        state.latestTraffic = { available: false, status: null };
      } else {
        state.latestTraffic = data;
        updateCpuSample(data.process_cpu_ticks, data.system_cpu_ticks, data.cpu_count);
        state.trafficHistory.push({ up: data.status?.uplink || 0, down: data.status?.downlink || 0 });
        if (state.trafficHistory.length > 36) state.trafficHistory.shift();
      }
      if (state.tab === 'dashboard') renderDashboard(els.views.dashboard, state, actions);
    } else if (event === 'groups') {
      state.policySnapshot = data;
      mergeDelayCache(data);
      if (state.tab === 'policy') renderPolicy(els.views.policy, state, actions);
    } else if (event === 'subscriptions') {
      state.catalogGroups = Array.isArray(data) ? data : (data?.groups || []);
      if (state.tab === 'resources') renderResources(els.views.resources, state, actions);
    } else if (event === 'connections') {
      state.connectionsSnapshot = data;
      if (typeof onConnectionsUpdate === 'function') onConnectionsUpdate();
    }
  }).catch((err) => {
    if (controller.signal.aborted) return;
    if (err?.status === 401 || err?.status === 403) {
      state.connectionState = 'error';
      state.connectionError = '管理密钥验证失败，请点击设置修改密钥';
      renderActiveView();
      return;
    }
    state.latestTraffic = { available: false, status: null };
    sseReconnectTimer = setTimeout(() => startSse(Math.min(15000, backoffMs * 2)), backoffMs);
  });
}

async function bootstrap(allowRetry = true) {
  state.connectionState = 'loading';
  state.connectionError = '';
  updateConnPill();
  setProgress(true);

  try {
    // Fast parallel initial snapshot
    const [info, status, mode, policy] = await Promise.all([
      client.getInfo(),
      client.getService(),
      client.getMode().catch(() => null),
      client.getPolicyGroups().catch(() => null),
    ]);

    state.info = info;
    state.status = status;
    state.mode = mode;
    state.policySnapshot = policy;
    mergeDelayCache(policy);
    state.connectionState = 'connected';
    state.booted = true;
    renderActiveView();

    // Background preload for instant tab switching (routing app names & config)
    refreshCatalog();
    refreshMainConfig();
    refreshInboundConfigs();
    refreshAndroidApps();
    startSse();
  } catch (err) {
    // Silent single retry on transient startup connection failure (not 401/403)
    if (allowRetry && !state.booted && err?.status !== 401 && err?.status !== 403) {
      await new Promise((r) => setTimeout(r, 900));
      return bootstrap(false);
    }
    state.connectionState = 'error';
    state.connectionError = err?.message || '无法连接模块后台';
    state.booted = true;
    renderActiveView();
  } finally {
    setProgress(false);
  }
}

const actions = {
  reconnect: () => bootstrap(),

  openConnectionSheet: () => {
    openSheet((panel) => {
      renderConnectionSheet(panel, {
        connection: state.connection,
        onClose: closeSheet,
        onSave: async (addr, secret) => {
          const saved = saveConnectionSettings(addr, secret);
          state.connection = saved;
          client.setConnection(saved.address, saved.secret);
          await client.getInfo();
          closeSheet();
          toast('连接成功');
          bootstrap();
        },
      });
    });
  },

  toggleService: async (start) => {
    state.serviceBusy = true;
    setProgress(true);
    renderActiveView();
    try {
      await (start ? client.startService() : client.stopService());
      state.status = await client.getService();
      toast(start ? '服务已启动' : '服务已停止');
    } catch (e) {
      toast(e.message || '操作失败');
    } finally {
      state.serviceBusy = false;
      setProgress(false);
      renderActiveView();
    }
  },

  restartService: async () => {
    state.serviceBusy = true;
    setProgress(true);
    renderActiveView();
    try {
      await client.restartService();
      state.status = await client.getService();
      toast('服务已重启');
    } catch (e) {
      toast(e.message || '重启失败');
    } finally {
      state.serviceBusy = false;
      setProgress(false);
      renderActiveView();
    }
  },

  setMode: async (m) => {
    try {
      state.mode = await client.setMode(m);
      renderActiveView();
      toast(`已切换至 ${m}`);
    } catch (e) {
      toast(e.message || '切换模式失败');
    }
  },

  selectMember: async (groupTag, memberTag) => {
    const coreId = state.policySnapshot?.live ? (state.policySnapshot.core_started_at_millis || 0) : 0;
    const grp = (state.policySnapshot?.groups || []).find((g) => g.tag === groupTag);
    const prevSelected = grp?.selected;
    if (grp) {
      grp.selected = memberTag;
      renderPolicy(els.views.policy, state, actions);
    }
    try {
      await client.selectPolicyMember(groupTag, memberTag, coreId);
      state.policySnapshot = await client.getPolicyGroups();
      mergeDelayCache(state.policySnapshot);
      renderPolicy(els.views.policy, state, actions);
    } catch (e) {
      if (grp && prevSelected !== undefined) grp.selected = prevSelected;
      renderPolicy(els.views.policy, state, actions);
      toast(e.message || '切换节点失败');
    }
  },

  toggleSortPolicyByDelay: () => {
    state.sortPolicyByDelay = !state.sortPolicyByDelay;
    try { localStorage.setItem('np_sort_delay', state.sortPolicyByDelay ? '1' : '0'); } catch {}
    renderPolicy(els.views.policy, state, actions);
  },

  testDelay: async (groupTag) => {
    state.testingPolicy = true;
    setProgress(true);
    renderPolicy(els.views.policy, state, actions);
    try {
      const coreId = state.policySnapshot?.core_started_at_millis || 0;
      await client.testPolicyDelay(groupTag, coreId);
      state.policySnapshot = await client.getPolicyGroups();
      mergeDelayCache(state.policySnapshot);
      toast(`${groupTag} 测速完成`);
    } catch (e) {
      toast(e.message || '测速失败');
    } finally {
      state.testingPolicy = false;
      setProgress(false);
      renderPolicy(els.views.policy, state, actions);
    }
  },

  openPolicyEditor: async (originalTag) => {
    setProgress(true);
    try {
      const [outboundsCfg, providersCfg] = await Promise.all([
        client.readConfig('singbox/outbounds'),
        client.readConfig('singbox/providers').catch(() => null),
      ]);
      let providers = [];
      if (providersCfg?.content) {
        try {
          const p = JSON.parse(providersCfg.content);
          const arr = Array.isArray(p) ? p : (p.providers || []);
          providers = arr.map((x) => x?.tag).filter(Boolean);
        } catch {}
      }
      if (!providers.length) {
        providers = (state.catalogGroups || []).map((g) => g.runtime_tag).filter(Boolean);
      }

      openSheet((panel) => {
        renderPolicyEditorSheet(panel, {
          originalTag,
          outboundsDoc: outboundsCfg.content,
          providers,
          onClose: closeSheet,
          onSave: async (draft) => {
            const nextJson = applyPolicyGroupDraft(outboundsCfg.content, draft);
            await client.applyConfig('singbox/outbounds', outboundsCfg.revision, nextJson);
            state.policySnapshot = await client.getPolicyGroups();
            mergeDelayCache(state.policySnapshot);
            state.activePolicyTag = draft.tag;
            closeSheet();
            toast('策略组已保存');
            renderActiveView();
          },
          onDelete: async (tag) => {
            const nextJson = deletePolicyGroup(outboundsCfg.content, tag);
            await client.applyConfig('singbox/outbounds', outboundsCfg.revision, nextJson);
            state.policySnapshot = await client.getPolicyGroups();
            mergeDelayCache(state.policySnapshot);
            closeSheet();
            toast(`已删除 ${tag}`);
            renderActiveView();
          },
        });
      });
    } catch (e) {
      toast(e.message || '无法读取策略组配置');
    } finally {
      setProgress(false);
    }
  },

  openRuleEditor: async (existing) => {
    setProgress(true);
    try {
      const cfg = await client.readConfig('singbox/config.json');
      state.mainConfig = cfg;
      if (!state.apps.length) await refreshAndroidApps();

      openSheet((panel) => {
        renderRuleEditorSheet(panel, {
          existing,
          groups: state.policySnapshot?.groups || [],
          apps: state.apps,
          onClose: closeSheet,
          onSave: async (draft) => {
            const nextJson = upsertNativeRouteRule(cfg.content, draft);
            const res = await client.applyConfig('singbox/config.json', cfg.revision, nextJson);
            state.mainConfig = { ...cfg, content: nextJson, revision: res?.revision || cfg.revision };
            closeSheet();
            toast('路由规则已保存');
            renderActiveView();
          },
          onDelete: async (idx) => {
            const nextJson = deleteNativeRouteRule(cfg.content, idx);
            const res = await client.applyConfig('singbox/config.json', cfg.revision, nextJson);
            state.mainConfig = { ...cfg, content: nextJson, revision: res?.revision || cfg.revision };
            closeSheet();
            toast('规则已删除');
            renderActiveView();
          },
        });
      });
    } catch (e) {
      toast(e.message || '无法读取路由配置');
    } finally {
      setProgress(false);
    }
  },

  updateSubscription: async (id, btn) => {
    if (btn) { btn.disabled = true; btn.textContent = '更新中…'; }
    try {
      await client.updateCatalogGroup(id);
      await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
      toast('订阅更新完成');
    } catch (e) {
      toast(e.message || '订阅更新失败');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '更新'; }
    }
  },

  deleteSubscription: async (id, name, btn) => {
    if (btn) { btn.disabled = true; }
    try {
      await client.deleteCatalogGroup(id);
      await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
      toast(`已删除 ${name || id}`);
    } catch (e) {
      toast(e.message || '删除失败');
      if (btn) btn.disabled = false;
    }
  },

  updateAllSubscriptions: async () => {
    setProgress(true);
    try {
      await client.updateAllCatalogGroups();
      await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
      toast('全部订阅已更新');
    } catch (e) {
      toast(e.message || '批量更新失败');
    } finally {
      setProgress(false);
    }
  },

  openGroupNodes: async (group) => {
    setProgress(true);
    try {
      const snap = await client.getCatalogGroup(group.id);
      openSheet((panel) => {
        renderGroupNodesSheet(panel, {
          group: snap?.group || group,
          nodes: snap?.nodes || [],
          onClose: closeSheet,
          onExport: async (groupId, nodeTag, btn) => {
            if (btn) btn.disabled = true;
            try {
              const res = await client.exportNode(groupId, nodeTag);
              const link = res?.link || '';
              if (!link) throw new Error('未获取到节点链接');
              let copied = false;
              try {
                await navigator.clipboard.writeText(link);
                copied = true;
              } catch {}
              if (copied) toast('节点链接已复制');
              else window.prompt('复制节点链接', link);
            } catch (e) {
              toast(e.message || '导出失败');
            } finally {
              if (btn) btn.disabled = false;
            }
          },
          onDelete: async (groupId, nodeTag) => {
            try {
              await client.deleteNode(groupId, nodeTag);
              await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
              toast(`已删除 ${nodeTag}`);
              return true;
            } catch (e) {
              toast(e.message || '删除节点失败');
              return false;
            }
          },
        });
      });
    } catch (e) {
      toast(e.message || '读取节点列表失败');
    } finally {
      setProgress(false);
    }
  },

  openEditSubscription: async (group) => {
    setProgress(true);
    try {
      const settings = await client.getCatalogGroupSettings(group.id);
      openSheet((panel) => {
        renderEditSubscriptionSheet(panel, {
          settings: settings || group,
          onClose: closeSheet,
          onSave: async (payload) => {
            await client.patchCatalogGroup(group.id, payload);
            await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
            closeSheet();
            toast('订阅设置已保存');
          },
        });
      });
    } catch (e) {
      toast(e.message || '读取订阅设置失败');
    } finally {
      setProgress(false);
    }
  },

  openAddResourceSheet: () => {
    const localGroups = (state.catalogGroups || []).filter((g) => g.type !== 'subscription');
    openSheet((panel) => {
      renderAddSubscriptionSheet(panel, {
        localGroups,
        onClose: closeSheet,
        onAddSub: async (payload) => {
          await client.createSubscription(payload);
          await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
          closeSheet();
          toast('订阅已添加');
        },
        onImportNodes: async (payload) => {
          await client.importNodes(payload);
          await Promise.all([refreshCatalog(), refreshPolicyGroups()]);
          closeSheet();
          toast('节点已导入');
        },
        onCreateLocalGroup: async (name) => {
          await client.createLocalGroup(name);
          await refreshCatalog();
          closeSheet();
          toast(`已新建分组 ${name}`);
        },
      });
    });
  },

  setInboundBackend: async (backend) => {
    if (state.status?.configured_backend === backend) return;
    state.serviceBusy = true;
    setProgress(true);
    renderActiveView();
    try {
      const cfg = await client.readConfig('inbound/backend');
      const nextJson = JSON.stringify({ backend }, null, 2);
      await client.applyConfig('inbound/backend', cfg.revision, nextJson);
      state.status = await client.getService();
      await refreshInboundConfigs();
      toast(`已切换至 ${backend.toUpperCase()}`);
    } catch (e) {
      toast(e.message || '切换入站后端失败');
    } finally {
      state.serviceBusy = false;
      setProgress(false);
      renderActiveView();
    }
  },

  updateInboundEbpf: async (mutator) => {
    state.serviceBusy = true;
    setProgress(true);
    renderActiveView();
    try {
      const latest = await client.readConfig('inbound/ebpf');
      const doc = JSON.parse(latest.content);
      if (!doc.ebpf) doc.ebpf = {};
      mutator(doc.ebpf);
      const nextJson = JSON.stringify(doc, null, 2);
      const res = await client.applyConfig('inbound/ebpf', latest.revision, nextJson);
      state.inboundEbpf = { ...latest, content: nextJson, revision: res?.revision || latest.revision };
      state.status = await client.getService();
      toast('eBPF 入站设置已保存');
    } catch (e) {
      toast(e.message || '保存 eBPF 设置失败');
    } finally {
      state.serviceBusy = false;
      setProgress(false);
      renderActiveView();
    }
  },

  updateInboundTun: async (mutator) => {
    state.serviceBusy = true;
    setProgress(true);
    renderActiveView();
    try {
      const latest = await client.readConfig('inbound/tun');
      const doc = JSON.parse(latest.content);
      if (!doc.tun) doc.tun = {};
      mutator(doc.tun);
      const nextJson = JSON.stringify(doc, null, 2);
      const res = await client.applyConfig('inbound/tun', latest.revision, nextJson);
      state.inboundTun = { ...latest, content: nextJson, revision: res?.revision || latest.revision };
      state.status = await client.getService();
      toast('TUN 入站设置已保存');
    } catch (e) {
      toast(e.message || '保存 TUN 设置失败');
    } finally {
      state.serviceBusy = false;
      setProgress(false);
      renderActiveView();
    }
  },

  toggleAdBlock: async (enabled, sw) => {
    if (!state.mainConfig) return;
    if (sw) sw.disabled = true;
    setProgress(true);
    try {
      const latest = await client.readConfig('singbox/config.json');
      const nextJson = setAdBlock(latest.content, enabled);
      const res = await client.applyConfig('singbox/config.json', latest.revision, nextJson);
      state.mainConfig = { ...latest, content: nextJson, revision: res?.revision || latest.revision };
      toast(enabled ? '已开启去广告拦截' : '已关闭去广告拦截');
    } catch (e) {
      toast(e.message || '去广告设置保存失败');
    } finally {
      setProgress(false);
      renderActiveView();
    }
  },

  toggleProxyIpv6: async (enabled, sw) => {
    if (!state.mainConfig) return;
    if (sw) sw.disabled = true;
    setProgress(true);
    try {
      const latest = await client.readConfig('singbox/config.json');
      const nextJson = setProxyIpv6Block(latest.content, enabled);
      const res = await client.applyConfig('singbox/config.json', latest.revision, nextJson);
      state.mainConfig = { ...latest, content: nextJson, revision: res?.revision || latest.revision };
      toast(enabled ? '已开启屏蔽代理侧 IPv6' : '已关闭屏蔽代理侧 IPv6');
    } catch (e) {
      toast(e.message || '设置保存失败');
    } finally {
      setProgress(false);
      renderActiveView();
    }
  },

  setTheme: (mode) => {
    applyTheme(mode);
    renderActiveView();
  },

  toggleShowAuto: (val) => {
    state.showAutoSubgroups = val;
    try { localStorage.setItem('np_show_auto', val ? '1' : '0'); } catch {}
    renderActiveView();
  },

  loadLogs: async (kind) => {
    state.logKind = kind;
    setProgress(true);
    try {
      const data = await client.getLogs(kind);
      state.logContent = data?.content || (data?.entries || []).map((e) => `[${e.timestamp}] ${e.level} ${e.message}`).join('\n') || '(暂无日志)';
    } catch (e) {
      state.logContent = `读取失败: ${e.message}`;
    } finally {
      setProgress(false);
      renderActiveView();
    }
  },

  openConnectionsSheet: () => {
    openSheet((panel) => {
      onConnectionsUpdate = renderConnectionsSheet(panel, {
        getConnections: () => state.connectionsSnapshot,
        onClose: closeSheet,
        onCloseOne: async (id) => {
          try {
            await client.closeConnection(id);
            toast('已断开该连接');
          } catch (e) {
            toast(e.message || '断开失败');
          }
        },
        onCloseAll: async () => {
          try {
            await client.closeAllConnections();
            toast('已断开全部连接');
          } catch (e) {
            toast(e.message || '断开失败');
          }
        },
      });
    });
  },

  openTrafficUsageSheet: () => {
    openSheet((panel) => {
      renderTrafficUsageSheet(panel, {
        onClose: closeSheet,
        loadUsage: ({ period, dimension, value }) => client.getTrafficUsage({ period, offset: 0, dimension, value }),
        onClear: async () => {
          try {
            await client.clearTrafficUsage();
            toast('流量统计已清空');
          } catch (e) {
            toast(e.message || '清空失败');
          }
        },
      });
    });
  },

  openAppProxySheet: async () => {
    setProgress(true);
    try {
      const [cfg] = await Promise.all([
        client.readConfig('inbound/app'),
        state.apps.length ? Promise.resolve() : refreshAndroidApps(),
      ]);
      state.inboundApp = cfg;
      const parsed = JSON.parse(cfg.content);
      const appCfg = parsed?.app || parsed;
      openSheet((panel) => {
        renderAppProxySheet(panel, {
          appCfg,
          apps: state.apps,
          onClose: closeSheet,
          onSave: async (nextApp) => {
            const wrapped = parsed?.app ? { ...parsed, app: nextApp } : nextApp;
            const nextJson = JSON.stringify(wrapped, null, 2);
            const res = await client.applyConfig('inbound/app', cfg.revision, nextJson);
            state.inboundApp = { ...cfg, content: nextJson, revision: res?.revision || cfg.revision };
            closeSheet();
            toast('分应用代理已保存');
            renderActiveView();
          },
        });
      });
    } catch (e) {
      toast(e.message || '无法读取分应用代理配置');
    } finally {
      setProgress(false);
    }
  },

  toggleAutoStart: async (enabled) => {
    setProgress(true);
    try {
      const latest = await client.readConfig('netproxy/auto_start');
      const parsed = JSON.parse(latest.content);
      const nextObj = typeof parsed === 'object' && parsed !== null
        ? ('auto_start' in parsed ? { ...parsed, auto_start: enabled } : { ...parsed, enabled })
        : { auto_start: enabled };
      const nextJson = JSON.stringify(nextObj, null, 2);
      const res = await client.applyConfig('netproxy/auto_start', latest.revision, nextJson);
      state.autoStartCfg = { ...latest, content: nextJson, revision: res?.revision || latest.revision };
      toast(enabled ? '已开启开机自启' : '已关闭开机自启');
    } catch (e) {
      toast(e.message || '开机自启保存失败');
    } finally {
      setProgress(false);
      renderActiveView();
    }
  },

  openJsonConfigSheet: () => {
    const targets = ['singbox/config.json', 'singbox/outbounds', 'singbox/dns', 'singbox/route', 'inbound', 'inbound/ebpf', 'inbound/tun'];
    openSheet((panel) => {
      renderJsonConfigSheet(panel, {
        targets,
        onClose: closeSheet,
        readTarget: (t) => client.readConfig(t),
        saveTarget: async (t, rev, content) => {
          await client.applyConfig(t, rev, content);
          if (t === 'singbox/config.json') await refreshMainConfig();
          else if (t === 'singbox/outbounds') await refreshPolicyGroups();
          else if (t.startsWith('inbound')) await refreshInboundConfigs();
          closeSheet();
          toast(`${t} 已校验并保存`);
        },
      });
    });
  },

  runEbpfDiag: async (btn) => {
    if (btn) { btn.disabled = true; btn.textContent = '检测中…'; }
    try {
      const res = await client.runEbpfDiagnostics('quick');
      const summary = res?.report?.summary;
      const msg = summary
        ? `通过 ${summary.passed || 0} · 警告 ${summary.warned || 0} · 失败 ${summary.failed || 0}`
        : (res?.content?.slice(0, 120) || '诊断完成');
      toast(msg);
      if (res?.content) {
        state.logContent = res.content;
        renderActiveView();
      }
    } catch (e) {
      toast(e.message || 'eBPF 诊断失败');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '检测'; }
    }
  },

  copyLogs: async () => {
    if (!state.logContent) return toast('暂无日志可复制');
    try {
      await navigator.clipboard.writeText(state.logContent);
      toast('日志已复制');
    } catch {
      toast('当前 WebView 不支持自动复制');
    }
  },

  clearLogs: async (kind) => {
    try {
      await client.clearLogs(kind);
      state.logContent = '(日志已清空)';
      renderActiveView();
      toast('日志已清空');
    } catch (e) {
      toast(e.message || '清空失败');
    }
  },
};

// Event Wiring
els.navButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
els.connPill.addEventListener('click', () => {
  if (state.connectionState === 'error') actions.openConnectionSheet();
  else actions.reconnect();
});

// Start immediately on module execution
bootstrap();
