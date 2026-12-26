// Pure business logic for NetProxy-WebUI:
// - Region quick-filter chips & regex synthesis
// - Unified Policy Groups (Selector + auto-generated `<tag> Auto` urltest without `direct`)
// - Hiding redundant Auto subgroups & inline resolving active node + latency
// - Native sing-box routing rules editing + ChatGPT/Gemini Google core dependency completion
// - Proxy-side IPv6 AAAA DNS block rule toggle

export const DEFAULT_EXCLUDE_REGEX = '剩余流量|套餐到期|到期时间|过期|官网|群组|频道|重置|通知|续费|地址|距离下次|导航页|备用|防失联';

export const REGION_PRESETS = [
  { id: 'HK', label: '香港', pattern: '香港|港|HK|Hong\\s?Kong|🇭🇰' },
  { id: 'TW', label: '台湾', pattern: '台湾|台灣|台|TW|Taiwan|🇹🇼' },
  { id: 'JP', label: '日本', pattern: '日本|日|JP|Japan|东京|大阪|🇯🇵' },
  { id: 'SG', label: '新加坡', pattern: '新加坡|狮城|坡|SG|Singapore|🇸🇬' },
  { id: 'US', label: '美国', pattern: '美国|美國|美|US|USA|United\\s?States|🇺🇸' },
  { id: 'KR', label: '韩国', pattern: '韩国|韓國|韩|KR|Korea|首尔|🇰🇷' },
  { id: 'UK', label: '英国', pattern: '英国|英國|英|UK|GB|Britain|London|🇬🇧' },
  { id: 'DE', label: '德国', pattern: '德国|德國|德|DE|Germany|法兰克福|🇩🇪' },
];

export const AI_CORE_PACKAGES = [
  'com.openai.chatgpt',
  'com.google.android.apps.bard',
  'com.google.android.googlequicksearchbox',
  'com.android.gms',
  'com.android.vending',
];

export const AI_TRIGGER_PACKAGES = new Set([
  'com.openai.chatgpt',
  'com.google.android.apps.bard',
  'com.anthropic.claude',
]);

export function autoSubgroupTag(tag) {
  return tag === 'Proxy' ? 'Auto' : `${tag} Auto`;
}

export function buildRegionRegex(selectedRegionIds) {
  const active = REGION_PRESETS.filter((r) => selectedRegionIds.includes(r.id));
  if (active.length === 0) return '';
  return active.map((r) => r.pattern).join('|');
}

export function detectSelectedRegions(includeRegex) {
  if (!includeRegex || !includeRegex.trim()) return [];
  const text = includeRegex;
  return REGION_PRESETS
    .filter((r) => text.includes(r.pattern) || new RegExp(`(^|\\|)(${r.label}|${r.id})(\\||$)`, 'i').test(text))
    .map((r) => r.id);
}

/**
 * Identify urltest subgroups that are referenced by a selector group so the Policy view
 * and Routing target dropdown can hide redundant Auto subgroups.
 */
export function findReferencedAutoSubgroups(groups) {
  const byTag = new Map((groups || []).map((g) => [g.tag, g]));
  const hidden = new Set();
  for (const g of groups || []) {
    if (g.type !== 'selector') continue;
    for (const item of g.items || []) {
      const child = byTag.get(item.tag);
      if (child && child.type === 'urltest') {
        hidden.add(child.tag);
      }
    }
  }
  return hidden;
}

/**
 * Resolve the effective leaf node & delay for a group (following urltest/selector chains up to depth 4).
 */
export function resolveEffectiveSelection(group, allGroups, delayCache = new Map()) {
  const byTag = new Map((allGroups || []).map((g) => [g.tag, g]));
  let current = group;
  let selectedTag = current?.selected || current?.configured_default || '';
  const chain = [];
  for (let depth = 0; depth < 4 && selectedTag; depth++) {
    chain.push(selectedTag);
    const next = byTag.get(selectedTag);
    if (!next || next === current) break;
    current = next;
    selectedTag = next.selected || next.configured_default || '';
  }

  let delay = 0;
  const leafTag = chain[chain.length - 1] || '';
  const parentGroup = chain.length >= 2 ? byTag.get(chain[chain.length - 2]) : group;
  const leafItem = (parentGroup?.items || []).find((i) => i.tag === leafTag);
  if (leafItem && leafItem.url_test_delay > 0) {
    delay = leafItem.url_test_delay;
  } else if (delayCache.has(leafTag)) {
    delay = delayCache.get(leafTag) || 0;
  }

  return {
    directSelected: group?.selected || group?.configured_default || '',
    leafTag,
    viaAuto: chain.length > 1 && byTag.get(chain[0])?.type === 'urltest',
    chain,
    delay,
  };
}

/**
 * Update `singbox/outbounds` JSON for creating/editing a unified policy group:
 * - Always creates/keeps a `selector` main group
 * - When `includeAuto` is true, creates/updates `<tag> Auto` (`urltest`) with `direct` stripped from outbounds
 *   and ensures `<tag> Auto` is the first member (and default if no explicit default set).
 */
export function applyPolicyGroupDraft(outboundsJsonText, draft) {
  const parsed = JSON.parse(outboundsJsonText);
  const isWrapped = !Array.isArray(parsed) && Array.isArray(parsed.outbounds);
  const list = isWrapped ? [...parsed.outbounds] : (Array.isArray(parsed) ? [...parsed] : []);

  const tag = (draft.originalTag || draft.tag || '').trim();
  if (!tag) throw new Error('策略组名称不能为空');

  const autoTag = autoSubgroupTag(tag);
  const includeAuto = draft.includeAuto !== false;
  const providers = (draft.providers || []).filter(Boolean);
  const useAll = Boolean(draft.useAll);
  const include = (draft.include || '').trim();
  const exclude = (draft.exclude || '').trim();
  const rawOutbounds = (draft.outbounds || []).filter((x) => x && x !== tag && x !== autoTag);

  const mainIdx = list.findIndex((o) => o && o.tag === tag);
  const existingMain = mainIdx >= 0 ? list[mainIdx] : null;
  if (!draft.originalTag && existingMain) {
    throw new Error(`策略组「${tag}」已存在`);
  }

  // Build / update / remove paired Auto urltest subgroup
  const autoIdx = list.findIndex((o) => o && o.tag === autoTag);
  const urltestOutbounds = rawOutbounds.filter((x) => x !== 'direct' && x !== 'block');

  if (includeAuto) {
    const existingAuto = autoIdx >= 0 ? list[autoIdx] : {};
    const autoObj = {
      ...existingAuto,
      tag: autoTag,
      type: 'urltest',
      url: existingAuto.url || 'https://www.gstatic.com/generate_204',
      interval: existingAuto.interval || '5m',
      tolerance: existingAuto.tolerance ?? 50,
    };
    if (urltestOutbounds.length > 0) autoObj.outbounds = urltestOutbounds;
    else delete autoObj.outbounds;

    if (useAll) {
      autoObj.use_all_providers = true;
      delete autoObj.providers;
    } else {
      delete autoObj.use_all_providers;
      if (providers.length > 0) autoObj.providers = providers;
      else delete autoObj.providers;
    }

    if (include) autoObj.include = include;
    else delete autoObj.include;
    if (exclude) autoObj.exclude = exclude;
    else delete autoObj.exclude;

    if (autoIdx >= 0) list[autoIdx] = autoObj;
    else list.push(autoObj);
  } else if (autoIdx >= 0 && list[autoIdx]?.type === 'urltest') {
    // Only remove auto subgroup if user explicitly turned off auto for this group
    list.splice(autoIdx, 1);
  }

  const selectorOutbounds = includeAuto ? [autoTag, ...rawOutbounds] : [...rawOutbounds];
  const defaultMember = (draft.defaultMember || '').trim() || (includeAuto ? autoTag : (selectorOutbounds[0] || ''));

  const mainObj = {
    ...(existingMain || {}),
    tag,
    type: 'selector',
  };
  if (selectorOutbounds.length > 0) mainObj.outbounds = selectorOutbounds;
  else delete mainObj.outbounds;

  if (useAll) {
    mainObj.use_all_providers = true;
    delete mainObj.providers;
  } else {
    delete mainObj.use_all_providers;
    if (providers.length > 0) mainObj.providers = providers;
    else delete mainObj.providers;
  }

  if (include) mainObj.include = include;
  else delete mainObj.include;
  if (exclude) mainObj.exclude = exclude;
  else delete mainObj.exclude;
  if (defaultMember) mainObj.default = defaultMember;
  else delete mainObj.default;

  // Re-find mainIdx in case splice shifted indices
  const finalMainIdx = list.findIndex((o) => o && o.tag === tag);
  if (finalMainIdx >= 0) list[finalMainIdx] = mainObj;
  else {
    // Insert right before Auto subgroup or at top of custom groups
    const newAutoIdx = list.findIndex((o) => o && o.tag === autoTag);
    if (newAutoIdx >= 0) list.splice(newAutoIdx, 0, mainObj);
    else list.push(mainObj);
  }

  const nextDoc = isWrapped ? { ...parsed, outbounds: list } : list;
  return JSON.stringify(nextDoc, null, 2);
}

export function deletePolicyGroup(outboundsJsonText, tag) {
  const parsed = JSON.parse(outboundsJsonText);
  const isWrapped = !Array.isArray(parsed) && Array.isArray(parsed.outbounds);
  const list = isWrapped ? [...parsed.outbounds] : (Array.isArray(parsed) ? [...parsed] : []);
  const autoTag = autoSubgroupTag(tag);

  const filtered = list.filter((o) => o && o.tag !== tag && !(o.tag === autoTag && o.type === 'urltest'));
  const nextDoc = isWrapped ? { ...parsed, outbounds: filtered } : filtered;
  return JSON.stringify(nextDoc, null, 2);
}

/**
 * Remove placeholder `block` / `direct` from urltest groups once real providers/nodes exist,
 * preventing Auto from ever falling back to block or direct.
 */
export function stripInvalidUrltestMembers(outboundsJsonText) {
  const parsed = JSON.parse(outboundsJsonText);
  const isWrapped = !Array.isArray(parsed) && Array.isArray(parsed.outbounds);
  const list = isWrapped ? [...parsed.outbounds] : (Array.isArray(parsed) ? [...parsed] : []);
  let changed = false;

  const updated = list.map((o) => {
    if (!o || o.type !== 'urltest' || !Array.isArray(o.outbounds)) return o;
    const hasProviders = o.use_all_providers === true || (Array.isArray(o.providers) && o.providers.length > 0);
    const filtered = o.outbounds.filter((m) => m !== 'block' && m !== 'direct');
    if (filtered.length === o.outbounds.length) return o;
    if (filtered.length === 0 && !hasProviders) return o;
    changed = true;
    const copy = { ...o };
    if (filtered.length > 0) copy.outbounds = filtered;
    else delete copy.outbounds;
    return copy;
  });

  const nextDoc = isWrapped ? { ...parsed, outbounds: updated } : updated;
  return { changed, content: JSON.stringify(nextDoc, null, 2) };
}

// === Native Routing Rules (singbox/config.json) ===

export const SIMPLE_RULE_FIELDS = [
  { key: 'package_name', label: '按应用' },
  { key: 'domain_suffix', label: '域名后缀' },
  { key: 'domain', label: '完整域名' },
  { key: 'domain_keyword', label: '域名关键词' },
  { key: 'ip_cidr', label: 'IP 段 (CIDR)' },
  { key: 'port', label: '端口' },
];

export function extractEditableRouteRules(configJsonText) {
  const root = JSON.parse(configJsonText);
  const rules = Array.isArray(root?.route?.rules) ? root.route.rules : [];
  const items = [];
  rules.forEach((rule, index) => {
    if (!rule || typeof rule !== 'object') return;
    // Skip system/builtin rules (sniff, hijack-dns, clash_mode, rule_set, ip_is_private)
    if (rule.action && rule.action !== 'route' && rule.action !== 'reject') return;
    if (rule.clash_mode || rule.rule_set || rule.ip_is_private || rule.protocol) return;
    const matchedField = SIMPLE_RULE_FIELDS.find((f) => rule[f.key] !== undefined);
    if (!matchedField) return;
    const rawVals = Array.isArray(rule[matchedField.key]) ? rule[matchedField.key] : [rule[matchedField.key]];
    const values = rawVals.map((v) => String(v)).filter(Boolean);
    if (values.length === 0) return;

    const target = rule.action === 'reject' ? 'block' : (rule.outbound || 'Proxy');
    items.push({ index, field: matchedField.key, values, target, raw: rule });
  });
  return { root, rules, items };
}

export function upsertNativeRouteRule(configJsonText, { editIndex = null, field, values, target }) {
  const root = JSON.parse(configJsonText);
  if (!root.route) root.route = {};
  if (!Array.isArray(root.route.rules)) root.route.rules = [];

  const cleanValues = [...new Set((values || []).map((v) => String(v).trim()).filter(Boolean))];
  if (cleanValues.length === 0) throw new Error('至少需要填写一项匹配内容');

  const typedValues = field === 'port' ? cleanValues.map((v) => Number.parseInt(v, 10)).filter((n) => n >= 1 && n <= 65535) : cleanValues;
  if (typedValues.length === 0) throw new Error('端口必须为 1–65535 之间的整数');

  const newRule = { [field]: typedValues };
  if (target === 'block') {
    newRule.action = 'reject';
  } else {
    newRule.outbound = target;
  }

  if (editIndex !== null && editIndex >= 0 && editIndex < root.route.rules.length) {
    root.route.rules[editIndex] = newRule;
  } else {
    // Insert right after builtin priority rules (sniff/hijack-dns/clash_mode) and before rule_set/catch-all
    let insertAt = root.route.rules.findIndex((r) => r && (r.rule_set || r.ip_is_private));
    if (insertAt < 0) insertAt = root.route.rules.length;
    root.route.rules.splice(insertAt, 0, newRule);
  }

  return JSON.stringify(root, null, 2);
}

export function deleteNativeRouteRule(configJsonText, index) {
  const root = JSON.parse(configJsonText);
  if (!Array.isArray(root?.route?.rules) || index < 0 || index >= root.route.rules.length) {
    throw new Error('规则不存在');
  }
  root.route.rules.splice(index, 1);
  return JSON.stringify(root, null, 2);
}

export function missingAiCorePackages(selectedPackages, targetTag = '') {
  const set = new Set(selectedPackages || []);
  const looksLikeAi = [...set].some((p) => AI_TRIGGER_PACKAGES.has(p)) || /\bai\b|gpt|gemini|claude/i.test(targetTag);
  if (!looksLikeAi) return [];
  return AI_CORE_PACKAGES.filter((p) => !set.has(p));
}

// === Proxy-Side IPv6 AAAA DNS Block Policy (sing-box 1.14+ native) ===

function collectRuleSetTags(root) {
  const tags = new Set();
  for (const rs of (Array.isArray(root?.route?.rule_set) ? root.route.rule_set : [])) {
    if (!rs) continue;
    if (Array.isArray(rs.tag)) rs.tag.forEach((t) => { if (t) tags.add(t); });
    else if (typeof rs.tag === 'string' && rs.tag) tags.add(rs.tag);
  }
  return tags;
}

function isProxyIpv6BlockRule(rule) {
  if (!rule || rule.type !== 'logical' || rule.mode !== 'and') return false;
  if (rule.action !== 'predefined' || rule.rcode !== 'NOERROR') return false;
  const sub = Array.isArray(rule.rules) ? rule.rules : [];
  return sub.some((r) => r && (r.query_type === 'AAAA' || (Array.isArray(r.query_type) && r.query_type.includes('AAAA'))));
}

export function hasProxyIpv6Block(configJsonText) {
  try {
    const root = JSON.parse(configJsonText);
    const rules = Array.isArray(root?.dns?.rules) ? root.dns.rules : [];
    return rules.some(isProxyIpv6BlockRule);
  } catch {
    return false;
  }
}

export function setProxyIpv6Block(configJsonText, enabled) {
  const root = JSON.parse(configJsonText);
  if (!root.dns) root.dns = {};
  if (!Array.isArray(root.dns.rules)) root.dns.rules = [];

  root.dns.rules = root.dns.rules.filter((r) => !isProxyIpv6BlockRule(r));

  if (enabled) {
    const existingRuleSets = collectRuleSetTags(root);
    const directSets = ['geosite/cn', 'geosite/apple-cn', 'geosite-cn', 'geosite-apple-cn', 'geosite-geolocation-cn', 'geoip/cn', 'geoip-cn'].filter((t) => existingRuleSets.has(t));

    const subRules = [
      { query_type: 'AAAA' },
      { clash_mode: 'Direct', invert: true },
    ];
    if (directSets.length > 0) {
      subRules.push({ rule_set: directSets, invert: true });
    }

    const blockRule = {
      type: 'logical',
      mode: 'and',
      rules: subRules,
      action: 'predefined',
      rcode: 'NOERROR',
    };

    root.dns.rules.push(blockRule);
  }

  return JSON.stringify(root, null, 2);
}

// === Ad-Block Toggle (AWAvenue + geosite/category-ads-all) ===

const AD_RULE_SETS = ['Ads_AWAvenue', 'geosite/category-ads-all', 'geosite-category-ads-all'];

function isAdRejectRule(rule) {
  if (!rule || rule.action !== 'reject') return false;
  const rs = Array.isArray(rule.rule_set) ? rule.rule_set : (typeof rule.rule_set === 'string' ? [rule.rule_set] : []);
  return rs.length > 0 && rs.every((t) => AD_RULE_SETS.includes(t));
}

export function hasAdBlock(configJsonText) {
  try {
    const root = JSON.parse(configJsonText);
    const routeRules = Array.isArray(root?.route?.rules) ? root.route.rules : [];
    const dnsRules = Array.isArray(root?.dns?.rules) ? root.dns.rules : [];
    return routeRules.some(isAdRejectRule) || dnsRules.some(isAdRejectRule);
  } catch {
    return false;
  }
}

export function setAdBlock(configJsonText, enabled) {
  const root = JSON.parse(configJsonText);
  if (!root.route) root.route = {};
  if (!Array.isArray(root.route.rules)) root.route.rules = [];
  if (!root.dns) root.dns = {};
  if (!Array.isArray(root.dns.rules)) root.dns.rules = [];

  root.route.rules = root.route.rules.filter((r) => !isAdRejectRule(r));
  root.dns.rules = root.dns.rules.filter((r) => !isAdRejectRule(r));

  if (enabled) {
    const existing = collectRuleSetTags(root);
    const routeSets = ['Ads_AWAvenue', 'geosite/category-ads-all', 'geosite-category-ads-all'].filter((t) => existing.has(t));
    const dnsSet = existing.has('geosite/category-ads-all')
      ? 'geosite/category-ads-all'
      : (existing.has('geosite-category-ads-all') ? 'geosite-category-ads-all' : null);

    if (routeSets.length > 0) {
      let ins = root.route.rules.findIndex((r) => r && r.rule_set);
      if (ins < 0) ins = root.route.rules.length;
      root.route.rules.splice(ins, 0, {
        rule_set: routeSets.length === 1 ? routeSets[0] : routeSets,
        action: 'reject',
      });
    }
    if (dnsSet) {
      let dnsIns = root.dns.rules.findIndex((r) => r && !r.clash_mode);
      if (dnsIns < 0) dnsIns = root.dns.rules.length;
      root.dns.rules.splice(dnsIns, 0, {
        rule_set: dnsSet,
        action: 'reject',
        no_drop: true,
      });
    }
  }

  return JSON.stringify(root, null, 2);
}

// === Formatting helpers ===

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = n / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[i]}`;
}

export function formatSpeed(bytesPerSec) {
  return `${formatBytes(bytesPerSec)}/s`;
}

export function delayClass(ms) {
  if (!ms || ms <= 0) return '';
  if (ms < 180) return 'delay-fast';
  if (ms < 450) return 'delay-mid';
  return 'delay-slow';
}
