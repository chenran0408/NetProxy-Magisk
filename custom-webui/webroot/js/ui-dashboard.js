import { formatBytes, formatSpeed } from './config-logic.js';

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h} 小时 ${rm} 分` : `${h} 小时`;
}

function buildSparkline(samples, key, color) {
  if (!samples.length) return '';
  const maxVal = Math.max(1024, ...samples.map((s) => Math.max(s.up || 0, s.down || 0)));
  const w = 300;
  const h = 88;
  const step = samples.length > 1 ? w / (samples.length - 1) : w;
  const pts = samples.map((s, i) => {
    const x = (i * step).toFixed(1);
    const y = (h - 6 - ((s[key] || 0) / maxVal) * (h - 14)).toFixed(1);
    return `${x},${y}`;
  });
  return `<polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(' ')}" />`;
}

export function renderDashboard(container, state, actions) {
  const { connectionState, connectionError, info, status, mode, trafficHistory, latestTraffic, serviceBusy } = state;
  const rawState = status?.state || '';
  const running = rawState === 'ready' || rawState === 'running';
  const transitioning = rawState === 'starting' || rawState === 'stopping';
  const confirmed = Boolean(status && rawState);
  const statusText = !confirmed
    ? (connectionState === 'error' ? '未连接模块' : '正在检查服务状态…')
    : rawState === 'starting'
      ? '正在启动服务…'
      : rawState === 'stopping'
        ? '正在停止服务…'
        : (running ? `运行中 · ${(status.active_backend || status.configured_backend || 'sing-box').toUpperCase()}` : '服务已停止');

  const modes = mode?.available?.length ? mode.available : ['Proxy', 'Rule', 'Direct'];
  const activeMode = mode?.runtime_mode || mode?.mode || status?.outbound_mode || 'Rule';
  const modeLabel = { Proxy: '全局', Rule: '规则', Global: '全局', Direct: '直连' };

  const memPct = latestTraffic?.status?.memory_percent ?? status?.memory_percent;
  const memText = typeof memPct === 'number' ? `${memPct.toFixed(1)}%` : '—';
  const cpuPct = latestTraffic?.status?.cpu_percent ?? status?.cpu_percent ?? state.cpuPercent;
  const cpuText = typeof cpuPct === 'number' ? `${cpuPct.toFixed(1)}%` : '—';
  const upSpeed = latestTraffic?.available ? formatSpeed(latestTraffic.status?.uplink || 0) : '0 B/s';
  const downSpeed = latestTraffic?.available ? formatSpeed(latestTraffic.status?.downlink || 0) : '0 B/s';
  const upTotal = formatBytes(latestTraffic?.status?.uplink_total ?? status?.upload_total ?? 0);
  const downTotal = formatBytes(latestTraffic?.status?.download_total ?? status?.download_total ?? 0);
  const conns = latestTraffic?.status?.connections_out ?? status?.connections_out ?? 0;
  const uptimeSec = latestTraffic?.status?.uptime_seconds ?? status?.uptime_seconds;
  const uptimeText = running && uptimeSec ? formatUptime(uptimeSec) : '—';

  // Fast in-place telemetry patch so 1s SSE ticks never destroy buttons or swallow mobile taps
  const shellKey = [connectionState, connectionError, rawState, status?.active_backend, activeMode, modes.join(','), serviceBusy, info?.device_ipv4, info?.version].join('|');
  if (container.dataset.shellKey === shellKey && container.querySelector('#dash-chart')) {
    const downEl = container.querySelector('#dash-down-speed');
    const upEl = container.querySelector('#dash-up-speed');
    const chartEl = container.querySelector('#dash-chart');
    const cpuEl = container.querySelector('#dash-cpu');
    const memEl = container.querySelector('#dash-mem');
    const connsEl = container.querySelector('#dash-conns');
    const totalEl = container.querySelector('#dash-total');
    const uptimeEl = container.querySelector('#dash-uptime');
    if (downEl) downEl.textContent = `↓ ${downSpeed}`;
    if (upEl) upEl.textContent = `↑ ${upSpeed}`;
    if (chartEl) chartEl.innerHTML = buildSparkline(trafficHistory, 'down', 'var(--accent)') + buildSparkline(trafficHistory, 'up', 'var(--ok)');
    if (cpuEl) cpuEl.textContent = cpuText;
    if (memEl) memEl.textContent = memText;
    if (connsEl) connsEl.textContent = `${conns} 条活动`;
    if (totalEl) totalEl.textContent = `↑ ${upTotal} · ↓ ${downTotal}`;
    if (uptimeEl) uptimeEl.textContent = uptimeText;
    return;
  }
  container.dataset.shellKey = shellKey;

  let html = '';

  if (connectionState === 'error') {
    html += `
      <div class="banner banner-danger">
        <div>
          <div>${esc(connectionError || '无法连接到模块后台')}</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button class="btn btn-sm btn-primary" data-act="retry-conn" type="button">重试</button>
          <button class="btn btn-sm" data-act="open-conn" type="button">设置</button>
        </div>
      </div>
    `;
  }

  html += `
    <div class="card">
      <div class="kv-row">
        <div>
          <div class="card-title">服务状态</div>
          <div class="card-sub" style="margin-top:2px">${esc(statusText)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          ${running ? `<button class="btn btn-sm" data-act="restart-svc" ${serviceBusy ? 'disabled' : ''} type="button">重启</button>` : ''}
          <button class="switch ${running ? 'is-on' : ''}" data-act="toggle-svc" ${(!confirmed || serviceBusy || transitioning || connectionState !== 'connected') ? 'disabled' : ''} aria-label="切换服务状态" type="button"></button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="margin-bottom:8px">
        <div class="card-title">出站模式</div>
        <span class="card-sub">${esc(modeLabel[activeMode] || activeMode)}</span>
      </div>
      <div class="segmented">
        ${modes.map((m) => `
          <button class="seg-btn ${activeMode === m ? 'is-active' : ''}" data-act="set-mode" data-mode="${esc(m)}" ${connectionState !== 'connected' ? 'disabled' : ''} type="button">
            ${esc(modeLabel[m] || m)}
          </button>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">实时速率</div>
        <div class="card-sub">
          <span id="dash-down-speed" style="color:var(--accent);font-weight:650">↓ ${esc(downSpeed)}</span>
          &nbsp;·&nbsp;
          <span id="dash-up-speed" style="color:var(--ok);font-weight:650">↑ ${esc(upSpeed)}</span>
        </div>
      </div>
      <div class="chart-box">
        <svg id="dash-chart" class="chart-svg" viewBox="0 0 300 88" preserveAspectRatio="none">
          ${buildSparkline(trafficHistory, 'down', 'var(--accent)')}
          ${buildSparkline(trafficHistory, 'up', 'var(--ok)')}
        </svg>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-sub">处理器</div>
        <div id="dash-cpu" class="stat-value">${esc(cpuText)}</div>
      </div>
      <div class="card">
        <div class="card-sub">核心内存</div>
        <div id="dash-mem" class="stat-value">${esc(memText)}</div>
      </div>
    </div>

    <div class="grid-2">
      <button class="quick-tile" data-act="open-conns" ${connectionState !== 'connected' ? 'disabled' : ''} type="button">
        <div>
          <div class="card-title" style="font-size:14px">实时连接</div>
          <div id="dash-conns" class="card-sub">${esc(conns)} 条活动</div>
        </div>
        <span style="color:var(--accent);font-weight:700">›</span>
      </button>
      <button class="quick-tile" data-act="open-usage" ${connectionState !== 'connected' ? 'disabled' : ''} type="button">
        <div>
          <div class="card-title" style="font-size:14px">流量统计</div>
          <div class="card-sub">应用 / 域名排行</div>
        </div>
        <span style="color:var(--accent);font-weight:700">›</span>
      </button>
    </div>

    <div class="card">
      <div class="kv-list">
        <div class="kv-row">
          <span class="kv-label">累计流量</span>
          <span id="dash-total" class="kv-val">↑ ${esc(upTotal)} · ↓ ${esc(downTotal)}</span>
        </div>
        <div class="kv-row">
          <span class="kv-label">运行时长</span>
          <span id="dash-uptime" class="kv-val">${esc(uptimeText)}</span>
        </div>
        <div class="kv-row">
          <span class="kv-label">内网 IP</span>
          <span class="kv-val">${esc(info?.device_ipv4 || '暂不可用')}</span>
        </div>
        <div class="kv-row">
          <span class="kv-label">模块版本</span>
          <span class="kv-val">${esc(info?.version || '—')}</span>
        </div>
      </div>
    </div>
  `;

  container.innerHTML = html;

  container.querySelector('[data-act="retry-conn"]')?.addEventListener('click', () => actions.reconnect());
  container.querySelector('[data-act="open-conn"]')?.addEventListener('click', () => actions.openConnectionSheet());
  container.querySelector('[data-act="open-conns"]')?.addEventListener('click', () => actions.openConnectionsSheet());
  container.querySelector('[data-act="open-usage"]')?.addEventListener('click', () => actions.openTrafficUsageSheet());
  container.querySelector('[data-act="toggle-svc"]')?.addEventListener('click', () => actions.toggleService(!running));
  container.querySelector('[data-act="restart-svc"]')?.addEventListener('click', () => actions.restartService());
  container.querySelectorAll('[data-act="set-mode"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setMode(btn.dataset.mode));
  });
}
