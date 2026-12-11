package module

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/Fanju6/NetProxy-Magisk/src/native/netproxy/internal/catalog"
	"github.com/Fanju6/NetProxy-Magisk/src/native/netproxy/internal/paths"
)

func TestReconcilePolicyGroupsDetachesVanishedProvider(t *testing.T) {
	document := map[string]jsontext.Value{
		"outbounds": mustPolicyJSON(t, `[
			{"type":"selector","tag":"Work","providers":["gone","kept"],"outbounds":["gone/NODE","kept/NODE"],"default":"gone/NODE"},
			{"type":"urltest","tag":"Auto","use_all_providers":true,"outbounds":["block"]},
			{"type":"direct","tag":"direct"}
		]`),
	}
	scope := newPolicyScope(map[string]bool{"kept": true}, func(tag string) map[string]bool {
		if tag == "kept" {
			return map[string]bool{"NODE": true}
		}
		return nil
	})
	changed, err := reconcilePolicyGroups(document, scope)
	if err != nil || !changed {
		t.Fatalf("cleanup not applied: %v", err)
	}
	groups := decodePolicyGroups(t, document)
	work := groups["Work"]
	if got := work["providers"]; !reflect.DeepEqual(got, []any{"kept"}) {
		t.Fatalf("provider scope not narrowed: %v", got)
	}
	if got := work["outbounds"]; !reflect.DeepEqual(got, []any{"kept/NODE"}) {
		t.Fatalf("vanished member kept: %v", got)
	}
	if _, ok := work["default"]; ok {
		t.Fatalf("dangling default kept: %v", work)
	}
	// 「自动」组没有显式订阅范围，不应被改写。
	if _, ok := groups["Auto"]["providers"]; ok {
		t.Fatalf("use_all group rewritten: %v", groups["Auto"])
	}
}

func TestReconcilePolicyGroupsFallsBackToAllProviders(t *testing.T) {
	document := map[string]jsontext.Value{
		"outbounds": mustPolicyJSON(t, `[{"type":"selector","tag":"Japan","providers":["gone"]}]`),
	}
	scope := newPolicyScope(map[string]bool{"kept": true}, func(string) map[string]bool { return nil })
	if _, err := reconcilePolicyGroups(document, scope); err != nil {
		t.Fatal(err)
	}
	group := decodePolicyGroups(t, document)["Japan"]
	if group["providers"] != nil {
		t.Fatalf("empty provider scope kept: %v", group)
	}
	if group["use_all_providers"] != true {
		t.Fatalf("group was not switched to all providers: %v", group)
	}
}

func TestRemoveSubscriptionDetachesGroupScope(t *testing.T) {
	options := catalogFixture(t)
	const id = "sub"
	if _, err := catalog.AppendNode(t.Context(), catalog.MutationOptions{
		GroupDir: filepath.Join(options.CatalogRoot, id), GroupID: id, Name: "fixture",
		Type: "subscription", Input: "socks://127.0.0.1:1081#NODE",
	}); err != nil {
		t.Fatal(err)
	}
	config := paths.SingBoxConfig(options.SingBoxDir)
	targetCoreWrite(t, config, []byte(`{"outbounds":[
		{"type":"selector","tag":"Work","providers":["fixture"]},
		{"type":"selector","tag":"Proxy","outbounds":["Auto","block","direct"],"default":"fixture/NODE","use_all_providers":true}
	]}`))
	if err := RemoveSubscription(t.Context(), options, id); err != nil {
		t.Fatalf("删除被策略组引用的订阅仍被拒绝: %v", err)
	}
	groups := decodePolicyGroups(t, mustPolicyDocument(t, config))
	work := groups["Work"]
	if work["providers"] != nil || work["use_all_providers"] != true {
		t.Fatalf("订阅范围没有自动解绑: %v", work)
	}
	// 悬空默认项不能再指向已删节点；现在会回退到「全部」这一档。
	if fallback, _ := groups["Proxy"]["default"].(string); fallback != allPolicyTag {
		t.Fatalf("指向已删节点的默认项没有清掉: %v", groups["Proxy"])
	}
	if _, err := os.Stat(filepath.Join(options.CatalogRoot, id)); !os.IsNotExist(err) {
		t.Fatalf("订阅目录仍然存在: %v", err)
	}
}

func mustPolicyJSON(t *testing.T, value string) jsontext.Value {
	t.Helper()
	if !jsontext.Value(value).IsValid() {
		t.Fatalf("invalid json: %s", value)
	}
	return jsontext.Value(value)
}

func mustPolicyDocument(t *testing.T, path string) map[string]jsontext.Value {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	document, err := configObject(content)
	if err != nil {
		t.Fatal(err)
	}
	return document
}

func decodePolicyGroups(t *testing.T, document map[string]jsontext.Value) map[string]map[string]any {
	t.Helper()
	raw, ok := document["outbounds"]
	if !ok {
		t.Fatal("missing outbounds")
	}
	var entries []map[string]any
	if err := json.Unmarshal(raw, &entries); err != nil {
		t.Fatal(err)
	}
	groups := make(map[string]map[string]any, len(entries))
	for _, entry := range entries {
		tag, _ := entry["tag"].(string)
		if tag != "" {
			groups[tag] = entry
		}
	}
	return groups
}
