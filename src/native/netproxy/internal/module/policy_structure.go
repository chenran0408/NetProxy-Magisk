package module

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"slices"
	"strings"
)

const (
	// proxyPolicyTag 是总出口，只负责"走哪一档"。
	proxyPolicyTag = "Proxy"
	// allPolicyTag 承担「全部节点」这一档，Proxy 只负责选择走哪一档。
	allPolicyTag = "All"
	// autoPolicyTag 是全量自动组，All 的默认成员。
	autoPolicyTag = "Auto"
	// innerAutoSuffix 与 Android 侧 autoTagOf 保持一致：自建组的内层自动组。
	innerAutoSuffix = " Auto"
)

type policyEntry struct {
	fields  map[string]jsontext.Value
	tag     string
	typ     string
	dropped bool
}

// ensurePolicyStructure 补齐系统出口并重建 Proxy 成员：
//   - All：承载全部节点，记住「全部」这一档上次选的节点
//   - 地区组：按当前确实有节点的地区生成，外层选择 + 内层自动
//   - Proxy：只保留各档的 tag，不再直接挂节点
//
// 幂等：结构已正确时不改动任何字节。
func ensurePolicyStructure(document map[string]jsontext.Value, scope policyScope) (bool, error) {
	raw, ok := document["outbounds"]
	if !ok {
		return false, nil
	}
	var entries []jsontext.Value
	if err := json.Unmarshal(raw, &entries); err != nil {
		return false, fmt.Errorf("invalid outbounds: %w", err)
	}

	parsed := make([]policyEntry, 0, len(entries)+len(policyRegions)*2)
	position := make(map[string]int, len(entries))
	for _, item := range entries {
		var fields map[string]jsontext.Value
		if err := json.Unmarshal(item, &fields); err != nil {
			return false, err
		}
		current := policyEntry{fields: fields, tag: groupText(fields, "tag"), typ: groupText(fields, "type")}
		if current.tag != "" {
			if _, exists := position[current.tag]; exists {
				current.tag = ""
			} else {
				position[current.tag] = len(parsed)
			}
		}
		parsed = append(parsed, current)
	}
	// 没有 Proxy 说明是用户手写的原生配置：不强加系统出口，保持离线读取无副作用。
	if _, managed := position[proxyPolicyTag]; !managed {
		return false, nil
	}

	// 当前有节点的地区。读不到节点信息的 Provider 不参与判断，避免把整片地区误删。
	active := make(map[string]bool, len(policyRegions))
	for _, member := range scopeMemberTags(scope) {
		if label := matchPolicyRegion(member); label != "" {
			active[label] = true
		}
	}

	changed := false

	// 1. 缺 All 时从 Proxy 克隆节点来源，老配置升级后行为不变。
	if _, exists := position[allPolicyTag]; !exists {
		source := map[string]jsontext.Value{}
		if index, ok := position[proxyPolicyTag]; ok {
			for _, key := range []string{"providers", "use_all_providers", "include", "exclude", "interrupt_exist_connections"} {
				if value, ok := parsed[index].fields[key]; ok {
					source[key] = value
				}
			}
		}
		if _, ok := source["use_all_providers"]; !ok && len(groupStrings(source, "providers")) == 0 {
			source["use_all_providers"] = jsontext.Value("true")
		}
		source["type"] = jsontext.Value(`"selector"`)
		source["tag"] = mustJSONText(allPolicyTag)
		source["outbounds"] = jsontext.Value(`["` + autoPolicyTag + `"]`)
		source["default"] = mustJSONText(autoPolicyTag)
		item := newPolicyEntryFromFields(source)
		position[allPolicyTag] = len(parsed)
		parsed = append(parsed, item)
		changed = true
	}

	// 2. 逐个地区：有节点的补齐，没节点的摘掉。
	for _, region := range policyRegions {
		tag := policyRegionTag(region.Label)
		inner := tag + innerAutoSuffix
		if !active[region.Label] {
			for _, name := range []string{tag, inner} {
				if index, exists := position[name]; exists {
					parsed[index].dropped = true
					delete(position, name)
					changed = true
				}
			}
			continue
		}
		if _, exists := position[tag]; !exists {
			item, err := newPolicyEntry(map[string]any{
				"type":              "selector",
				"tag":               tag,
				"outbounds":         []string{inner},
				"default":           inner,
				"use_all_providers": true,
				"include":           region.Include,
				"interrupt_exist_connections": true,
			})
			if err != nil {
				return false, err
			}
			position[tag] = len(parsed)
			parsed = append(parsed, item)
			changed = true
		}
		if _, exists := position[inner]; !exists {
			item, err := newPolicyEntry(map[string]any{
				"type":              "urltest",
				"tag":               inner,
				"outbounds":         []string{"block"},
				"use_all_providers": true,
				"include":           region.Include,
				"interval":          "10m",
				"url":               "https://www.gstatic.com/generate_204",
				"interrupt_exist_connections": true,
			})
			if err != nil {
				return false, err
			}
			position[inner] = len(parsed)
			parsed = append(parsed, item)
			changed = true
		}
	}

	// 3. 重建 Proxy：只留各档，不再直接挂节点。
	if index, ok := position[proxyPolicyTag]; ok {
		members := make([]string, 0, len(policyRegions)+4)
		members = append(members, allPolicyTag)
		for _, region := range policyRegions {
			if active[region.Label] {
				members = append(members, policyRegionTag(region.Label))
			}
		}
		for _, item := range parsed {
			if item.dropped || item.tag == "" || !isPolicyGroupType(item.fields) {
				continue
			}
			if isSystemPolicyTag(item.tag) || isInnerAutoTag(item.tag, position) {
				continue
			}
			members = append(members, item.tag)
		}
		members = append(members, "direct", "block")
		members = slices.Compact(members)

		fields := parsed[index].fields
		dirty := false
		if !slices.Equal(groupStrings(fields, "outbounds"), members) {
			setGroupStrings(fields, "outbounds", members)
			dirty = true
		}
		for _, key := range []string{"providers", "use_all_providers", "include", "exclude"} {
			if _, ok := fields[key]; ok {
				delete(fields, key)
				dirty = true
			}
		}
		if fallback := groupText(fields, "default"); !slices.Contains(members, fallback) {
			fields["default"] = mustJSONText(allPolicyTag)
			dirty = true
		}
		if dirty {
			changed = true
		}
	}

	if !changed {
		return false, nil
	}

	result := make([]jsontext.Value, 0, len(parsed))
	for _, item := range parsed {
		if item.dropped {
			continue
		}
		encoded, err := json.Marshal(item.fields, json.Deterministic(true))
		if err != nil {
			return false, err
		}
		result = append(result, encoded)
	}
	content, err := json.Marshal(result)
	if err != nil {
		return false, err
	}
	document["outbounds"] = content
	return true, nil
}

func newPolicyEntry(options map[string]any) (policyEntry, error) {
	content, err := json.Marshal(options, json.Deterministic(true))
	if err != nil {
		return policyEntry{}, err
	}
	var fields map[string]jsontext.Value
	if err := json.Unmarshal(content, &fields); err != nil {
		return policyEntry{}, err
	}
	return policyEntry{fields: fields, tag: groupText(fields, "tag"), typ: groupText(fields, "type")}, nil
}

func newPolicyEntryFromFields(fields map[string]jsontext.Value) policyEntry {
	return policyEntry{fields: fields, tag: groupText(fields, "tag"), typ: groupText(fields, "type")}
}

// isSystemPolicyTag 判断是否由本模块托管的系统出口（All / 地区组 / 全局 Auto / Proxy）。
func isSystemPolicyTag(tag string) bool {
	if tag == proxyPolicyTag || tag == allPolicyTag || tag == autoPolicyTag {
		return true
	}
	return strings.HasPrefix(tag, policyRegionPrefix)
}

// isInnerAutoTag 判断是否为某个组的「xx Auto」内层自动组。
func isInnerAutoTag(tag string, position map[string]int) bool {
	parent, ok := strings.CutSuffix(tag, innerAutoSuffix)
	if !ok || parent == "" {
		return false
	}
	_, exists := position[parent]
	return exists
}

// scopeMemberTags 展开当前所有可引用的「订阅/节点」标签，顺序固定便于断言。
func scopeMemberTags(scope policyScope) []string {
	tags := make([]string, 0, 256)
	for providerTag := range scope.available {
		for node := range scope.nodes(providerTag) {
			tags = append(tags, providerTag+"/"+node)
		}
	}
	slices.Sort(tags)
	return tags
}
