// NetProxy V9 HTTP + SSE API Client (OpenAPI 3.1.2)
// Reference: https://www.netproxy.store/api/

export const DEFAULT_ADDRESS = 'http://127.0.0.1:9090';
export const DEFAULT_SECRET = 'NETPROXY';

export class ApiError extends Error {
  constructor(code, message, status = 0, data = null) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code || 'api.error';
    this.status = status;
    this.data = data;
  }
}

export function loadConnectionSettings() {
  let address = DEFAULT_ADDRESS;
  let secret = DEFAULT_SECRET;
  try {
    const savedAddr = localStorage.getItem('np_api_address');
    if (savedAddr && savedAddr.trim()) address = savedAddr.trim().replace(/\/+$/, '');
    const savedSec = localStorage.getItem('np_api_secret');
    if (savedSec !== null) secret = savedSec;
  } catch {
    // ignore storage errors
  }
  return { address, secret };
}

export function saveConnectionSettings(address, secret) {
  const cleanAddr = (address || DEFAULT_ADDRESS).trim().replace(/\/+$/, '');
  const cleanSec = secret ?? '';
  try {
    localStorage.setItem('np_api_address', cleanAddr);
    localStorage.setItem('np_api_secret', cleanSec);
  } catch {
    // ignore
  }
  return { address: cleanAddr, secret: cleanSec };
}

export class NetProxyClient {
  constructor({ address = DEFAULT_ADDRESS, secret = DEFAULT_SECRET } = {}) {
    this.address = address.replace(/\/+$/, '');
    this.secret = secret;
  }

  setConnection(address, secret) {
    this.address = (address || DEFAULT_ADDRESS).trim().replace(/\/+$/, '');
    this.secret = secret ?? '';
  }

  headers(hasBody = false) {
    const h = {};
    if (this.secret) h.Authorization = `Bearer ${this.secret}`;
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
  }

  async request(path, { method = 'GET', body, timeoutMs = 10000, signal } = {}) {
    const controller = new AbortController();
    const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(new Error('timeout')), timeoutMs) : null;
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason);
      else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
    }

    try {
      const hasBody = body !== undefined;
      const res = await fetch(`${this.address}/api/v1${path}`, {
        method,
        headers: this.headers(hasBody),
        body: hasBody ? JSON.stringify(body) : undefined,
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });

      const text = await res.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // non-JSON response
      }

      if (!res.ok) {
        const code = parsed?.code || (res.status === 401 ? 'api.unauthorized' : `http.${res.status}`);
        const msg = parsed?.message || `HTTP ${res.status}`;
        throw new ApiError(code, msg, res.status, parsed?.data ?? null);
      }

      if (!parsed || parsed.schema !== 1 || !parsed.ok) {
        throw new ApiError(parsed?.code || 'api.invalid', parsed?.message || '响应格式异常', res.status, parsed?.data ?? null);
      }

      return parsed.data;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err?.name === 'AbortError') {
        throw new ApiError('api.timeout', '连接超时，请检查模块后台是否已启动');
      }
      throw new ApiError('api.connection_failed', '无法连接模块后台（127.0.0.1:9090）');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // System & Service
  getInfo() { return this.request('/info', { timeoutMs: 5000 }); }
  getService() { return this.request('/service', { timeoutMs: 5000 }); }
  startService() { return this.request('/service/start', { method: 'POST', timeoutMs: 15000 }); }
  stopService() { return this.request('/service/stop', { method: 'POST', timeoutMs: 15000 }); }
  restartService() { return this.request('/service/restart', { method: 'POST', timeoutMs: 20000 }); }
  reloadService() { return this.request('/service/reload', { method: 'POST', timeoutMs: 15000 }); }
  getMode() { return this.request('/mode'); }
  setMode(mode) { return this.request('/mode', { method: 'PUT', body: { mode } }); }

  // Policy Groups
  getPolicyGroups() { return this.request('/policy-groups'); }
  selectPolicyMember(groupTag, memberTag, coreStartedAtMillis = 0) {
    return this.request('/policy-groups/select', {
      method: 'POST',
      body: { group_tag: groupTag, member_tag: memberTag, core_started_at_millis: coreStartedAtMillis },
    });
  }
  testPolicyDelay(groupTag, coreStartedAtMillis = 0) {
    return this.request('/policy-groups/delay', {
      method: 'POST',
      body: { group_tag: groupTag, core_started_at_millis: coreStartedAtMillis },
      timeoutMs: 25000,
    });
  }

  // Catalog / Subscriptions / Nodes
  getCatalogGroups() { return this.request('/catalog/groups'); }
  getCatalogGroup(id) { return this.request(`/catalog/groups/${encodeURIComponent(id)}`); }
  getCatalogGroupSettings(id) { return this.request(`/catalog/groups/${encodeURIComponent(id)}/settings`); }
  createSubscription(payload) { return this.request('/catalog/groups', { method: 'POST', body: payload, timeoutMs: 30000 }); }
  patchCatalogGroup(id, payload) { return this.request(`/catalog/groups/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload, timeoutMs: 20000 }); }
  createLocalGroup(name) { return this.request('/catalog/local-groups', { method: 'POST', body: { name } }); }
  updateCatalogGroup(id) { return this.request(`/catalog/groups/${encodeURIComponent(id)}/update`, { method: 'POST', timeoutMs: 45000 }); }
  updateAllCatalogGroups() { return this.request('/catalog/update', { method: 'POST', timeoutMs: 60000 }); }
  deleteCatalogGroup(id) { return this.request(`/catalog/groups/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  importNodes(payload) { return this.request('/nodes/import', { method: 'POST', body: payload, timeoutMs: 20000 }); }
  exportNode(groupId, nodeTag) {
    const q = new URLSearchParams({ group_id: groupId, node_tag: nodeTag }).toString();
    return this.request(`/nodes/export?${q}`);
  }
  deleteNode(groupId, nodeTag) {
    const q = new URLSearchParams({ group_id: groupId, node_tag: nodeTag }).toString();
    return this.request(`/nodes?${q}`, { method: 'DELETE' });
  }

  // Configs (with validate -> put transaction)
  listConfigs() { return this.request('/configs'); }
  readConfig(target) { return this.request(`/configs/${encodeURIComponent(target)}`); }
  validateConfig(target, revision, content) {
    return this.request(`/configs/${encodeURIComponent(target)}/validate`, {
      method: 'POST',
      body: { revision, content },
      timeoutMs: 15000,
    });
  }
  writeConfig(target, revision, content) {
    return this.request(`/configs/${encodeURIComponent(target)}`, {
      method: 'PUT',
      body: { revision, content },
      timeoutMs: 15000,
    });
  }
  async applyConfig(target, revision, content) {
    await this.validateConfig(target, revision, content);
    return this.writeConfig(target, revision, content);
  }

  // Apps (v9.1+ uses /apps, fallback to /android/apps for v9.0) & Logs & Diagnostics
  async getApps() {
    try {
      return await this.request('/apps', { timeoutMs: 12000 });
    } catch (e) {
      if (e?.status === 404) return this.request('/android/apps', { timeoutMs: 12000 });
      throw e;
    }
  }
  getAndroidApps() { return this.getApps(); }
  getAppPolicy() { return this.request('/app-policy'); }
  getLogs(kind = 'core') { return this.request(`/logs?kind=${encodeURIComponent(kind)}`); }
  clearLogs(kind = 'core') { return this.request(`/logs?kind=${encodeURIComponent(kind)}`, { method: 'DELETE' }); }
  closeAllConnections() { return this.request('/connections', { method: 'DELETE' }); }
  closeConnection(id) { return this.request(`/connections/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  getTrafficUsage({ period = 'day', offset = 0, dimension = '', value = '' } = {}) {
    const params = { period, offset: String(offset) };
    if (dimension) {
      params.dimension = dimension;
      params.value = value;
    }
    const q = new URLSearchParams(params).toString();
    return this.request(`/traffic/usage?${q}`, { timeoutMs: 10000 });
  }
  clearTrafficUsage() { return this.request('/traffic/usage', { method: 'DELETE' }); }
  runEbpfDiagnostics(mode = 'quick') {
    return this.request('/diagnostics/ebpf', { method: 'POST', body: { mode, raw: false }, timeoutMs: 15000 });
  }

  // SSE stream via fetch (supports Authorization header)
  async watchEvents(topics, signal, onEvent) {
    const query = topics && topics.length ? `?topics=${encodeURIComponent(topics.join(','))}` : '';
    const res = await fetch(`${this.address}/api/v1/events${query}`, {
      headers: this.headers(false),
      credentials: 'omit',
      redirect: 'error',
      signal,
    });
    if (!res.ok) {
      throw new ApiError(res.status === 401 ? 'api.unauthorized' : `http.${res.status}`, `SSE HTTP ${res.status}`, res.status);
    }
    if (!res.body) throw new ApiError('api.stream_unavailable', '浏览器不支持流式响应');

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += value;
        const frames = pending.split('\n\n');
        pending = frames.pop() ?? '';
        for (const frame of frames) {
          if (!frame || frame.startsWith(':')) continue;
          let eventName = '';
          let dataLine = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event: ')) eventName = line.slice(7).trim();
            else if (line.startsWith('data: ')) dataLine = line.slice(6);
          }
          if (eventName && dataLine) {
            try {
              const payload = JSON.parse(dataLine);
              if (payload?.schema === 1 && payload?.ok) {
                onEvent(eventName, payload.data);
              }
            } catch {
              // skip malformed frame
            }
          }
        }
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
  }
}
