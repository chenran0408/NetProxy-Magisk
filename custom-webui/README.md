# NetProxy-WebUI（轻量化 KernelSU 定制面板）

基于上游 [NetProxy V9](https://github.com/NetProxy-Project/NetProxy) 公开 HTTP + SSE 管理接口（`https://www.netproxy.store/api/`，OpenAPI 3.1.2）打造的零依赖轻量化 WebUI（仅 ~160 KiB），专为 KernelSU / APatch 内置 WebUI 优化，**无需安装安卓管理器 App**。

## 核心特性

- **毫秒级秒开**：纯静态 HTML / CSS / ES Modules，零 WasmGC 启动等待、无深浅色闪烁、无首屏白屏。
- **仪表盘与实时监控**：服务启停/重启、出站模式切换、实时双折线速率图（局部更新不吞触控）、运行时长、**实时连接管理（单断/全断）**、**日/周/月流量统计排行**。
- **代理与策略组定制**：
  - 8 个地区快捷点选芯片（香港 / 台湾 / 日本 / 新加坡 / 美国 / 韩国 / 英国 / 德国），点选自动生成原生正则；
  - 默认开启「包含自动选择（Auto）」，自动剔除 `block`/`direct` 及机场信息假节点；
  - 代理页默认隐藏冗余 `Auto` 子组，内联展示实际选中节点与延迟，支持长列表搜索与乐观秒切。
- **路由与设置全覆盖**：
  - 按应用直显应用名（不闪包名）、应用选择器已选置顶、ChatGPT / Gemini 一键补齐 Google 核心依赖；
  - **去广告拦截开关**（AWAvenue + `category-ads-all`）、**屏蔽代理侧 IPv6 开关**；
  - **分应用代理**（黑/白名单 + 智能选国内外应用）、**入站详细设置**（eBPF/TUN、IPv6 接管、DNS 模式、热点共享）、开机自启、原始 JSON 校验编辑与 eBPF 环境诊断。

## 安装方式（无需安卓 App）

### 方式一：手机直接刷入纯 WebUI 集成模块包（最推荐）
1. 在本仓库 [Releases](https://github.com/chenran0408/NetProxy-Magisk/releases) 下载 `NetProxy_v9.2.7_1353_WebUI_Only.zip`（基于上游正式版 `v9.2.7` Lite，无管理器 APK 并内置本定制 WebUI）。
2. 打开 **KernelSU / APatch → 模块 → 从本地安装**，刷入该 ZIP（保留现有数据）。
3. 刷完后直接在模块列表点击 **NetProxy → WebUI** 即可秒开使用。

### 方式二：仅替换已有 V9 模块的 WebUI（ADB）
```powershell
# 自动备份上游原版 webroot 并替换为本定制 WebUI
.\scripts\deploy-ksu.ps1

# 随时还原上游原版 WebUI
.\scripts\deploy-ksu.ps1 -Restore
```

## 本地测试与预览

```powershell
node --test .\tests\config-logic.test.mjs
node .\scripts\dev-preview.mjs
```
