# 内核补丁

`update-resources.yml` 在构建内核前会按文件名顺序应用本目录下的 `*.patch`，任一补丁不能干净应用时整个任务失败（先 `--check` 再 `apply`，不会静默跳过）。

补丁内容是上游 `reF1nd/sing-box` 尚未合并、但本模块需要的修复。上游发布新版本后，先确认对应问题是否已在核心里修掉，再决定是否删除补丁。

## sing-box-urltest-startup.patch

**问题**：`urltest` 组在没有测速历史时（冷启动、刚导入订阅、上一次测速全部超时），`Select` 会直接返回 `nil`，由外层回退到 `block`。默认配置里 `Proxy → Auto`，`Auto` 是 `urltest`，于是开机瞬间的请求可能被全部拦截，表现为「刚连上时打不开网页，过一会儿自己好」。

**修复**：

- 没有测速历史时，优先选第一个支持该网络的非 `block` 出站，而不是返回 `nil`
- 当前选中项是 `block` 时，允许重新选择（原来只在 `nil` 时重新选，一旦落到 `block` 就会一直留在那里）
- 同时补了 `proxy/urltest` 的启动选择测试

**已作废的补丁**：fork 早期还有一个 `sing-box-selector-provider-fallback.patch`，用于修 `selector` 默认成员指向订阅节点后冷启动失败。上游 `v1.15.0-alpha.15-reF1nd` 重写了 `selector.go` 的启动选择逻辑，该补丁无法应用、也不再需要，因此没有迁移到本基线。
