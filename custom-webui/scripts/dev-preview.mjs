// Local static + Mock NetProxy V9 API server for fast browser preview & verification
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEBROOT = path.resolve(__dirname, '../webroot');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const mockState = {
  mode: 'Rule',
  running: true,
  coreStarted: Date.now() - 3600_000,
  outboundsRevision: 'rev-out-1',
  outbounds: [
    { tag: 'Proxy', type: 'selector', outbounds: ['Auto', 'direct'], use_all_providers: true, default: 'Auto' },
    { tag: 'Auto', type: 'urltest', use_all_providers: true },
    { tag: 'AI', type: 'selector', outbounds: ['AI Auto'], use_all_providers: true, include: '美国|US|新加坡|SG', default: 'AI Auto' },
    { tag: 'AI Auto', type: 'urltest', use_all_providers: true, include: '美国|US|新加坡|SG' },
    { tag: 'direct', type: 'direct' },
    { tag: 'block', type: 'block' },
  ],
  selected: { Proxy: 'Auto', Auto: '🇭🇰 香港高速 01', AI: 'AI Auto', 'AI Auto': '🇸🇬 新加坡 BGP 02' },
  mainRevision: 'rev-cfg-1',
  mainConfig: {
    dns: { rules: [{ clash_mode: 'Direct', server: 'dns-direct' }] },
    route: {
      rule_set: [{ tag: 'geosite-cn' }, { tag: 'geosite-apple-cn' }],
      rules: [
        { action: 'sniff' },
        { package_name: ['com.openai.chatgpt', 'com.google.android.apps.bard'], outbound: 'AI' },
        { package_name: ['com.google.android.youtube'], outbound: 'Proxy' },
        { rule_set: ['geosite-cn'], outbound: 'direct' },
      ],
    },
  },
};

function ok(data) {
  return JSON.stringify({ schema: 1, ok: true, code: 'ok', message: 'ok', data });
}

function buildGroups() {
  const nodes = [
    { tag: '🇭🇰 香港高速 01', type: 'vless', display_name: '🇭🇰 香港高速 01', url_test_delay: 48 },
    { tag: '🇯🇵 日本东京 01', type: 'vless', display_name: '🇯🇵 日本东京 01', url_test_delay: 79 },
    { tag: '🇸🇬 新加坡 BGP 02', type: 'trojan', display_name: '🇸🇬 新加坡 BGP 02', url_test_delay: 64 },
    { tag: '🇺🇸 美国硅谷 03', type: 'vless', display_name: '🇺🇸 美国硅谷 03', url_test_delay: 168 },
  ];
  return {
    live: mockState.running,
    core_started_at_millis: mockState.coreStarted,
    config_revision: mockState.outboundsRevision,
    can_select_offline: true,
    groups: mockState.outbounds
      .filter((o) => o.type === 'selector' || o.type === 'urltest')
      .map((g) => {
        const extra = (g.outbounds || []).map((t) => ({ tag: t, type: t.includes('Auto') ? 'urltest' : t, display_name: t, url_test_delay: 0 }));
        const matched = g.include ? nodes.filter((n) => new RegExp(g.include, 'i').test(n.tag)) : nodes;
        return {
          tag: g.tag,
          type: g.type,
          selectable: g.type === 'selector',
          selected: mockState.selected[g.tag] || extra[0]?.tag || matched[0]?.tag || '',
          configured_default: g.default || '',
          items: [...extra, ...matched],
        };
      }),
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (url.pathname.startsWith('/api/v1/')) {
    const p = url.pathname.slice('/api/v1'.length);
    if (p === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      const send = (ev, data) => res.write(`event: ${ev}\ndata: ${ok(data)}\n\n`);
      send('status', { state: mockState.running ? 'running' : 'stopped', active_backend: 'ebpf', core_started_at_millis: mockState.coreStarted, outbound_mode: mockState.mode, memory_percent: 1.4, connections_out: 18, upload_total: 128_000_000, download_total: 1_420_000_000 });
      const iv = setInterval(() => {
        send('traffic', {
          available: mockState.running,
          started_at_millis: mockState.coreStarted,
          status: {
            memory_percent: 1.4,
            connections_out: 14 + Math.floor(Math.random() * 10),
            uplink: 12_000 + Math.floor(Math.random() * 180_000),
            downlink: 240_000 + Math.floor(Math.random() * 2_400_000),
            uplink_total: 128_000_000,
            download_total: 1_420_000_000,
          },
        });
      }, 1000);
      req.on('close', () => clearInterval(iv));
      return;
    }

    let body = '';
    for await (const chunk of req) body += chunk;
    const jsonBody = body ? JSON.parse(body) : null;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (p === '/info') return res.end(ok({ api_version: 1, version: '9.0.0-alpha.5', platform: 'android', device_ipv4: '192.168.31.108', capabilities: {} }));
    if (p === '/service') return res.end(ok({ state: mockState.running ? 'ready' : 'stopped', active_backend: 'ebpf', core_started_at_millis: mockState.coreStarted, outbound_mode: mockState.mode, memory_percent: 1.4, connections_out: 18, upload_total: 128_000_000, download_total: 1_420_000_000 }));
    if (p === '/service/start') { mockState.running = true; return res.end(ok({ state: 'ready' })); }
    if (p === '/service/stop') { mockState.running = false; return res.end(ok({ state: 'stopped' })); }
    if (p === '/service/restart') { mockState.running = true; return res.end(ok({ state: 'ready' })); }
    if (p === '/mode' && req.method === 'GET') return res.end(ok({ mode: mockState.mode, runtime_mode: mockState.mode, available: ['Proxy', 'Rule', 'Direct'] }));
    if (p === '/mode' && req.method === 'PUT') { mockState.mode = jsonBody.mode; return res.end(ok({ mode: mockState.mode, runtime_mode: mockState.mode, available: ['Proxy', 'Rule', 'Direct'] })); }
    if (p === '/policy-groups') return res.end(ok(buildGroups()));
    if (p === '/policy-groups/select') { mockState.selected[jsonBody.group_tag] = jsonBody.member_tag; return res.end(ok({})); }
    if (p === '/policy-groups/delay') return res.end(ok({}));
    if (p === '/catalog/groups' && req.method === 'GET') return res.end(ok([{ id: 'sub-1', name: '主力订阅', runtime_tag: 'sub-1', type: 'subscription', node_count: 42, usage: { upload: 12_000_000_000, download: 86_000_000_000, total: 500_000_000_000 } }]));
    if (p === '/apps' || p === '/android/apps') return res.end(ok({ users: [{ apps: [
      { package_name: 'com.openai.chatgpt', label: 'ChatGPT', system: false, domestic: false },
      { package_name: 'com.google.android.apps.bard', label: 'Gemini', system: false, domestic: false },
      { package_name: 'com.google.android.youtube', label: 'YouTube', system: false, domestic: false },
      { package_name: 'com.android.gms', label: 'Google Play 服务', system: true, domestic: false },
      { package_name: 'com.android.vending', label: 'Google Play 商店', system: false, domestic: false },
      { package_name: 'com.google.android.googlequicksearchbox', label: 'Google', system: false, domestic: false },
      { package_name: 'org.telegram.messenger', label: 'Telegram', system: false, domestic: false },
      { package_name: 'com.tencent.mm', label: '微信', system: false, domestic: true },
    ] }] }));
    if (p === '/traffic/usage' && req.method === 'GET') return res.end(ok({ enabled: true, online: true, total: { upload: 120_000_000, download: 1_280_000_000 }, direct: { upload: 40_000_000, download: 360_000_000 }, apps: [{ name: 'YouTube', upload: 10_000_000, download: 620_000_000 }, { name: 'ChatGPT', upload: 8_000_000, download: 45_000_000 }], domains: [{ name: 'googlevideo.com', upload: 5_000_000, download: 580_000_000 }], nodes: [{ name: '🇭🇰 香港高速 01', upload: 80_000_000, download: 920_000_000 }] }));
    if (p === '/configs/inbound%2Febpf' && req.method === 'GET') return res.end(ok({ target: 'inbound/ebpf', revision: 'rev-ebpf-1', content: JSON.stringify({ ebpf: { local: { ipv6: true, dns_mode: 'hijack' }, shared: { enabled: false, interface: ['wlan2'] } } }, null, 2) }));
    if (p === '/configs/inbound%2Ftun' && req.method === 'GET') return res.end(ok({ target: 'inbound/tun', revision: 'rev-tun-1', content: JSON.stringify({ tun: { auto_redirect: true, dns_mode: 'hijack' } }, null, 2) }));
    if (p === '/configs/inbound%2Fapp' && req.method === 'GET') return res.end(ok({ target: 'inbound/app', revision: 'rev-app-1', content: JSON.stringify({ app: { enabled: false, mode: 'blacklist', proxy_apps: [], bypass_apps: [] } }, null, 2) }));
    if (p === '/configs/netproxy%2Fauto_start' && req.method === 'GET') return res.end(ok({ target: 'netproxy/auto_start', revision: 'rev-as-1', content: JSON.stringify({ auto_start: true }, null, 2) }));
    if (p === '/configs/singbox%2Foutbounds' && req.method === 'GET') return res.end(ok({ target: 'singbox/outbounds', revision: mockState.outboundsRevision, content: JSON.stringify(mockState.outbounds, null, 2) }));
    if (p === '/configs/singbox%2Foutbounds/validate') return res.end(ok({ valid: true }));
    if (p === '/configs/singbox%2Foutbounds' && req.method === 'PUT') { mockState.outbounds = JSON.parse(jsonBody.content); mockState.outboundsRevision = 'rev-out-' + Date.now(); return res.end(ok({ revision: mockState.outboundsRevision })); }
    if (p === '/configs/singbox%2Fconfig.json' && req.method === 'GET') return res.end(ok({ target: 'singbox/config.json', revision: mockState.mainRevision, content: JSON.stringify(mockState.mainConfig, null, 2) }));
    if (p === '/configs/singbox%2Fconfig.json/validate') return res.end(ok({ valid: true }));
    if (p === '/configs/singbox%2Fconfig.json' && req.method === 'PUT') { mockState.mainConfig = JSON.parse(jsonBody.content); mockState.mainRevision = 'rev-cfg-' + Date.now(); return res.end(ok({ revision: mockState.mainRevision })); }
    if (p === '/logs') return res.end(ok({ kind: 'core', content: '[INFO] sing-box started (ebpf)\n[INFO] inbound/tun ready' }));

    res.writeHead(404);
    return res.end(JSON.stringify({ schema: 1, ok: false, code: 'api.not_found', message: 'Not Found' }));
  }

  // Static files from webroot
  const rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.resolve(WEBROOT, '.' + rel);
  if (!full.startsWith(WEBROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`NetProxy-WebUI preview running at http://127.0.0.1:${PORT}`);
});
