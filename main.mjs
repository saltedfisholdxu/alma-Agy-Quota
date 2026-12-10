import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DEFAULT_PROXY = "";
const DEFAULT_INTERVAL_SEC = 180;
const EXEC_TIMEOUT_MS = 30000;
const POST_CHAT_DEBOUNCE_MS = 2500;
const MIN_AUTO_GAP_MS = 15000;
const CACHE_KEY = "lastUsageSnapshot";

// Full-width CJK grid alignment (4 CJK chars + 6 U+3000 = exact 10.000em in every macOS font)
// Stretches Alma's native MaxWidth(260px) tooltip (~238.5px inner) to ~225px with 0.00px bar drift.
const TOOLTIP_BAR_SPACER = "\u3000".repeat(6);

function resolveBinary(configuredPath) {
  const custom = typeof configuredPath === "string" ? configuredPath.trim() : "";
  if (custom) {
    return custom.startsWith("~/") ? join(homedir(), custom.slice(2)) : custom;
  }
  const candidates = [
    join(homedir(), ".local", "bin", "agy-acp"),
    "/opt/homebrew/bin/agy-acp",
    "/usr/local/bin/agy-acp",
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return "agy-acp";
}

function buildEnv(proxyUrl) {
  const home = homedir();
  const extraPath = [
    join(home, ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ].join(":");
  const env = {
    ...process.env,
    PATH: process.env.PATH ? `${extraPath}:${process.env.PATH}` : extraPath,
  };
  const proxy = typeof proxyUrl === "string" ? proxyUrl.trim() : "";
  if (proxy) {
    env.HTTP_PROXY = proxy;
    env.HTTPS_PROXY = proxy;
    env.ALL_PROXY = proxy;
    env.http_proxy = proxy;
    env.https_proxy = proxy;
    env.all_proxy = proxy;
  }
  return env;
}

function runUsage(binary, env) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      binary,
      ["usage", "--json"],
      { env, timeout: EXEC_TIMEOUT_MS, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || err.message || String(err)).trim();
          reject(new Error(detail));
          return;
        }
        try {
          const raw = stdout.trim();
          const jsonStart = raw.indexOf("{");
          const parsed = JSON.parse(jsonStart >= 0 ? raw.slice(jsonStart) : raw);
          resolve(parsed);
        } catch (parseErr) {
          reject(new Error(`解析 agy-acp 输出失败: ${parseErr.message}`));
        }
      }
    );
    child.stdin?.end();
  });
}

function toPct(fraction) {
  if (typeof fraction !== "number" || !Number.isFinite(fraction)) return null;
  return Math.max(0, Math.min(100, Math.round(fraction * 100)));
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function colorDot(pct) {
  if (pct === null || pct === undefined) return "⚪";
  if (pct >= 50) return "🟢";
  if (pct >= 20) return "🟡";
  if (pct >= 10) return "🟠";
  return "🔴";
}

function colorSquare(pct) {
  if (pct === null || pct === undefined) return "⬜";
  if (pct >= 50) return "🟩";
  if (pct >= 20) return "🟨";
  if (pct >= 10) return "🟧";
  return "🟥";
}

function colorBar(pct, width = 5) {
  if (pct === null || pct === undefined) return "⬜".repeat(width);
  const clamped = Math.max(0, Math.min(100, pct));
  const filled =
    clamped === 0 ? 0 : Math.max(1, Math.min(width, Math.ceil((clamped / 100) * width)));
  return colorSquare(clamped).repeat(filled) + "⬜".repeat(width - filled);
}

function formatAlignedBarRow(label, pct) {
  const pctStr = pct !== null && pct !== undefined ? `${pct}%` : "--";
  return `${label}${TOOLTIP_BAR_SPACER}${colorBar(pct, 5)}  ${pctStr}`;
}

function formatShortReset(isoString) {
  if (!isoString) return "满额可用";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return "";
  const diffMs = dt.getTime() - Date.now();
  let countdown = "即将重置";
  if (diffMs > 0) {
    const totalMin = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) countdown = `${days}d ${hours}h后`;
    else if (hours > 0) countdown = `${hours}h ${mins}m后`;
    else countdown = `${Math.max(1, mins)}m后`;
  }
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const hhmm = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  const at = sameDay ? hhmm : `${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${hhmm}`;
  return `${countdown} (${at})`;
}

function formatReset(isoString) {
  if (!isoString) return "";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return "";
  const diffMs = dt.getTime() - Date.now();
  let countdown = "";
  if (diffMs > 0) {
    const totalMin = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) countdown = `${days}d ${hours}h`;
    else if (hours > 0) countdown = `${hours}h ${mins}m`;
    else countdown = `${Math.max(1, mins)}m`;
  } else {
    countdown = "即将重置";
  }
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const hhmm = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  const at = sameDay ? hhmm : `${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${hhmm}`;
  return `Resets in ${countdown} (${at})`;
}

function formatTime(ts) {
  const d = ts ? new Date(ts) : new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function extractUsage(payload) {
  const groups = payload?.command?.data?.groups;
  if (!Array.isArray(groups) || groups.length === 0) {
    throw new Error("未返回配额分组数据");
  }

  const findGroup = (matcher) => groups.find((g) => matcher(String(g?.name || "")));
  const geminiGroup = findGroup((n) => /gemini/i.test(n)) || groups[0];
  const thirdPartyGroup = findGroup((n) => /claude|gpt/i.test(n));

  const pickBuckets = (group) => {
    const list = Array.isArray(group?.buckets) ? group.buckets : [];
    const b5h = list.find((b) => b.window === "5h" || /5h/i.test(String(b.id || "")));
    const bWeek = list.find((b) => b.window === "weekly" || /week/i.test(String(b.id || "")));
    return {
      pct5h: toPct(b5h?.remaining_fraction),
      reset5h: b5h?.reset_time || "",
      pctWeek: toPct(bWeek?.remaining_fraction),
      resetWeek: bWeek?.reset_time || "",
    };
  };

  return {
    gemini: pickBuckets(geminiGroup),
    thirdParty: thirdPartyGroup ? pickBuckets(thirdPartyGroup) : null,
  };
}

function buildTooltip(usage, updatedAt, lastError) {
  const g = usage.gemini;
  const c = usage.thirdParty;

  const lines = [
    "Usage（点击查看详情 / 刷新）",
    "",
    "Gemini Models",
    formatAlignedBarRow("五时限额", g.pct5h),
  ];
  if (g.reset5h) lines.push(formatReset(g.reset5h));
  lines.push(formatAlignedBarRow("每周限额", g.pctWeek));
  if (g.resetWeek) lines.push(formatReset(g.resetWeek));

  if (c) {
    lines.push("");
    lines.push("Claude and GPT models");
    lines.push(formatAlignedBarRow("五时限额", c.pct5h));
    if (c.reset5h) lines.push(formatReset(c.reset5h));
    lines.push(formatAlignedBarRow("每周限额", c.pctWeek));
    if (c.resetWeek) lines.push(formatReset(c.resetWeek));
  }

  lines.push("");
  lines.push(`更新于 ${formatTime(updatedAt)}`);
  if (lastError) lines.push(`最近刷新异常: ${lastError}`);
  return lines.join("\n");
}

export async function activate(context) {
  const { logger, ui, commands, events, settings, storage } = context;

  let disposed = false;
  let inFlight = false;
  let activeRefreshPromise = null;
  let lastSuccessAt = 0;
  let lastUsage = null;
  let lastError = "";
  let pollTimer = null;
  let chatDebounceTimer = null;

  const statusItem = ui.createStatusBarItem({
    id: "agy-quota.statusBar",
    alignment: "right",
    priority: 90,
  });
  statusItem.command = "agy-quota.onClick";

  const getConfig = () => {
    const rawInterval = Number(
      settings.get("agyQuota.refreshIntervalSec", DEFAULT_INTERVAL_SEC)
    );
    const intervalSec = Number.isFinite(rawInterval)
      ? Math.max(30, Math.min(3600, rawInterval))
      : DEFAULT_INTERVAL_SEC;
    const style = settings.get("agyQuota.statusBarStyle", "minimal") === "dot" ? "dot" : "minimal";
    const clickAction = settings.get("agyQuota.clickAction", "menu") === "refresh" ? "refresh" : "menu";
    return {
      proxyUrl: settings.get("agyQuota.proxyUrl", DEFAULT_PROXY),
      binaryPath: settings.get("agyQuota.binaryPath", ""),
      statusBarStyle: style,
      clickAction,
      intervalMs: intervalSec * 1000,
    };
  };

  function renderStatusBar({ refreshing = false } = {}) {
    const cfg = getConfig();
    if (!lastUsage) {
      statusItem.text = refreshing ? "G 刷新中..." : lastError ? "G 离线" : "G ...";
      statusItem.tooltip = lastError
        ? `获取 Antigravity 配额失败（点击重试）\n${lastError}`
        : "正在查询 Antigravity 配额...";
      statusItem.show();
      return;
    }

    const g = lastUsage.gemini;
    const p5 = g.pct5h !== null ? `${g.pct5h}%` : "--";
    const pw = g.pctWeek !== null ? `${g.pctWeek}%` : "--";
    const minG = Math.min(g.pct5h ?? 100, g.pctWeek ?? 100);
    const suffix = refreshing ? " ↻" : lastError ? " !" : "";

    if (cfg.statusBarStyle === "dot") {
      statusItem.text = `${colorDot(g.pct5h)} 5h ${p5} · ${colorDot(g.pctWeek)} 周 ${pw}${suffix}`;
    } else {
      const warn = minG <= 15 ? "⚠ " : "";
      statusItem.text = `${warn}G 5h ${p5} · 周 ${pw}${suffix}`;
    }

    statusItem.tooltip = buildTooltip(lastUsage, lastSuccessAt, lastError);
    statusItem.show();
  }

  async function refresh({ manual = false, silent = false } = {}) {
    if (disposed) return;
    if (activeRefreshPromise) return activeRefreshPromise;

    inFlight = true;
    if (manual) renderStatusBar({ refreshing: true });

    const cfg = getConfig();
    activeRefreshPromise = (async () => {
      try {
        const bin = resolveBinary(cfg.binaryPath);
        const env = buildEnv(cfg.proxyUrl);
        const payload = await runUsage(bin, env);
        if (disposed) return;

        lastUsage = extractUsage(payload);
        lastSuccessAt = Date.now();
        lastError = "";
        storage?.local?.set(CACHE_KEY, { usage: lastUsage, updatedAt: lastSuccessAt }).catch(() => {});

        renderStatusBar({ refreshing: false });

        if (manual && !silent) {
          const g = lastUsage.gemini;
          const c = lastUsage.thirdParty;
          const summary = [
            `Gemini 5h ${g.pct5h ?? "--"}% · 周 ${g.pctWeek ?? "--"}%`,
            c ? `Claude/GPT 5h ${c.pct5h ?? "--"}% · 周 ${c.pctWeek ?? "--"}%` : "",
          ]
            .filter(Boolean)
            .join(" | ");
          ui.showNotification(summary, { type: "info", duration: 4500 });
        }
      } catch (err) {
        if (disposed) return;
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;
        logger.warn("Failed to fetch Antigravity quota:", msg);
        renderStatusBar({ refreshing: false });
        if (manual && !silent) {
          ui.showNotification(`Antigravity 配额刷新失败: ${msg}`, {
            type: "warning",
            duration: 5000,
          });
        }
      } finally {
        inFlight = false;
        activeRefreshPromise = null;
      }
    })();

    return activeRefreshPromise;
  }

  async function showDetailsMenu() {
    const items = [];
    if (lastUsage) {
      const g = lastUsage.gemini;
      const c = lastUsage.thirdParty;
      items.push({
        label: `${colorDot(g.pct5h)} Gemini · 5h limit — ${g.pct5h ?? "--"}%`,
        description: `${colorBar(g.pct5h, 10)}  ${formatShortReset(g.reset5h)}`,
        value: "noop",
      });
      items.push({
        label: `${colorDot(g.pctWeek)} Gemini · Weekly limit — ${g.pctWeek ?? "--"}%`,
        description: `${colorBar(g.pctWeek, 10)}  ${formatShortReset(g.resetWeek)}`,
        value: "noop",
      });
      if (c) {
        items.push({
          label: `${colorDot(c.pct5h)} Claude & GPT · 5h limit — ${c.pct5h ?? "--"}%`,
          description: `${colorBar(c.pct5h, 10)}  ${formatShortReset(c.reset5h)}`,
          value: "noop",
        });
        items.push({
          label: `${colorDot(c.pctWeek)} Claude & GPT · Weekly limit — ${c.pctWeek ?? "--"}%`,
          description: `${colorBar(c.pctWeek, 10)}  ${formatShortReset(c.resetWeek)}`,
          value: "noop",
        });
      }
    }

    items.push({
      label: `↻ 立即刷新配额${lastSuccessAt ? `（更新于 ${formatTime(lastSuccessAt)}）` : ""}`,
      value: "refresh",
    });

    const picked = await ui.showQuickPick(items, {
      title: "Antigravity Usage",
      placeholder: "点击底部立即刷新配额",
    });

    if (picked?.value === "refresh") {
      await refresh({ manual: true });
    }
  }

  function resetPollTimer() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (disposed) return;
    const { intervalMs } = getConfig();
    pollTimer = setInterval(() => {
      refresh({ manual: false });
    }, intervalMs);
    pollTimer.unref?.();
  }

  try {
    const cached = await storage?.local?.get(CACHE_KEY);
    if (cached?.usage?.gemini) {
      lastUsage = cached.usage;
      lastSuccessAt = Number(cached.updatedAt) || 0;
    }
  } catch {
    // ignore cache read error
  }

  renderStatusBar({ refreshing: false });

  const disposables = [
    commands.register("onClick", {
      title: "查看 Antigravity 配额详情",
      description: "打开原生详情弹窗或直接刷新",
      handler: async () => {
        const { clickAction } = getConfig();
        if (clickAction === "refresh") return refresh({ manual: true });
        return showDetailsMenu();
      },
    }),
    commands.register("refresh", {
      title: "立即刷新 Antigravity 配额",
      description: "查询 agy-acp 最新配额并更新状态栏",
      handler: () => refresh({ manual: true }),
    }),
    events.on("chat.message.didReceive", () => {
      if (disposed) return;
      if (chatDebounceTimer) clearTimeout(chatDebounceTimer);
      chatDebounceTimer = setTimeout(() => {
        chatDebounceTimer = null;
        if (Date.now() - lastSuccessAt >= MIN_AUTO_GAP_MS) {
          refresh({ manual: false });
        }
      }, POST_CHAT_DEBOUNCE_MS);
      chatDebounceTimer.unref?.();
    }),
    settings.onDidChange((change) => {
      if (disposed) return;
      if (change?.key === "agyQuota.refreshIntervalSec") {
        resetPollTimer();
      } else if (change?.key === "agyQuota.statusBarStyle") {
        renderStatusBar({ refreshing: inFlight });
      } else if (
        change?.key === "agyQuota.proxyUrl" ||
        change?.key === "agyQuota.binaryPath"
      ) {
        refresh({ manual: false });
      }
    }),
  ];

  resetPollTimer();
  refresh({ manual: false });

  logger.info("Antigravity Quota plugin v1.0.0 activated");

  return {
    dispose() {
      disposed = true;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (chatDebounceTimer) {
        clearTimeout(chatDebounceTimer);
        chatDebounceTimer = null;
      }
      for (const d of disposables) d?.dispose?.();
      statusItem?.dispose?.();
      logger.info("Antigravity Quota plugin disposed");
    },
  };
}
