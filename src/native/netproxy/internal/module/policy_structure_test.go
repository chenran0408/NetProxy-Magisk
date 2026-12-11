package module

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"reflect"
	"testing"
)

// policyOrder 返回 outbounds 里的 tag 顺序，用于断言成员顺序与增删。
func policyOrder(t *testing.T, document map[string]jsontext.Value) []string {
	t.Helper()
	raw, ok := document["outbounds"]
	if !ok {
		t.Fatal("missing outbounds")
	}
	var entries []struct {
		Tag string `json:"tag"`
	}
	if err := json.Unmarshal(raw, &entries); err != nil {
		t.Fatal(err)
	}
	tags := make([]string, 0, len(entries))
	for _, entry := range entries {
		tags = append(tags, entry.Tag)
	}
	return tags
}

func testScope(nodes map[string][]string) policyScope {
	available := make(map[string]bool, len(nodes))
	sets := make(map[string]map[string]bool, len(nodes))
	for provider, members := range nodes {
		available[provider] = true
		set := make(map[string]bool, len(members))
		for _, member := range members {
			set[member] = true
		}
		sets[provider] = set
	}
	return newPolicyScope(available, func(tag string) map[string]bool { return sets[tag] })
}

func TestEnsurePolicyStructureCreatesAllAndRegions(t *testing.T) {
	document := map[string]jsontext.Value{
		"outbounds": mustPolicyJSON(t, `[
			{"type":"selector","tag":"Proxy","default":"Auto","use_all_providers":true,"outbounds":["Auto","block","direct"]},
			{"type":"urltest","tag":"Auto","use_all_providers":true,"outbounds":["block"]},
			{"type":"direct","tag":"direct"},
			{"type":"block","tag":"block"},
			{"type":"selector","tag":"AI","default":"AI Auto","outbounds":["AI Auto"],"providers":["p"]},
			{"type":"urltest","tag":"AI Auto","outbounds":["block"],"providers":["p"],"interval":"10m"}
		]`),
	}
	scope := testScope(map[string][]string{
		"p": {"🇯🇵东京01", "🇭🇰香港01", "🇺🇸洛杉矶01"},
	})

	changed, err := ensurePolicyStructure(document, scope)
	if err != nil || !changed {
		t.Fatalf("structure not created: %v", err)
	}

	groups := decodePolicyGroups(t, document)
	for _, tag := range []string{"All", "地区 · 香港", "地区 · 日本", "地区 · 美国"} {
		if groups[tag] == nil {
			t.Fatalf("missing group %q", tag)
		}
	}
	if groups["地区 · 新加坡"] != nil {
		t.Fatal("region without nodes was created")
	}

	all := groups["All"]
	if all["default"] != "Auto" {
		t.Fatalf("All default = %v", all["default"])
	}
	if got := all["outbounds"]; !reflect.DeepEqual(got, []any{"Auto"}) {
		t.Fatalf("All members = %v", got)
	}
	if all["use_all_providers"] != true {
		t.Fatalf("All lost provider scope: %v", all)
	}

	japan := groups["地区 · 日本"]
	if japan["type"] != "selector" || japan["default"] != "地区 · 日本 Auto" {
		t.Fatalf("region outer mismatch: %v", japan)
	}
	if japan["include"] == nil || japan["include"] == "" {
		t.Fatalf("region without include: %v", japan)
	}
	inner := groups["地区 · 日本 Auto"]
	if inner["type"] != "urltest" {
		t.Fatalf("region inner is not urltest: %v", inner)
	}

	wantMembers := []any{"All", "地区 · 香港", "地区 · 日本", "地区 · 美国", "AI", "direct", "block"}
	if got := groups["Proxy"]["outbounds"]; !reflect.DeepEqual(got, wantMembers) {
		t.Fatalf("Proxy members = %v, want %v", got, wantMembers)
	}
	for _, key := range []string{"providers", "use_all_providers", "include", "exclude"} {
		if _, ok := groups["Proxy"][key]; ok {
			t.Fatalf("Proxy still owns %q: %v", key, groups["Proxy"])
		}
	}
	// 原 default 是 Auto，而 Auto 已下沉到 All 内部，Proxy 只能指向 All；
	// 实际线路仍由 All.default=Auto 决定，行为不变。
	if groups["Proxy"]["default"] != "All" {
		t.Fatalf("Proxy default = %v", groups["Proxy"]["default"])
	}
	if groups["All"]["default"] != "Auto" {
		t.Fatalf("All default = %v", groups["All"]["default"])
	}
}

func TestEnsurePolicyStructureIsIdempotent(t *testing.T) {
	document := map[string]jsontext.Value{
		"outbounds": mustPolicyJSON(t, `[
			{"type":"selector","tag":"Proxy","default":"Auto","use_all_providers":true,"outbounds":["Auto","block","direct"]},
			{"type":"urltest","tag":"Auto","use_all_providers":true,"outbounds":["block"]},
			{"type":"direct","tag":"direct"},
			{"type":"block","tag":"block"}
		]`),
	}
	scope := testScope(map[string][]string{"p": {"🇯🇵东京01", "🇭🇰香港01"}})
	if _, err := ensurePolicyStructure(document, scope); err != nil {
		t.Fatal(err)
	}
	first := string(document["outbounds"])

	changed, err := ensurePolicyStructure(document, scope)
	if err != nil {
		t.Fatal(err)
	}
	if changed {
		t.Fatal("second pass reported a change")
	}
	if string(document["outbounds"]) != first {
		t.Fatal("second pass rewrote outbounds")
	}
}

func TestEnsurePolicyStructureDropsRegionWithoutNodes(t *testing.T) {
	document := map[string]jsontext.Value{
		"outbounds": mustPolicyJSON(t, `[
			{"type":"selector","tag":"Proxy","default":"Auto","use_all_providers":true,"outbounds":["Auto","block","direct"]},
			{"type":"urltest","tag":"Auto","use_all_providers":true,"outbounds":["block"]},
			{"type":"direct","tag":"direct"},
			{"type":"block","tag":"block"}
		]`),
	}
	if _, err := ensurePolicyStructure(document, testScope(map[string][]string{
		"p": {"🇯🇵东京01", "🇭🇰香港01"},
	})); err != nil {
		t.Fatal(err)
	}

	// 香港订阅被删：地区组与内层都要消失，当前档回退 All。
	changed, err := ensurePolicyStructure(document, testScope(map[string][]string{
		"p": {"🇯🇵东京01"},
	}))
	if err != nil || !changed {
		t.Fatalf("region not dropped: %v", err)
	}
	groups := decodePolicyGroups(t, document)
	if groups["地区 · 香港"] != nil || groups["地区 · 香港 Auto"] != nil {
		t.Fatalf("stale region kept: %v", policyOrder(t, document))
	}
	if groups["地区 · 日本"] == nil {
		t.Fatal("region with nodes was removed")
	}
	want := []any{"All", "地区 · 日本", "direct", "block"}
	if got := groups["Proxy"]["outbounds"]; !reflect.DeepEqual(got, want) {
		t.Fatalf("Proxy members = %v, want %v", got, want)
	}
}

func TestEnsurePolicyStructureFallsBackToAllWhenDefaultVanishes(t *testing.T) {
	document := map[string]jsontext.Value{
		"outbounds": mustPolicyJSON(t, `[
			{"type":"selector","tag":"Proxy","default":"地区 · 香港","outbounds":["Auto","block","direct"]},
			{"type":"urltest","tag":"Auto","use_all_providers":true,"outbounds":["block"]}
		]`),
	}
	if _, err := ensurePolicyStructure(document, testScope(map[string][]string{
		"p": {"🇯🇵东京01"},
	})); err != nil {
		t.Fatal(err)
	}
	proxy := decodePolicyGroups(t, document)["Proxy"]
	if proxy["default"] != "All" {
		t.Fatalf("default not reset: %v", proxy["default"])
	}
}
