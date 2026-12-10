# Antigravity Quota for Alma

English | [简体中文](./README-Hans.md)

A lightweight, zero-dependency [Alma](https://alma.now) UI plugin that displays your Google Antigravity (`agy-acp`) 5-hour and weekly remaining quota right next to Alma's chat composer.

## Features

- **Minimal Composer Status Bar**: Displays Gemini 5-hour and weekly remaining quota cleanly (`G 5h 91% · 7d 38%`) without cluttering the chat box, with an automatic `⚠` warning when remaining quota drops to `≤ 15%`.
- **Pixel-Aligned Hover Tooltip**: Hover over the status bar item to view both **Gemini Models** and **Claude and GPT models** with aligned color-coded progress bars (`🟩` ≥50%, `🟨` 20–49%, `🟧` 10–19%, `🟥` <10%) and local reset countdowns.
- **One-Screen Detail & Quick-Refresh Popup**: Click the status bar item to open a compact native QuickPick menu showing all 4 buckets and a one-click refresh action with zero scrolling required.
- **Bilingual UI (English & Simplified Chinese)**: Automatically follows Alma's language setting (`auto`), or switch manually between `en` and `zh` in plugin settings.
- **Auto Sync + Instant Startup Cache**: Polls periodically in the background, auto-refreshes after chat replies (`chat.message.didReceive` with debounce), and restores the last cached snapshot immediately on Alma startup.
- **Zero Dependencies**: Pure Node.js ESM (`main.mjs`) calling `agy-acp usage --json`.

## Preview

Composer status bar:

```text
G 5h 91% · 7d 38%
```

Hover tooltip:

```text
Usage (Click for details / refresh)

Gemini Models
5h limit      🟩🟩🟩🟩🟩  91%
Resets in 3h 4m (20:36)
7d limit      🟨🟨⬜⬜⬜  38%
Resets in 3d 17h (12-14 11:13)

Claude and GPT models
5h limit      🟩🟩🟩🟩🟩  100%
7d limit      🟩🟩🟩🟩🟩  100%

Updated 17:30:37
```

## Prerequisites

- [Alma](https://alma.now) desktop app (`>= 0.1.0`)
- Antigravity CLI (`agy-acp`) installed and logged in (auto-detected from `~/.local/bin/agy-acp`, `/opt/homebrew/bin/agy-acp`, `/usr/local/bin/agy-acp`, or `PATH`)

## Installation

### Option 1: Install from GitHub in Alma

1. Open **Alma Settings → Plugins**.
2. Choose **Install from GitHub / URL** and paste:
   ```text
   https://github.com/saltedfisholdxu/alma-Agy-Quota
   ```
3. Enable **Antigravity Quota**.

### Option 2: Manual Installation

Clone this repository directly into Alma's global plugins directory:

```bash
git clone https://github.com/saltedfisholdxu/alma-Agy-Quota.git ~/.config/alma/plugins/agy-quota
```

Then refresh plugins in **Alma Settings → Plugins** (or restart Alma).

## Configuration

Configure the plugin in **Alma Settings → Plugins → Antigravity Quota**:

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `agyQuota.language` | `"auto" \| "en" \| "zh"` | `"auto"` | UI language. `auto` follows Alma's language setting (falling back to system locale). |
| `agyQuota.proxyUrl` | `string` | `""` | Optional proxy URL for `agy-acp` (e.g. `http://127.0.0.1:7890`). Leave empty to inherit system environment variables. |
| `agyQuota.refreshIntervalSec` | `number` | `180` | Background polling interval in seconds (`30`–`3600`). |
| `agyQuota.binaryPath` | `string` | `""` | Custom path to the `agy-acp` executable. Leave empty for automatic lookup. |
| `agyQuota.statusBarStyle` | `"minimal" \| "dot"` | `"minimal"` | `minimal` shows compact text (`G 5h 91% · 7d 38%`); `dot` adds colored status dots (`🟢` / `🟡` / `🟠` / `🔴`). |
| `agyQuota.clickAction` | `"menu" \| "refresh"` | `"menu"` | `menu` opens the native detail & refresh popup; `refresh` triggers an immediate refresh on click. |

## Troubleshooting

- **Status bar shows `G offline`**:
  - Verify `agy-acp usage --json` works in your terminal.
  - If you use a local proxy (such as Clash/Mihomo on `http://127.0.0.1:7890`), set `agyQuota.proxyUrl` in Alma's plugin settings because GUI apps on macOS do not always inherit shell proxy variables.
- **`agy-acp` not found**:
  - Set `agyQuota.binaryPath` to the full path returned by `which agy-acp`.

## License

Licensed under the [Apache License 2.0](./LICENSE).
