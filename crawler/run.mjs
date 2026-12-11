import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crawlLianpu } from "./sources/lianpu.mjs";
import { crawlWaytoAGI } from "./sources/waytoagi.mjs";
import { crawlHuodongxing } from "./sources/huodongxing.mjs";
import { crawlLuma } from "./sources/luma.mjs";
import { crawlOfficialCn } from "./sources/official-cn.mjs";
import { crawlNewsRss } from "./sources/news-rss.mjs";
import { crawlXTwitter } from "./sources/x-twitter.mjs";
import { crawlXiaohongshu } from "./sources/xiaohongshu.mjs";
import { crawlWechatMp } from "./sources/wechat-mp.mjs";
import { deduplicateEvents, normalizeEvent, isOnlineOrNoiseEvent, computeQualityScore, detectCategory } from "./lib/normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cfgPath = path.join(__dirname, "config", "sources.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));

const startTs = Date.now();
console.log("🚀 杭见 AIMEET 多源采集引擎启动（9 源：官方平台 + X + 小红书 + 公众号 + 资讯）...");

// Load optional manual / poster-ingested events
function loadManualEvents() {
  const p = path.resolve(__dirname, cfg.localManualFile || "../data/manual-events.json");
  if (!fs.existsSync(p)) return [];
  try {
    const arr = JSON.parse(fs.readFileSync(p, "utf8"));
    return Array.isArray(arr) ? arr.map((e) => normalizeEvent({ ...e, sourceId: e.sourceId || "manual" })) : [];
  } catch {
    return [];
  }
}

// Run X first so any discovered lu.ma slugs can be enriched by Luma crawler
const xRes = await crawlXTwitter(cfg.xTwitter);

// Run remaining sources in parallel
const [lianpuRes, waytoagiRes, hdxRes, lumaRes, officialRes, xhsRes, wechatRes, newsRes] = await Promise.all([
  crawlLianpu(cfg.lianpu),
  crawlWaytoAGI(cfg.waytoagi),
  crawlHuodongxing(cfg.huodongxing),
  crawlLuma(cfg.luma, xRes.discoveredLumaSlugs || []),
  crawlOfficialCn(cfg.officialCn),
  crawlXiaohongshu(cfg.xiaohongshu),
  crawlWechatMp(cfg.wechatMp),
  crawlNewsRss(cfg.newsRss)
]);

const manualEvents = loadManualEvents();
const rawResults = [lianpuRes, waytoagiRes, hdxRes, lumaRes, officialRes, xRes, xhsRes, wechatRes, newsRes];

// Source-level resilience cache: never lose events if one site temporarily rate-limits
const cacheDir = path.resolve(__dirname, "../data/source-cache");
fs.mkdirSync(cacheDir, { recursive: true });
const allResults = rawResults.map((r) => {
  const cFile = path.join(cacheDir, `${r.source}.json`);
  if (r.events && r.events.length > 0) {
    fs.writeFileSync(cFile, JSON.stringify({ savedAt: new Date().toISOString(), events: r.events }, null, 2), "utf8");
    return r;
  }
  if (fs.existsSync(cFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cFile, "utf8"));
      if (Array.isArray(cached.events) && cached.events.length > 0) {
        return {
          ...r,
          events: cached.events,
          stats: { ...r.stats, fetched: cached.events.length, fromCache: true, cacheSavedAt: cached.savedAt }
        };
      }
    } catch {
      // ignore broken cache
    }
  }
  return r;
});

// Re-apply latest category & quality scoring to all items (including cached ones)
const rawCombined = [...manualEvents, ...allResults.flatMap((r) => r.events || [])].map((ev) => {
  const category = ev.sourceId === "manual" && ev.category ? ev.category : detectCategory(ev.title, ev.summary, ev.tags);
  const quality = computeQualityScore({ ...ev, category });
  return { ...ev, category, ...quality };
});

// Filter by date window (keep upcoming + recent past for dated events; keep recent 25 days for undated leads)
const todayStr = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const todayMs = new Date(`${todayStr}T00:00:00+08:00`).getTime();
const minMs = todayMs - (cfg.windowDaysPast ?? 7) * 86400000;
const maxMs = todayMs + (cfg.windowDaysFuture ?? 90) * 86400000;
const minLeadMs = todayMs - 25 * 86400000;

const inWindowAll = rawCombined.filter((ev) => {
  if (ev.date) {
    const ms = new Date(`${ev.date}T00:00:00+08:00`).getTime();
    if (Number.isNaN(ms)) return true;
    return ms >= minMs && ms <= maxMs;
  }
  if (ev.publishedAt) {
    const ms = new Date(`${ev.publishedAt}T00:00:00+08:00`).getTime();
    if (Number.isNaN(ms)) return true;
    return ms >= minLeadMs && ms <= todayMs + 2 * 86400000;
  }
  return true;
});

const inWindow = inWindowAll.filter((ev) => {
  if (ev.mode === "线上") return false;
  if (isOnlineOrNoiseEvent(ev.title, ev.venue, ev.summary)) return false;
  // Filter out low-quality marketing/filler items (keep score >= 50)
  if ((ev.qualityScore ?? 60) < 50) return false;
  return true;
});
const filteredOnlineOrNoise = inWindowAll.length - inWindow.length;

const deduped = deduplicateEvents(inWindow);

// Sort: dated upcoming ascending (same day sorted by qualityScore desc) -> undated fresh leads by qualityScore desc -> recent past desc
deduped.sort((a, b) => {
  const aRank = a.date ? (a.date >= todayStr ? 0 : 2) : 1;
  const bRank = b.date ? (b.date >= todayStr ? 0 : 2) : 1;
  if (aRank !== bRank) return aRank - bRank;
  if (aRank === 0) {
    const dc = a.date.localeCompare(b.date);
    if (dc !== 0) return dc;
    return (b.qualityScore || 0) - (a.qualityScore || 0);
  }
  if (aRank === 1) {
    const qc = (b.qualityScore || 0) - (a.qualityScore || 0);
    if (qc !== 0) return qc;
    return (b.publishedAt || "0000-00-00").localeCompare(a.publishedAt || "0000-00-00");
  }
  return b.date.localeCompare(a.date);
});

const upcomingCount = deduped.filter((e) => e.date && e.date >= todayStr).length;
const recentPastCount = deduped.filter((e) => e.date && e.date < todayStr).length;
const socialLeadCount = deduped.filter((e) => e.channel === "x" || e.channel === "xiaohongshu" || e.channel === "wechat" || e.channel === "news" || e.contentType === "lead").length;
const officialCount = deduped.filter((e) => e.trustLevel === "official").length;
const leadCount = deduped.filter((e) => e.trustLevel === "lead").length;

const report = {
  generatedAt: new Date().toISOString(),
  beijingDate: todayStr,
  durationMs: Date.now() - startTs,
  totals: {
    rawFetched: rawCombined.length,
    inWindow: inWindow.length,
    filteredOnlineOrNoise,
    finalDeduped: deduped.length,
    upcoming: upcomingCount,
    recentPast: recentPastCount,
    socialLeads: socialLeadCount,
    official: officialCount,
    leads: leadCount
  },
  bySource: Object.fromEntries(allResults.map((r) => [r.source, r.stats])),
  byChannel: deduped.reduce((acc, e) => {
    acc[e.channel || "official"] = (acc[e.channel || "official"] || 0) + 1;
    return acc;
  }, {}),
  byCategory: deduped.reduce((acc, e) => {
    acc[e.category] = (acc[e.category] || 0) + 1;
    return acc;
  }, {}),
  byDistrict: deduped.reduce((acc, e) => {
    acc[e.district] = (acc[e.district] || 0) + 1;
    return acc;
  }, {})
};

const outDir = path.resolve(__dirname, "../data");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "events-live.json"),
  JSON.stringify({ meta: report, events: deduped }, null, 2),
  "utf8"
);
fs.writeFileSync(path.join(outDir, "crawl-report.json"), JSON.stringify(report, null, 2), "utf8");

console.log("\n✅ 采集完成！");
console.log(JSON.stringify(report, null, 2));
console.log("\n📋 近期活动与线索预览（前 20 条）：");
for (const ev of deduped.slice(0, 20)) {
  console.log(
    `  [${ev.date || `线索:${ev.publishedAt || "近期"}`}] [${ev.channel}] [${ev.category}] [${ev.district}] ${ev.title}  (${ev.sourceName})`
  );
}
