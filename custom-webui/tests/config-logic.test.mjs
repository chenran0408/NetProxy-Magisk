import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPolicyGroupDraft,
  buildRegionRegex,
  deleteNativeRouteRule,
  deletePolicyGroup,
  detectSelectedRegions,
  extractEditableRouteRules,
  findReferencedAutoSubgroups,
  hasAdBlock,
  hasProxyIpv6Block,
  missingAiCorePackages,
  resolveEffectiveSelection,
  setAdBlock,
  setProxyIpv6Block,
  stripInvalidUrltestMembers,
  upsertNativeRouteRule,
} from '../webroot/js/config-logic.js';

test('region regex synthesis and detection', () => {
  const regex = buildRegionRegex(['HK', 'SG']);
  assert.ok(regex.includes('香港'));
  assert.ok(regex.includes('新加坡'));
  const detected = detectSelectedRegions(regex);
  assert.deepEqual(detected, ['HK', 'SG']);
});

test('unified policy group creates selector + Auto urltest without direct', () => {
  const base = JSON.stringify([
    { tag: 'Proxy', type: 'selector', outbounds: ['Auto', 'direct'], use_all_providers: true },
    { tag: 'Auto', type: 'urltest', use_all_providers: true },
    { tag: 'direct', type: 'direct' },
  ]);

  const updated = JSON.parse(applyPolicyGroupDraft(base, {
    tag: 'AI',
    includeAuto: true,
    useAll: true,
    include: buildRegionRegex(['US', 'SG']),
    outbounds: ['direct'],
  }));

  const ai = updated.find((o) => o.tag === 'AI');
  const aiAuto = updated.find((o) => o.tag === 'AI Auto');
  assert.equal(ai.type, 'selector');
  assert.equal(ai.default, 'AI Auto');
  assert.ok(ai.outbounds.includes('AI Auto'));
  assert.equal(aiAuto.type, 'urltest');
  assert.equal(aiAuto.outbounds, undefined); // direct stripped!
  assert.ok(aiAuto.include.includes('美国'));

  const afterDel = JSON.parse(deletePolicyGroup(JSON.stringify(updated), 'AI'));
  assert.equal(afterDel.find((o) => o.tag === 'AI'), undefined);
  assert.equal(afterDel.find((o) => o.tag === 'AI Auto'), undefined);
});

test('hide redundant Auto subgroups and resolve effective leaf node', () => {
  const groups = [
    {
      tag: 'Proxy',
      type: 'selector',
      selected: 'Auto',
      items: [
        { tag: 'Auto', type: 'urltest', url_test_delay: 0 },
        { tag: 'HK-01', type: 'vless', url_test_delay: 52 },
      ],
    },
    {
      tag: 'Auto',
      type: 'urltest',
      selected: 'HK-01',
      items: [{ tag: 'HK-01', type: 'vless', url_test_delay: 52 }],
    },
  ];
  const hidden = findReferencedAutoSubgroups(groups);
  assert.equal(hidden.has('Auto'), true);
  assert.equal(hidden.has('Proxy'), false);

  const resolved = resolveEffectiveSelection(groups[0], groups);
  assert.equal(resolved.viaAuto, true);
  assert.equal(resolved.leafTag, 'HK-01');
  assert.equal(resolved.delay, 52);
});

test('native routing rules upsert, edit target, delete, and AI core dependency detection', () => {
  const baseCfg = JSON.stringify({
    route: {
      rules: [
        { action: 'sniff' },
        { rule_set: ['geosite-cn'], outbound: 'direct' },
      ],
    },
  });

  const added = upsertNativeRouteRule(baseCfg, {
    field: 'package_name',
    values: ['com.google.android.youtube'],
    target: 'Proxy',
  });
  let extracted = extractEditableRouteRules(added);
  assert.equal(extracted.items.length, 1);
  assert.equal(extracted.items[0].index, 1); // inserted before geosite-cn
  assert.equal(extracted.items[0].target, 'Proxy');

  const moved = upsertNativeRouteRule(added, {
    editIndex: 1,
    field: 'package_name',
    values: ['com.google.android.youtube'],
    target: 'HK',
  });
  extracted = extractEditableRouteRules(moved);
  assert.equal(extracted.items[0].target, 'HK');

  const removed = deleteNativeRouteRule(moved, 1);
  assert.equal(extractEditableRouteRules(removed).items.length, 0);

  const missing = missingAiCorePackages(['com.openai.chatgpt'], 'AI');
  assert.equal(missing.length, 4);
  assert.ok(missing.includes('com.android.vending'));
});

test('proxy-side IPv6 AAAA DNS block toggle', () => {
  const baseCfg = JSON.stringify({
    dns: { rules: [{ clash_mode: 'Direct', server: 'dns-direct' }] },
    route: { rule_set: [{ tag: 'geosite-cn' }, { tag: 'geosite-apple-cn' }] },
  });

  assert.equal(hasProxyIpv6Block(baseCfg), false);
  const enabled = setProxyIpv6Block(baseCfg, true);
  assert.equal(hasProxyIpv6Block(enabled), true);

  const parsed = JSON.parse(enabled);
  const blockRule = parsed.dns.rules.find((r) => r.type === 'logical');
  assert.equal(blockRule.action, 'predefined');
  assert.equal(blockRule.rcode, 'NOERROR');
  assert.ok(blockRule.rules.some((r) => r.query_type === 'AAAA'));
  assert.ok(blockRule.rules.some((r) => Array.isArray(r.rule_set) && r.rule_set.includes('geosite-cn')));

  const disabled = setProxyIpv6Block(enabled, false);
  assert.equal(hasProxyIpv6Block(disabled), false);
});

test('stripInvalidUrltestMembers removes placeholder block/direct from urltest', () => {
  const upstreamDefault = JSON.stringify({
    outbounds: [
      { tag: 'Proxy', type: 'selector', outbounds: ['Auto', 'block', 'direct'], use_all_providers: true },
      { tag: 'Auto', type: 'urltest', outbounds: ['block'], use_all_providers: true },
      { tag: 'block', type: 'block' },
    ],
  });
  const res = stripInvalidUrltestMembers(upstreamDefault);
  assert.equal(res.changed, true);
  const parsed = JSON.parse(res.content);
  const auto = parsed.outbounds.find((o) => o.tag === 'Auto');
  assert.equal(auto.outbounds, undefined);
  // Selector Proxy keeps its explicit block/direct untouched
  const proxy = parsed.outbounds.find((o) => o.tag === 'Proxy');
  assert.ok(proxy.outbounds.includes('block'));
});

test('ad-block toggle handles array rule_set tags in upstream v9 config', () => {
  const cfg = JSON.stringify({
    dns: {
      rules: [
        { clash_mode: 'Direct', action: 'route', server: 'dns-direct' },
        { rule_set: 'geosite/category-ads-all', action: 'reject', no_drop: true },
      ],
    },
    route: {
      rule_set: [
        { tag: 'Ads_AWAvenue' },
        { tag: ['geosite/category-ads-all', 'geosite/cn'] },
      ],
      rules: [
        { action: 'sniff' },
        { rule_set: ['Ads_AWAvenue', 'geosite/category-ads-all'], action: 'reject' },
        { rule_set: 'geosite/cn', outbound: 'direct' },
      ],
    },
  });
  assert.equal(hasAdBlock(cfg), true);
  const off = setAdBlock(cfg, false);
  assert.equal(hasAdBlock(off), false);
  const on = setAdBlock(off, true);
  assert.equal(hasAdBlock(on), true);
  const parsed = JSON.parse(on);
  assert.ok(parsed.route.rules.some((r) => r.action === 'reject' && Array.isArray(r.rule_set) && r.rule_set.includes('Ads_AWAvenue')));
  assert.ok(parsed.dns.rules.some((r) => r.action === 'reject' && r.rule_set === 'geosite/category-ads-all'));
});
