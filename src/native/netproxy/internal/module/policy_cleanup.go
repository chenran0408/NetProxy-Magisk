package module

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/Fanju6/NetProxy-Magisk/src/native/netproxy/internal/catalog"
	"github.com/Fanju6/NetProxy-Magisk/src/native/netproxy/internal/paths"
	"github.com/Fanju6/NetProxy-Magisk/src/native/netproxy/internal/provider"
)

// policyScope 描述当前仍可用的 Provider 与节点，用于清理策略组里的悬空引用。
// nodes 按需读取，避免每次启动都解析全部 Provider。
type policyScope struct {
	available map[string]bool
	nodes     func(tag string) map[string]bool
}

func newPolicyScope(available map[string]bool, nodes func(string) map[string]bool) policyScope {
	if available == nil {
		available = map[string]bool{}
	}
	if nodes == nil {
		nodes = func(string) map[string]bool { return nil }
	}
	return policyScope{available: available, nodes: nodes}
}

// catalogPolicyScope 以 Catalog 为准列出可用 Provider 与节点，调用方需持有 Catalog 锁。
func catalogPolicyScope(root string) (policyScope, error) {
	tags, err := catalog.ProviderNodeTags(root)
	if err != nil {
		return policyScope{}, err
	}
	available := make(map[string]bool, len(tags))
	nodes := make(map[string]map[string]bool, len(tags))
	for tag, members := range tags {
		if len(members) == 0 {
			continue
		}
		available[tag] = true
		set := make(map[string]bool, len(members))
		for _, member := range members {
			set[member] = true
		}
		nodes[tag] = set
	}
	return newPolicyScope(available, func(tag string) map[string]bool { return nodes[tag] }), nil
}

// runtimePolicyScope 以运行时 Provider 列表为准，节点按需从 Provider 文件读取。
func runtimePolicyScope(providers []jsontext.Value) policyScope {
	available := make(map[string]bool, len(providers))
	paths := make(map[string]string, len(providers))
	for _, raw := range providers {
		var entry struct {
			Tag  string `json:"tag"`
			Path string `json:"path"`
		}
		if json.Unmarshal(raw, &entry) != nil || entry.Tag == "" {
			continue
		}
		available[entry.Tag] = true
		paths[entry.Tag] = entry.Path
	}
	cache := make(map[string]map[string]bool, len(providers))
	return newPolicyScope(available, func(tag string) map[string]bool {
		if cached, ok := cache[tag]; ok {
			return cached
		}
		var set map[string]bool
		if path := paths[tag]; path != "" {
			if summaries, err := provider.InspectFile(context.Background(), path); err == nil {
				set = make(map[string]bool, len(summaries))
				for _, summary := range summaries {
					set[summary.Tag] = true
				}
			}
		}
		cache[tag] = set
		return set
	})
}

// reconcilePolicyGroups 删除策略组里指向已消失 Provider / 节点的成员与默认项。
// 订阅被删除或节点被上游移除后调用，让“删除/更新”这一步就能完成，而不必先手动解绑。
func reconcilePolicyGroups(document map[string]jsontext.Value, scope policyScope) (bool, error) {
	tags, err := configMemberTags(document)
	if err != nil {
		return false, err
	}
	valid := func(value string) bool {
		providerTag, node, qualified := strings.Cut(value, "/")
		if !qualified {
			return tags[value]
		}
		if !scope.available[providerTag] {
			return false
		}
		// 读不到 Provider 节点列表时按“存在”处理，宁可少清也不能误删成员的引用。
		members := scope.nodes(providerTag)
		return members == nil || members[node]
	}
	return editPolicyGroups(document, func(fields map[string]jsontext.Value) (bool, error) {
		changed := false
		providers := groupStrings(fields, "providers")
		if kept := slices.DeleteFunc(slices.Clone(providers), func(tag string) bool { return !scope.available[tag] }); len(kept) != len(providers) {
			changed = setGroupStrings(fields, "providers", kept) || changed
			// 组原本只挂了这些订阅：摘掉后会一个节点都不剩（只剩内层自动组或 block），
			// 改为使用全部剩余订阅，用户不必再手动补一次范围。
			if len(kept) == 0 && !groupBool(fields, "use_all_providers") {
				fields["use_all_providers"] = jsontext.Value("true")
				changed = true
			}
		}
		members := groupStrings(fields, "outbounds")
		if kept := slices.DeleteFunc(slices.Clone(members), func(tag string) bool { return !valid(tag) }); len(kept) != len(members) {
			changed = setGroupStrings(fields, "outbounds", kept) || changed
		}
		if fallback := groupText(fields, "default"); fallback != "" && !valid(fallback) {
			delete(fields, "default")
			changed = true
		}
		return changed, nil
	})
}

// EnsurePolicyStructure 把持久化配置补齐为当前结构：全部、地区组、Proxy 成员。
// 幂等，无变化时不写盘；供界面首次加载时调用，保证升级后立即能用地区选择。
func EnsurePolicyStructure(ctx context.Context, options Options) (bool, error) {
	return reconcilePolicyConfig(ctx, options, nil)
}

// reconcilePolicyConfig 清理持久化配置里的悬空引用。
// beforeWrite 在真正写盘前调用，用于登记事务快照，保证失败时能恢复。
func reconcilePolicyConfig(ctx context.Context, options Options, beforeWrite func() error) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, err
	}
	path := paths.SingBoxConfig(options.SingBoxDir)
	content, err := os.ReadFile(path)
	if err != nil {
		return false, err
	}
	document, err := configObject(content)
	if err != nil {
		return false, err
	}
	scope, err := catalogPolicyScope(options.CatalogRoot)
	if err != nil {
		return false, err
	}
	changed, err := reconcilePolicyGroups(document, scope)
	if err != nil {
		return false, err
	}
	// 清理之后再补齐：先摘掉悬空引用，再按当前节点重建 All 与地区组，
	// 顺序反了会把刚生成的地区组当成悬空成员删掉。
	structure, err := ensurePolicyStructure(document, scope)
	if err != nil {
		return false, err
	}
	if !changed && !structure {
		return false, nil
	}
	merged, err := json.Marshal(document, json.Deterministic(true), jsontext.WithIndent("  "))
	if err != nil {
		return false, err
	}
	if beforeWrite != nil {
		if err := beforeWrite(); err != nil {
			return false, err
		}
	}
	if err := writeConfigAtomic(path, append(merged, '\n'), 0o600); err != nil {
		return false, err
	}
	return true, nil
}

// editPolicyGroups 只重写发生变化的策略组对象，其余出站保持原样。
func editPolicyGroups(document map[string]jsontext.Value, edit func(map[string]jsontext.Value) (bool, error)) (bool, error) {
	raw, ok := document["outbounds"]
	if !ok {
		return false, nil
	}
	var entries []jsontext.Value
	if err := json.Unmarshal(raw, &entries); err != nil {
		return false, fmt.Errorf("invalid outbounds: %w", err)
	}
	changed := false
	for index, entry := range entries {
		var fields map[string]jsontext.Value
		if err := json.Unmarshal(entry, &fields); err != nil {
			return false, err
		}
		if !isPolicyGroupType(fields) {
			continue
		}
		dirty, err := edit(fields)
		if err != nil {
			return false, fmt.Errorf("invalid outbounds[%d]: %w", index, err)
		}
		if !dirty {
			continue
		}
		encoded, err := json.Marshal(fields)
		if err != nil {
			return false, err
		}
		entries[index] = encoded
		changed = true
	}
	if !changed {
		return false, nil
	}
	content, err := json.Marshal(entries)
	if err != nil {
		return false, err
	}
	document["outbounds"] = content
	return true, nil
}

// configMemberTags 汇总当前配置里可以作为出站成员引用的标签。
func configMemberTags(document map[string]jsontext.Value) (map[string]bool, error) {
	tags := map[string]bool{"direct": true, "block": true}
	for _, key := range []string{"outbounds", "endpoints"} {
		raw, ok := document[key]
		if !ok {
			continue
		}
		var entries []struct {
			Tag string `json:"tag"`
		}
		if err := json.Unmarshal(raw, &entries); err != nil {
			return nil, fmt.Errorf("invalid %s: %w", key, err)
		}
		for _, entry := range entries {
			if entry.Tag != "" {
				tags[entry.Tag] = true
			}
		}
	}
	return tags, nil
}

func isPolicyGroupType(fields map[string]jsontext.Value) bool {
	switch groupText(fields, "type") {
	case "selector", "urltest", "loadbalance":
		return true
	}
	return false
}

func groupStrings(fields map[string]jsontext.Value, key string) []string {
	raw, ok := fields[key]
	if !ok {
		return nil
	}
	var values []string
	if json.Unmarshal(raw, &values) != nil {
		return nil
	}
	return values
}

func setGroupStrings(fields map[string]jsontext.Value, key string, values []string) bool {
	if len(values) == 0 {
		if _, ok := fields[key]; !ok {
			return false
		}
		delete(fields, key)
		return true
	}
	content, err := json.Marshal(values)
	if err != nil {
		return false
	}
	fields[key] = content
	return true
}

func groupText(fields map[string]jsontext.Value, key string) string {
	raw, ok := fields[key]
	if !ok {
		return ""
	}
	var value string
	if json.Unmarshal(raw, &value) != nil {
		return ""
	}
	return value
}

func groupBool(fields map[string]jsontext.Value, key string) bool {
	raw, ok := fields[key]
	if !ok {
		return false
	}
	var value bool
	if json.Unmarshal(raw, &value) != nil {
		return false
	}
	return value
}

// renamePolicyProvider 把策略组里对某个 Provider 的引用整体改名。
// 订阅改名后 tag 随之变化，不跟着改会让组瞬间失去订阅范围。
func renamePolicyProvider(options Options, from, to string, beforeWrite func() error) error {
	if from == "" || to == "" || from == to {
		return nil
	}
	path := paths.SingBoxConfig(options.SingBoxDir)
	content, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	document, err := configObject(content)
	if err != nil {
		return err
	}
	qualified := func(value string) string {
		if node, ok := strings.CutPrefix(value, from+"/"); ok {
			return to + "/" + node
		}
		return value
	}
	changed, err := editPolicyGroups(document, func(fields map[string]jsontext.Value) (bool, error) {
		changed := false
		providers := groupStrings(fields, "providers")
		if replaced := slices.Clone(providers); slices.Contains(replaced, from) {
			for index, tag := range replaced {
				if tag == from {
					replaced[index] = to
				}
			}
			changed = setGroupStrings(fields, "providers", replaced) || changed
		}
		members := groupStrings(fields, "outbounds")
		if replaced := slices.Clone(members); slices.ContainsFunc(replaced, func(tag string) bool { return strings.HasPrefix(tag, from+"/") }) {
			for index, tag := range replaced {
				replaced[index] = qualified(tag)
			}
			changed = setGroupStrings(fields, "outbounds", replaced) || changed
		}
		if fallback := groupText(fields, "default"); strings.HasPrefix(fallback, from+"/") {
			fields["default"] = mustJSONText(qualified(fallback))
			changed = true
		}
		return changed, nil
	})
	if err != nil || !changed {
		return err
	}
	merged, err := json.Marshal(document, json.Deterministic(true), jsontext.WithIndent("  "))
	if err != nil {
		return err
	}
	if beforeWrite != nil {
		if err := beforeWrite(); err != nil {
			return err
		}
	}
	return writeConfigAtomic(path, append(merged, '\n'), 0o600)
}

func mustJSONText(value string) jsontext.Value {
	content, err := json.Marshal(value)
	if err != nil {
		return jsontext.Value(`""`)
	}
	return content
}

// snapshotPolicyConfig 把持久化配置加入事务快照，写入失败时随事务回滚。
func (c *resourceChange) snapshotPolicyConfig() error {
	if c.transaction == nil {
		return nil
	}
	path := filepath.Clean(paths.SingBoxConfig(c.options.SingBoxDir))
	for _, snapshot := range c.transaction.journal.Static {
		if snapshot.Path == path {
			return nil
		}
	}
	snapshot, err := createConfigSnapshot(c.transaction.directory, "policy-config", path)
	if err != nil {
		return err
	}
	c.transaction.journal.Static = append(c.transaction.journal.Static, snapshot)
	return c.transaction.writeJournal()
}
