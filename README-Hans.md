# Antigravity Quota（Alma 插件）

[English](./README.md) | 简体中文

一个零依赖、轻量级的 [Alma](https://alma.now) 界面插件，可在聊天输入框旁常驻显示 Google Antigravity（`agy-acp`）的 5 小时与每周剩余配额。

## 功能特性

- **极简状态栏显示**：在聊天输入框旁轻量展示 Gemini 5 小时与周限余量（`G 5h 91% · 周 38%`），不占用额外空间；余量 `≤ 15%` 时自动显示 `⚠` 预警。
- **右对齐彩色柱状条悬停浮窗**：鼠标悬停即可查看 **Gemini Models** 与 **Claude and GPT models** 两个分组的剩余百分比、按余量自动变色的对齐柱状条（`🟩` ≥50%、`🟨` 20–49%、`🟧` 10–19%、`🟥` <10%）以及本地重置倒计时。
- **一屏原生详情与快捷刷新弹窗**：点击状态栏弹出紧凑的原生详情列表，4 项分组配额与「立即刷新配额」按钮一屏完整呈现，无需滚动。
- **中英文双语自适应**：默认跟随 Alma 界面语言自动切换中英文（`auto`），也支持在插件设置里手动指定 `zh` 或 `en`。
- **后台自动同步 + 启动秒开缓存**：定时轮询刷新，每次对话结束后自动延迟同步（带防抖），重开 Alma 时优先秒显本地缓存数据。
- **纯原生零依赖**：单个 Node.js ESM 脚本（`main.mjs`），直接调用 `agy-acp usage --json`。

## 效果预览

聊天输入框状态栏：

```text
G 5h 91% · 周 38%
```

鼠标悬停浮窗：

```text
Usage（点击查看详情 / 刷新）

Gemini Models
五时限额　　　　　　🟩🟩🟩🟩🟩  91%
Resets in 3h 4m (20:36)
每周限额　　　　　　🟨🟨⬜⬜⬜  38%
Resets in 3d 17h (12-14 11:13)

Claude and GPT models
五时限额　　　　　　🟩🟩🟩🟩🟩  100%
每周限额　　　　　　🟩🟩🟩🟩🟩  100%

更新于 17:30:37
```

## 环境要求

- [Alma](https://alma.now) 桌面端（`>= 0.1.0`）
- 本机已安装并登录 Antigravity CLI（`agy-acp`），默认自动查找 `~/.local/bin/agy-acp`、`/opt/homebrew/bin/agy-acp`、`/usr/local/bin/agy-acp` 及 `PATH`

## 安装方式

### 方式一：在 Alma 内通过 GitHub 链接安装

1. 打开 **Alma 设置 → 插件（Plugins）**。
2. 选择 **从 GitHub / URL 安装**，填入仓库地址：
   ```text
   https://github.com/saltedfisholdxu/alma-Agy-Quota
   ```
3. 启用 **Antigravity Quota** 即可生效。

### 方式二：手动克隆安装

直接克隆到 Alma 全局插件目录：

```bash
git clone https://github.com/saltedfisholdxu/alma-Agy-Quota.git ~/.config/alma/plugins/agy-quota
```

随后在 **Alma 设置 → 插件** 中点击刷新（或重启 Alma）。

## 配置项

前往 **Alma 设置 → 插件 → Antigravity Quota** 可随时调整：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `agyQuota.language` | `"auto" \| "en" \| "zh"` | `"auto"` | 界面语言：`auto` 自动跟随 Alma / 系统语言，`zh` 为简体中文，`en` 为英文。 |
| `agyQuota.proxyUrl` | `string` | `""` | 访问 `agy-acp` 使用的代理地址（例如 `http://127.0.0.1:7890`）；留空则继承系统环境。 |
| `agyQuota.refreshIntervalSec` | `number` | `180` | 后台自动轮询刷新间隔（秒，范围 `30`–`3600`）。 |
| `agyQuota.binaryPath` | `string` | `""` | 自定义 `agy-acp` 可执行文件路径，留空自动查找。 |
| `agyQuota.statusBarStyle` | `"minimal" \| "dot"` | `"minimal"` | `minimal` 为最简纯文字（`G 5h 91% · 周 38%`）；`dot` 带彩色圆点（`🟢` / `🟡` / `🟠` / `🔴`）。 |
| `agyQuota.clickAction` | `"menu" \| "refresh"` | `"menu"` | `menu` 点击弹出原生详情与刷新菜单；`refresh` 点击直接触发刷新。 |

## 常见问题

- **状态栏显示 `G 离线`**：
  - 先在终端确认 `agy-acp usage --json` 能正常返回数据。
  - 如果需要本地代理（如 Clash / Mihomo 的 `http://127.0.0.1:7890`），请在插件设置里填写 `agyQuota.proxyUrl`，因为 macOS 图形应用不会始终继承终端的代理环境变量。
- **找不到 `agy-acp`**：
  - 在终端运行 `which agy-acp`，把完整路径填进插件设置的 `agyQuota.binaryPath`。

## 开源协议

基于 [Apache License 2.0](./LICENSE) 开源。
