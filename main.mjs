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
const ALMA_API_BASE = process.env.ALMA_API_URL || "http://127.0.0.1:23001";

const I18N = {
  en: {
    barWeekLabel: "7d",
    loadingText: "G ...",
    refreshingText: "G refreshing...",
    offlineText: "G offline",
    loadingTooltip: "Fetching Antigravity quota...",
    offlineTooltip: (err) => `Failed to fetch Antigravity quota (click to retry)\n${err}`,
    tooltipHeader: "Usage (Click for details / refresh)",
    label5h: "5h limit",
    labelWeek: "7d limit",
    barSpacer: "\u2003".repeat(6), // Em space: 0.25px drift in SF Pro 11pt, safe on non-CJK systems
    updatedAt: (t) => `Updated ${t}`,
    lastError: (err) => `Last refresh failed: ${err}`,
    fullQuota: "Full quota",
    resettingSoon: "Resetting soon",
    resetShort: (cd, at) => `in ${cd} (${at})`,
    resetFull: (cd, at) => `Resets in ${cd} (${at})`,
    quickPickTitle: "Antigravity Usage",
    quickPickPlaceholder: "Click the bottom item to refresh quota",
    refreshItem: (t) => (t ? `↻ Refresh Quota Now (Updated ${t})` : "↻ Refresh Quota Now"),
    refreshSuccess: (g5, gw, c5, cw) =>
      [
        `Gemini 5h ${g5} · 7d ${gw}`,
        c5 !== null ? `Claude/GPT 5h ${c5} · 7d ${cw}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    refreshError: (err) => `Failed to refresh Antigravity quota: ${err}`,
    parseError: (err) => `Failed to parse agy-acp output: ${err}`,
    emptyGroupsError: "No quota group data returned",
    cmdDetailsTitle: "View Antigravity Quota Details",
    cmdDetailsDesc: "Open detail popup or refresh quota",
    cmdRefreshTitle: "Refresh Antigravity Quota Now",
    cmdRefreshDesc: "Query latest agy-acp quota and update status bar",
  },
  zh: {
    barWeekLabel: "周",
    loadingText: "G ...",
    refreshingText: "G 刷新中...",
    offlineText: "G 离线",
    loadingTooltip: "正在查询 Antigravity 配额...",
    offlineTooltip: (err) => `获取 Antigravity 配额失败（点击重试）\n${err}`,
    tooltipHeader: "Usage（点击查看详情 / 刷新）",
    label5h: "五时限额",
    labelWeek: "每周限额",
    barSpacer: "\u3000".repeat(6), // Full-width CJK space: 0.00px drift in SF Pro & PingFang SC 11pt
    updatedAt: (t) => `更新于 ${t}`,
    lastError: (err) => `最近刷新异常: ${err}`,
    fullQuota: "满额可用",
    resettingSoon: "即将重置",
    resetShort: (cd, at) => `${cd}后 (${at})`,
    resetFull: (cd, at) => `Resets in ${cd} (${at})`,
    quickPickTitle: "Antigravity Usage",
    quickPickPlaceholder: "点击底部立即刷新配额",
    refreshItem: (t) => (t ? `↻ 立即刷新配额（更新于 ${t}）` : "↻ 立即刷新配额"),
    refreshSuccess: (g5, gw, c5, cw) =>
      [
        `Gemini 5h ${g5} · 周 ${gw}`,
        c5 !== null ? `Claude/GPT 5h ${c5} · 周 ${cw}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    refreshError: (err) => `Antigravity 配额刷新失败: ${err}`,
    parseError: (err) => `解析 agy-acp 输出失败: ${err}`,
    emptyGroupsError: "未返回配额分组数据",
    cmdDetailsTitle: "查看 Antigravity 配额详情",
    cmdDetailsDesc: "打开原生详情弹窗或直接刷新",
    cmdRefreshTitle: "立即刷新 Antigravity 配额",
    cmdRefreshDesc: "查询 agy-acp 最新配额并更新状态栏",
  },
};

function normalizeLang(raw) {
  if (typeof raw !== "string") return null;
  const low = raw.trim().toLowerCase();
  if (low.startsWith("zh")) return "zh";
  if (low.startsWith("en")) return "en";
  return null;
}

function detectEnvLang(contextLocale) {
  const candidates = [
    process.env.LC_ALL,
    process.env.LC_MESSAGES,
    process.env.LANG,
    Intl.DateTimeFormat().resolvedOptions().locale,
    contextLocale,
  ];
  for (const c of candidates) {
    const lang = normalizeLang(c);
    if (lang) return lang;
  }
  return "en";
}

async function detectAlmaLang(contextLocale) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${ALMA_API_BASE}/api/settings`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const lang = normalizeLang(data?.general?.language);
      if (lang) return lang;
    }
  } catch {
    // fallback to environment locale
  }
  return detectEnvLang(contextLocale);
}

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

function runUsage(binary, env, t) {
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
          reject(new Error(t.parseError(parseErr.message)));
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

function formatAlignedBarRow(label, pct, spacer) {
  const pctStr = pct !== null && pct !== undefined ? `${pct}%` : "--";
  return `${label}${spacer}${colorBar(pct, 5)}  ${pctStr}`;
}

function parseResetParts(isoString) {
  if (!isoString) return null;
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return null;
  const diffMs = dt.getTime() - Date.now();
  let countdown = null;
  if (diffMs > 0) {
    const totalMin = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) countdown = `${days}d ${hours}h`;
    else if (hours > 0) countdown = `${hours}h ${mins}m`;
    else countdown = `${Math.max(1, mins)}m`;
  }
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const hhmm = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  const at = sameDay ? hhmm : `${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${hhmm}`;
  return { countdown, at };
}

function formatShortReset(isoString, t) {
  if (!isoString) return t.fullQuota;
  const parts = parseResetParts(isoString);
  if (!parts) return "";
  if (!parts.countdown) return `${t.resettingSoon} (${parts.at})`;
  return t.resetShort(parts.countdown, parts.at);
}

function formatFullReset(isoString, t) {
  const parts = parseResetParts(isoString);
  if (!parts) return "";
  if (!parts.countdown) return `${t.resettingSoon} (${parts.at})`;
  return t.resetFull(parts.countdown, parts.at);
}

function formatTime(ts) {
  const d = ts ? new Date(ts) : new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function extractUsage(payload, t) {
  const groups = payload?.command?.data?.groups;
  if (!Array.isArray(groups) || groups.length === 0) {
    throw new Error(t.emptyGroupsError);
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

function buildTooltip(usage, updatedAt, lastError, t) {
  const g = usage.gemini;
  const c = usage.thirdParty;

  const lines = [
    t.tooltipHeader,
    "",
    "Gemini Models",
    formatAlignedBarRow(t.label5h, g.pct5h, t.barSpacer),
  ];
  if (g.reset5h) lines.push(formatFullReset(g.reset5h, t));
  lines.push(formatAlignedBarRow(t.labelWeek, g.pctWeek, t.barSpacer));
  if (g.resetWeek) lines.push(formatFullReset(g.resetWeek, t));

  if (c) {
    lines.push("");
    lines.push("Claude and GPT models");
    lines.push(formatAlignedBarRow(t.label5h, c.pct5h, t.barSpacer));
    if (c.reset5h) lines.push(formatFullReset(c.reset5h, t));
    lines.push(formatAlignedBarRow(t.labelWeek, c.pctWeek, t.barSpacer));
    if (c.resetWeek) lines.push(formatFullReset(c.resetWeek, t));
  }

  lines.push("");
  lines.push(t.updatedAt(formatTime(updatedAt)));
  if (lastError) lines.push(t.lastError(lastError));
  return lines.join("\n");
}

export async function activate(context) {
  const { logger, ui, commands, events, settings, storage, i18n } = context;

  let disposed = false;
  let inFlight = false;
  let activeRefreshPromise = null;
  let lastSuccessAt = 0;
  let lastUsage = null;
  let lastError = "";
  let pollTimer = null;
  let chatDebounceTimer = null;
  let detectedLang = await detectAlmaLang(i18n?.locale);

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
    const rawLang = settings.get("agyQuota.language", "auto");
    const lang = rawLang === "en" || rawLang === "zh" ? rawLang : detectedLang;
    return {
      proxyUrl: settings.get("agyQuota.proxyUrl", DEFAULT_PROXY),
      binaryPath: settings.get("agyQuota.binaryPath", ""),
      statusBarStyle: style,
      clickAction,
      lang,
      t: I18N[lang] || I18N.en,
      intervalMs: intervalSec * 1000,
    };
  };

  function renderStatusBar({ refreshing = false } = {}) {
    const cfg = getConfig();
    const { t } = cfg;

    if (!lastUsage) {
      statusItem.text = refreshing ? t.refreshingText : lastError ? t.offlineText : t.loadingText;
      statusItem.tooltip = lastError ? t.offlineTooltip(lastError) : t.loadingTooltip;
      statusItem.show();
      return;
    }

    const g = lastUsage.gemini;
    const p5 = g.pct5h !== null ? `${g.pct5h}%` : "--";
    const pw = g.pctWeek !== null ? `${g.pctWeek}%` : "--";
    const minG = Math.min(g.pct5h ?? 100, g.pctWeek ?? 100);
    const suffix = refreshing ? " ↻" : lastError ? " !" : "";

    if (cfg.statusBarStyle === "dot") {
      statusItem.text = `${colorDot(g.pct5h)} 5h ${p5} · ${colorDot(g.pctWeek)} ${t.barWeekLabel} ${pw}${suffix}`;
    } else {
      const warn = minG <= 15 ? "⚠ " : "";
      statusItem.text = `${warn}G 5h ${p5} · ${t.barWeekLabel} ${pw}${suffix}`;
    }

    statusItem.tooltip = buildTooltip(lastUsage, lastSuccessAt, lastError, t);
    statusItem.show();
  }

  async function refresh({ manual = false, silent = false } = {}) {
    if (disposed) return;
    if (activeRefreshPromise) return activeRefreshPromise;

    inFlight = true;
    if (manual) renderStatusBar({ refreshing: true });

    const cfg = getConfig();
    const { t } = cfg;
    activeRefreshPromise = (async () => {
      try {
        const bin = resolveBinary(cfg.binaryPath);
        const env = buildEnv(cfg.proxyUrl);
        const payload = await runUsage(bin, env, t);
        if (disposed) return;

        lastUsage = extractUsage(payload, t);
        lastSuccessAt = Date.now();
        lastError = "";
        storage?.local?.set(CACHE_KEY, { usage: lastUsage, updatedAt: lastSuccessAt }).catch(() => {});

        renderStatusBar({ refreshing: false });

        if (manual && !silent) {
          const g = lastUsage.gemini;
          const c = lastUsage.thirdParty;
          const summary = t.refreshSuccess(
            `${g.pct5h ?? "--"}%`,
            `${g.pctWeek ?? "--"}%`,
            c ? `${c.pct5h ?? "--"}%` : null,
            c ? `${c.pctWeek ?? "--"}%` : null
          );
          ui.showNotification(summary, { type: "info", duration: 4500 });
        }
      } catch (err) {
        if (disposed) return;
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;
        logger.warn("Failed to fetch Antigravity quota:", msg);
        renderStatusBar({ refreshing: false });
        if (manual && !silent) {
          ui.showNotification(t.refreshError(msg), {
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
    const { t } = getConfig();
    const items = [];
    if (lastUsage) {
      const g = lastUsage.gemini;
      const c = lastUsage.thirdParty;
      items.push({
        label: `${colorDot(g.pct5h)} Gemini · 5h limit — ${g.pct5h ?? "--"}%`,
        description: `${colorBar(g.pct5h, 10)}  ${formatShortReset(g.reset5h, t)}`,
        value: "noop",
      });
      items.push({
        label: `${colorDot(g.pctWeek)} Gemini · Weekly limit — ${g.pctWeek ?? "--"}%`,
        description: `${colorBar(g.pctWeek, 10)}  ${formatShortReset(g.resetWeek, t)}`,
        value: "noop",
      });
      if (c) {
        items.push({
          label: `${colorDot(c.pct5h)} Claude & GPT · 5h limit — ${c.pct5h ?? "--"}%`,
          description: `${colorBar(c.pct5h, 10)}  ${formatShortReset(c.reset5h, t)}`,
          value: "noop",
        });
        items.push({
          label: `${colorDot(c.pctWeek)} Claude & GPT · Weekly limit — ${c.pctWeek ?? "--"}%`,
          description: `${colorBar(c.pctWeek, 10)}  ${formatShortReset(c.resetWeek, t)}`,
          value: "noop",
        });
      }
    }

    items.push({
      label: t.refreshItem(lastSuccessAt ? formatTime(lastSuccessAt) : ""),
      value: "refresh",
    });

    const picked = await ui.showQuickPick(items, {
      title: t.quickPickTitle,
      placeholder: t.quickPickPlaceholder,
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

  const initialT = getConfig().t;
  const disposables = [
    commands.register("onClick", {
      title: initialT.cmdDetailsTitle,
      description: initialT.cmdDetailsDesc,
      handler: async () => {
        const { clickAction } = getConfig();
        if (clickAction === "refresh") return refresh({ manual: true });
        return showDetailsMenu();
      },
    }),
    commands.register("refresh", {
      title: initialT.cmdRefreshTitle,
      description: initialT.cmdRefreshDesc,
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
    settings.onDidChange(async (change) => {
      if (disposed) return;
      if (change?.key === "agyQuota.refreshIntervalSec") {
        resetPollTimer();
      } else if (change?.key === "agyQuota.language") {
        if (change.newValue === "auto") {
          detectedLang = await detectAlmaLang(i18n?.locale);
        }
        renderStatusBar({ refreshing: inFlight });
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

  logger.info(`Antigravity Quota plugin v1.0.0 activated (lang=${getConfig().lang})`);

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
