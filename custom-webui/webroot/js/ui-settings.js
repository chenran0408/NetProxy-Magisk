import { esc } from './ui-dashboard.js';
import { hasAdBlock, hasProxyIpv6Block } from './config-logic.js';

export function renderSettings(container, state, actions) {
  const ipv6Blocked = state.mainConfig ? hasProxyIpv6Block(state.mainConfig.content) : false;
  const adBlockOn = state.mainConfig ? hasAdBlock(state.mainConfig.content) : false;
  const theme = state.theme || 'system';
  const logKind = state.logKind || 'core';
  const backends = state.info?.capabilities?.inbound_backends || ['ebpf', 'tun'];
  const activeBackend = state.status?.configured_backend || state.status?.active_backend || 'tun';

  let ebpfCfg = null;
  if (state.inboundEbpf?.content) {
    try { ebpfCfg = JSON.parse(state.inboundEbpf.content)?.ebpf || null; } catch {}
  }
  let tunCfg = null;
  if (state.inboundTun?.content) {
    try { tunCfg = JSON.parse(state.inboundTun.content)?.tun || null; } catch {}
  }

  const ebpfIpv6 = Boolean(ebpfCfg?.local?.ipv6);
  const ebpfDnsMode = ebpfCfg?.local?.dns_mode || 'respect_policy';
  const ebpfShared = Boolean(ebpfCfg?.shared?.enabled);
  const ebpfSharedIfaces = Array.isArray(ebpfCfg?.shared?.interface) ? ebpfCfg.shared.interface.join(', ') : '';

  const tunAutoRedirect = tunCfg?.auto_redirect !== false;
  const tunDnsMode = tunCfg?.dns_mode || 'hijack';

  let appCfg = null;
  if (state.inboundApp?.content) {
    try {
      const parsed = JSON.parse(state.inboundApp.content);
      appCfg = parsed?.app || parsed || null;
    } catch {}
  }
  const appSummary = !appCfg
    ? '读取中…'
    : !appCfg.enabled
      ? '已关闭（全部应用走规则）'
      : appCfg.mode === 'whitelist'
        ? `白名单 · ${(appCfg.proxy_apps || []).length} 个应用`
        : `黑名单 · ${(appCfg.bypass_apps || []).length} 个绕过`;

  let autoStartOn = false;
  if (state.autoStartCfg?.content) {
    try {
      const parsed = JSON.parse(state.autoStartCfg.content);
      autoStartOn = Boolean(parsed?.auto_start ?? parsed?.enabled ?? parsed);
    } catch {}
  }

  container.innerHTML = `
    <div class="card">
      <div class="kv-row">
        <div>
          <div class="card-title">分应用代理</div>
          <div class="card-sub">${esc(appSummary)}</div>
        </div>
        <button id="st-app-proxy" class="btn btn-sm btn-soft" ${state.connectionState !== 'connected' ? 'disabled' : ''} type="button">管理</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="margin-bottom:8px">
        <div>
          <div class="card-title">入站设置</div>
          <div class="card-sub">当前运行：${esc((state.status?.active_backend || activeBackend).toUpperCase())}</div>
        </div>
      </div>
      ${backends.length > 1 ? `
      <div class="segmented" style="margin-bottom:14px">
        ${backends.map((b) => `
          <button class="seg-btn ${activeBackend === b ? 'is-active' : ''}" data-backend="${esc(b)}" ${state.serviceBusy ? 'disabled' : ''} type="button">${esc(b.toUpperCase())}</button>
        `).join('')}
      </div>
      ` : ''}

      ${activeBackend === 'ebpf' && ebpfCfg ? `
        <div class="kv-list">
          <div class="kv-row">
            <div>
              <div class="card-title" style="font-size:14px">eBPF IPv6 接管</div>
              <div class="card-sub">防止 IPv6 流量与 IPv6 DNS 绕过代理</div>
            </div>
            <button id="st-ebpf-ipv6" class="switch ${ebpfIpv6 ? 'is-on' : ''}" ${state.serviceBusy ? 'disabled' : ''} type="button"></button>
          </div>

          <div>
            <div class="card-title" style="font-size:14px;margin-bottom:6px">eBPF DNS 接管模式</div>
            <div class="segmented">
              <button class="seg-btn ${ebpfDnsMode === 'hijack' ? 'is-active' : ''}" data-ebpf-dns="hijack" ${state.serviceBusy ? 'disabled' : ''} type="button">劫持 (推荐)</button>
              <button class="seg-btn ${ebpfDnsMode === 'respect_policy' ? 'is-active' : ''}" data-ebpf-dns="respect_policy" ${state.serviceBusy ? 'disabled' : ''} type="button">遵循策略</button>
            </div>
          </div>

          <div class="kv-row">
            <div>
              <div class="card-title" style="font-size:14px">热点 / USB 共享网络代理</div>
              <div class="card-sub">为连接本机热点或 USB 共享的设备透明代理</div>
            </div>
            <button id="st-ebpf-shared" class="switch ${ebpfShared ? 'is-on' : ''}" ${state.serviceBusy ? 'disabled' : ''} type="button"></button>
          </div>

          ${ebpfShared ? `
            <div style="display:flex;gap:8px;align-items:center">
              <input id="st-ebpf-ifaces" class="input" style="flex:1;padding:8px 10px" value="${esc(ebpfSharedIfaces)}" placeholder="共享接口，例如 wlan2, rndis0">
              <button id="st-ebpf-ifaces-save" class="btn btn-sm btn-primary" ${state.serviceBusy ? 'disabled' : ''} type="button">保存</button>
            </div>
          ` : ''}
        </div>
      ` : activeBackend === 'tun' && tunCfg ? `
        <div class="kv-list">
          <div class="kv-row">
            <div>
              <div class="card-title" style="font-size:14px">TUN 自动重定向 (auto_redirect)</div>
              <div class="card-sub">使用 nftables/iptables 加速 TCP 转发</div>
            </div>
            <button id="st-tun-redirect" class="switch ${tunAutoRedirect ? 'is-on' : ''}" ${state.serviceBusy ? 'disabled' : ''} type="button"></button>
          </div>
          <div>
            <div class="card-title" style="font-size:14px;margin-bottom:6px">TUN DNS 接管模式</div>
            <div class="segmented">
              <button class="seg-btn ${tunDnsMode === 'hijack' ? 'is-active' : ''}" data-tun-dns="hijack" ${state.serviceBusy ? 'disabled' : ''} type="button">劫持 (推荐)</button>
              <button class="seg-btn ${tunDnsMode === 'respect_policy' ? 'is-active' : ''}" data-tun-dns="respect_policy" ${state.serviceBusy ? 'disabled' : ''} type="button">遵循策略</button>
            </div>
          </div>
        </div>
      ` : '<div class="card-sub">正在读取入站配置…</div>'}
    </div>

    <div class="card">
      <div class="kv-list">
        <div class="kv-row">
          <div>
            <div class="card-title">去广告拦截</div>
            <div class="card-sub">使用 AWAvenue + category-ads-all 拦截广告域名</div>
          </div>
          <button id="st-adblock" class="switch ${adBlockOn ? 'is-on' : ''}" ${!state.mainConfig ? 'disabled' : ''} type="button"></button>
        </div>
        <div class="kv-row">
          <div>
            <div class="card-title">屏蔽代理侧 IPv6</div>
            <div class="card-sub">保留国内直连 IPv6，避免 ChatGPT / Gemini 走部分节点异常</div>
          </div>
          <button id="st-ipv6" class="switch ${ipv6Blocked ? 'is-on' : ''}" ${!state.mainConfig ? 'disabled' : ''} type="button"></button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="margin-bottom:8px">
        <div class="card-title">外观主题</div>
      </div>
      <div class="segmented" style="margin-bottom:14px">
        <button class="seg-btn ${theme === 'system' ? 'is-active' : ''}" data-theme="system" type="button">跟随系统</button>
        <button class="seg-btn ${theme === 'light' ? 'is-active' : ''}" data-theme="light" type="button">浅色</button>
        <button class="seg-btn ${theme === 'dark' ? 'is-active' : ''}" data-theme="dark" type="button">深色</button>
      </div>
      <div class="kv-row">
        <div>
          <div class="card-title" style="font-size:14px">显示底层 Auto 测速子组</div>
          <div class="card-sub">默认隐藏被父策略组引用的 Auto 子组以减少重复</div>
        </div>
        <button id="st-show-auto" class="switch ${state.showAutoSubgroups ? 'is-on' : ''}" type="button"></button>
      </div>
    </div>

    <div class="card">
      <div class="kv-list">
        <div class="kv-row">
          <div>
            <div class="card-title">开机自动启动</div>
            <div class="card-sub">系统重启后自动拉起 NetProxy 代理</div>
          </div>
          <button id="st-autostart" class="switch ${autoStartOn ? 'is-on' : ''}" ${!state.autoStartCfg ? 'disabled' : ''} type="button"></button>
        </div>
        <div class="kv-row">
          <div>
            <div class="card-title">原始 JSON 配置</div>
            <div class="card-sub">直接查看/编辑 sing-box 与入站配置（带校验）</div>
          </div>
          <button id="st-json-editor" class="btn btn-sm btn-soft" ${state.connectionState !== 'connected' ? 'disabled' : ''} type="button">编辑</button>
        </div>
        <div class="kv-row">
          <div>
            <div class="card-title">eBPF 环境诊断</div>
            <div class="card-sub">快速检测内核与网络转发状态</div>
          </div>
          <button id="st-ebpf-diag" class="btn btn-sm" ${state.connectionState !== 'connected' ? 'disabled' : ''} type="button">检测</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="kv-row">
        <div>
          <div class="card-title">管理接口连接</div>
          <div class="card-sub">${esc(state.connection.address)}</div>
        </div>
        <button id="st-conn" class="btn btn-sm btn-soft" type="button">修改</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">运行日志</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-sm ${logKind === 'core' ? 'btn-soft' : ''}" data-log="core" type="button">核心</button>
          <button class="btn btn-sm ${logKind === 'service' ? 'btn-soft' : ''}" data-log="service" type="button">宿主</button>
          <button class="btn btn-sm" id="st-log-refresh" type="button">刷新</button>
          <button class="btn btn-sm" id="st-log-copy" type="button">复制</button>
          <button class="btn btn-sm btn-danger" id="st-log-clear" type="button">清空</button>
        </div>
      </div>
      <div class="log-box">${esc(state.logContent || '点击「刷新」读取最近日志')}</div>
    </div>
  `;

  container.querySelector('#st-app-proxy')?.addEventListener('click', () => actions.openAppProxySheet());
  container.querySelector('#st-autostart')?.addEventListener('click', () => actions.toggleAutoStart(!autoStartOn));
  container.querySelector('#st-json-editor')?.addEventListener('click', () => actions.openJsonConfigSheet());
  container.querySelector('#st-ebpf-diag')?.addEventListener('click', (e) => actions.runEbpfDiag(e.currentTarget));
  container.querySelector('#st-log-copy')?.addEventListener('click', () => actions.copyLogs());

  container.querySelectorAll('[data-backend]').forEach((b) => {
    b.addEventListener('click', () => actions.setInboundBackend(b.dataset.backend));
  });

  container.querySelector('#st-ebpf-ipv6')?.addEventListener('click', () => {
    actions.updateInboundEbpf((e) => {
      if (!e.local) e.local = {};
      e.local.ipv6 = !ebpfIpv6;
    });
  });

  container.querySelectorAll('[data-ebpf-dns]').forEach((b) => {
    b.addEventListener('click', () => {
      const mode = b.dataset.ebpfDns;
      if (mode === ebpfDnsMode) return;
      actions.updateInboundEbpf((e) => {
        if (!e.local) e.local = {};
        e.local.dns_mode = mode;
      });
    });
  });

  container.querySelector('#st-ebpf-shared')?.addEventListener('click', () => {
    actions.updateInboundEbpf((e) => {
      if (!e.shared) e.shared = { enabled: false, data_plane: 'socket_assign', dns_mode: 'hijack', interface: ['wlan2'] };
      e.shared.enabled = !ebpfShared;
    });
  });

  container.querySelector('#st-ebpf-ifaces-save')?.addEventListener('click', () => {
    const raw = container.querySelector('#st-ebpf-ifaces')?.value || '';
    const list = raw.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    actions.updateInboundEbpf((e) => {
      if (!e.shared) e.shared = { enabled: true };
      e.shared.interface = list.length ? list : ['wlan2'];
    });
  });

  container.querySelector('#st-tun-redirect')?.addEventListener('click', () => {
    actions.updateInboundTun((t) => {
      t.auto_redirect = !tunAutoRedirect;
    });
  });

  container.querySelectorAll('[data-tun-dns]').forEach((b) => {
    b.addEventListener('click', () => {
      const mode = b.dataset.tunDns;
      if (mode === tunDnsMode) return;
      actions.updateInboundTun((t) => {
        t.dns_mode = mode;
      });
    });
  });

  container.querySelector('#st-adblock')?.addEventListener('click', (e) => {
    actions.toggleAdBlock(!adBlockOn, e.currentTarget);
  });

  container.querySelector('#st-ipv6')?.addEventListener('click', (e) => {
    actions.toggleProxyIpv6(!ipv6Blocked, e.currentTarget);
  });

  container.querySelectorAll('[data-theme]').forEach((b) => {
    b.addEventListener('click', () => actions.setTheme(b.dataset.theme));
  });

  container.querySelector('#st-show-auto')?.addEventListener('click', () => {
    actions.toggleShowAuto(!state.showAutoSubgroups);
  });

  container.querySelector('#st-conn')?.addEventListener('click', () => actions.openConnectionSheet());

  container.querySelectorAll('[data-log]').forEach((b) => {
    b.addEventListener('click', () => actions.loadLogs(b.dataset.log));
  });
  container.querySelector('#st-log-refresh')?.addEventListener('click', () => actions.loadLogs(logKind));
  container.querySelector('#st-log-clear')?.addEventListener('click', () => actions.clearLogs(logKind));
}

export function renderConnectionSheet(panel, { connection, onSave, onClose }) {
  panel.innerHTML = `
    <div class="sheet-head">
      <h2 class="sheet-title">管理接口连接</h2>
      <button class="btn btn-sm" data-act="close" type="button">关闭</button>
    </div>

    <div class="field">
      <label class="field-label">宿主地址（默认本机 127.0.0.1:9090）</label>
      <input id="cn-addr" class="input" value="${esc(connection.address)}" placeholder="http://127.0.0.1:9090">
    </div>

    <div class="field">
      <label class="field-label">管理密钥（默认 NETPROXY，无密钥留空）</label>
      <input id="cn-secret" class="input" type="password" value="${esc(connection.secret)}" placeholder="NETPROXY">
    </div>

    <div id="cn-err" class="banner banner-danger" style="display:none;margin-bottom:10px"></div>

    <div class="sheet-actions">
      <button class="btn" data-act="close" type="button">取消</button>
      <button class="btn btn-primary" id="cn-save" type="button">测试并连接</button>
    </div>
  `;

  panel.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener('click', onClose));
  panel.querySelector('#cn-save')?.addEventListener('click', async () => {
    const btn = panel.querySelector('#cn-save');
    const errBox = panel.querySelector('#cn-err');
    errBox.style.display = 'none';
    const addr = panel.querySelector('#cn-addr').value.trim();
    const secret = panel.querySelector('#cn-secret').value;
    btn.disabled = true;
    btn.textContent = '连接中…';
    try {
      await onSave(addr, secret);
    } catch (e) {
      errBox.textContent = e.message || '连接失败';
      errBox.style.display = 'flex';
      btn.disabled = false;
      btn.textContent = '测试并连接';
    }
  });
}
