import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crawlLianpu } from "./sources/lianpu.mjs";
import { crawlWaytoAGI } from "./sources/waytoagi.mjs";
import { crawlHuodongxing } from "./sources/huodongxing.mjs";
import { crawlModelScope } from "./sources/modelscope.mjs";
import { crawlCifnews } from "./sources/cifnews.mjs";
import { crawlBaijing } from "./sources/baijing.mjs";
import { crawlDoubanHz } from "./sources/douban-hz.mjs";
import { crawlHzVenues } from "./sources/hz-venues.mjs";
import { crawlLuma } from "./sources/luma.mjs";
import { crawlOfficialCn } from "./sources/official-cn.mjs";
import { crawlNewsRss } from "./sources/news-rss.mjs";
import { crawlXTwitter } from "./sources/x-twitter.mjs";
import { crawlXiaohongshu } from "./sources/xiaohongshu.mjs";
import { crawlWechatMp } from "./sources/wechat-mp.mjs";
import { fetchHangzhouHubs } from "./sources/hangzhou-hubs.mjs";
import { fetchExtraPlatforms } from "./sources/extra-platforms.mjs";
import {
  CATEGORIES,
  HUB_ZONES,
  calibrateEventScores,
  classifyCircleBuilding,
  computeDualScore,
  deduplicateEvents,
  detectCategory,
  detectCoffeeChat,
  detectDistrict,
  detectHubZone,
  isOnlineOrNoiseEvent,
  isTargetEvent,
  normalizeEvent
} from "./lib/normalize.mjs";
import { enrichEventsWithLLM } from "./lib/llm-enrich.mjs";
import {
  classifyRecordBucket,
  enrichLeadItem,
  getBeijingTodayStr,
  isConcludedNewsLead,
  isNonActionableLead
} from "./lib/leads.mjs";
import { resolveGoogleNewsUrls } from "./lib/url-resolver.mjs";
import { isMarketingBait } from "./sources/_filters.mjs";
import {
  PIPELINE_RULES,
  applyFeaturedCuration,
  calibrateWithTier,
  classifyPublishBucket,
  evaluateL1HardFilter,
  resolveSourceTier,
  sanitizeEventTrustworthiness
} from "./lib/pipeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cfgPath = path.join(__dirname, "config", "sources.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));

const startTs = Date.now();
console.log("🚀 AIMEET 多源采集引擎启动（16 源：官方平台 + 魔搭 API + 雨果跨境 + 白鲸出海 + 豆瓣同城 + 杭州会展场馆 + 园区高校 + 掘金/创投 + X + 小红书 + 公众号 + 资讯）...");

const sourceTierMap = {
  manual: "A",
  lianpu: cfg.lianpu?.tier || "A",
  huodongxing: cfg.huodongxing?.tier || "A",
  modelscope: cfg.modelscope?.tier || "A",
  cifnews: cfg.cifnews?.tier || "A",
  baijing: cfg.baijing?.tier || "A",
  "hz-venues": cfg.hzVenues?.tier || "A",
  luma: cfg.luma?.tier || "A",
  official: cfg.officialCn?.tier || "A",
  waytoagi: cfg.waytoagi?.tier || "B",
  "douban-hz": cfg.doubanHz?.tier || "B",
  extraPlatforms: cfg.extraPlatforms?.tier || "B",
  "extra-platforms": cfg.extraPlatforms?.tier || "B",
  "hangzhou-hubs": cfg.hangzhouHubs?.tier || "C",
  news: cfg.newsRss?.tier || "C",
  x: cfg.xTwitter?.tier || "D",
  xiaohongshu: cfg.xiaohongshu?.tier || "D",
  wechat: cfg.wechatMp?.tier || "D"
};

// Load previous report to track consecutive zero-yield runs per source
const prevReportPath = path.resolve(__dirname, "../data/crawl-report.json");
let prevZeroRuns = {};
if (fs.existsSync(prevReportPath)) {
  try {
    const prev = JSON.parse(fs.readFileSync(prevReportPath, "utf8"));
    for (const [k, st] of Object.entries(prev?.bySource || {})) {
      if (typeof st?.consecutiveZeroRuns === "number") prevZeroRuns[k] = st.consecutiveZeroRuns;
    }
  } catch {
    // ignore
  }
}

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

async function runHangzhouHubs(hubCfg) {
  if (!hubCfg || hubCfg.enabled === false) {
    return { source: "hangzhou-hubs", events: [], stats: { fetched: 0, disabled: true, errors: [] } };
  }
  try {
    const res = await fetchHangzhouHubs(hubCfg);
    const rawItems = Array.isArray(res?.events)
      ? res.events
      : Array.isArray(res?.items)
      ? res.items
      : [];
    const events = rawItems.map((item) =>
      normalizeEvent({
        ...item,
        sourceId: item.sourceId || "hangzhou-hubs",
        sourceName: item.sourceName || "杭州园区与高校枢纽",
        channel: item.channel || item.sourceChannel || "hubs",
        trustLevel: item.trustLevel || (item.isLead ? "lead" : "official")
      })
    );
    return {
      source: res?.source || "hangzhou-hubs",
      events,
      stats: {
        ...(res?.stats || {}),
        fetched: events.length,
        errors: res?.errors || res?.stats?.errors || []
      }
    };
  } catch (err) {
    return {
      source: "hangzhou-hubs",
      events: [],
      stats: { fetched: 0, errors: [`hangzhou-hubs: ${err.message}`] }
    };
  }
}

async function runExtraPlatforms(extraCfg) {
  if (!extraCfg || extraCfg.enabled === false) {
    return { source: "extraPlatforms", events: [], stats: { fetched: 0, disabled: true, byPlatform: {}, errors: [] } };
  }
  try {
    const res = await fetchExtraPlatforms(extraCfg);
    const rawItems = Array.isArray(res?.events)
      ? res.events
      : Array.isArray(res?.items)
      ? res.items
      : [];
    const events = rawItems.map((item) =>
      normalizeEvent({
        ...item,
        sourceId: item.sourceId || "extraPlatforms",
        sourceName: item.sourceName || "杭州科技与会展平台",
        channel: item.channel || item.sourceChannel || "official",
        trustLevel: item.trustLevel || (item.isLead ? "lead" : "official")
      })
    );
    return {
      source: "extraPlatforms",
      events,
      stats: {
        ...(res?.stats || {}),
        fetched: events.length,
        errors: res?.errors || res?.stats?.errors || []
      }
    };
  } catch (err) {
    return {
      source: "extraPlatforms",
      events: [],
      stats: { fetched: 0, byPlatform: {}, errors: [`extraPlatforms: ${err.message}`] }
    };
  }
}

// Run X first so any discovered lu.ma slugs can be enriched by Luma crawler
const xRes = await crawlXTwitter(cfg.xTwitter);

// Run remaining sources in parallel
const [
  lianpuRes,
  waytoagiRes,
  hdxRes,
  modelscopeRes,
  cifnewsRes,
  baijingRes,
  doubanHzRes,
  hzVenuesRes,
  lumaRes,
  officialRes,
  hubsRes,
  extraPlatformsRes,
  xhsRes,
  wechatRes,
  newsRes
] = await Promise.all([
  crawlLianpu(cfg.lianpu),
  crawlWaytoAGI(cfg.waytoagi),
  crawlHuodongxing(cfg.huodongxing),
  crawlModelScope(cfg.modelscope),
  crawlCifnews(cfg.cifnews),
  crawlBaijing(cfg.baijing),
  crawlDoubanHz(cfg.doubanHz),
  crawlHzVenues(cfg.hzVenues),
  crawlLuma(cfg.luma, xRes.discoveredLumaSlugs || []),
  crawlOfficialCn(cfg.officialCn),
  runHangzhouHubs(cfg.hangzhouHubs),
  runExtraPlatforms(cfg.extraPlatforms),
  crawlXiaohongshu(cfg.xiaohongshu),
  crawlWechatMp(cfg.wechatMp),
  crawlNewsRss(cfg.newsRss)
]);

const manualEvents = loadManualEvents();
const rawResults = [
  lianpuRes,
  waytoagiRes,
  hdxRes,
  modelscopeRes,
  cifnewsRes,
  baijingRes,
  doubanHzRes,
  hzVenuesRes,
  lumaRes,
  officialRes,
  hubsRes,
  extraPlatformsRes,
  xRes,
  xhsRes,
  wechatRes,
  newsRes
];

// Source-level resilience cache: never lose events if one site temporarily rate-limits (48h max age)
const SOURCE_CACHE_MAX_AGE_MS = 48 * 3600 * 1000;
const cacheDir = path.resolve(__dirname, "../data/source-cache");
fs.mkdirSync(cacheDir, { recursive: true });
const allResults = rawResults.map((r) => {
  const cFile = path.join(cacheDir, `${r.source}.json`);
  if (r.events && r.events.length > 0) {
    fs.writeFileSync(cFile, JSON.stringify({ savedAt: new Date().toISOString(), events: r.events }, null, 2), "utf8");
    return r;
  }
  if (!r.stats?.disabled && fs.existsSync(cFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cFile, "utf8"));
      const savedMs = cached.savedAt ? Date.parse(cached.savedAt) : fs.statSync(cFile).mtimeMs;
      const ageMs = Number.isFinite(savedMs) ? Date.now() - savedMs : Infinity;
      const cacheAgeHours = Number.isFinite(ageMs) ? Math.round((ageMs / 3600000) * 10) / 10 : null;
      if (ageMs > SOURCE_CACHE_MAX_AGE_MS) {
        return {
          ...r,
          stats: {
            ...r.stats,
            cacheSkippedStale: true,
            cacheSavedAt: cached.savedAt || null,
            cacheAgeHours
          }
        };
      }
      if (Array.isArray(cached.events) && cached.events.length > 0) {
        return {
          ...r,
          events: cached.events,
          stats: {
            ...r.stats,
            fetched: cached.events.length,
            fromCache: true,
            cacheSavedAt: cached.savedAt || null,
            cacheAgeHours
          }
        };
      }
    } catch {
      // ignore broken cache
    }
  }
  return r;
});

const todayStr = getBeijingTodayStr();

// Re-apply latest hub zone, category, recordType & dual-dimension scoring to all items (including cached ones)
const rawCombined = [...manualEvents, ...allResults.flatMap((r) => r.events || [])].map((ev) => {
  const locationContext = `${ev.venue || ""} ${ev.title || ""} ${ev.summary || ""} ${ev.organizer || ""} ${ev.sourceName || ""}`;
  const district =
    ev.district && ev.district !== "杭州市区"
      ? ev.district
      : detectDistrict(locationContext);
  const hubZone = detectHubZone(district, locationContext);
  const category =
    ev.sourceId === "manual" && ev.category && CATEGORIES.includes(ev.category)
      ? ev.category
      : detectCategory(ev.title, ev.summary, ev.tags);
  const recordType = classifyRecordBucket(ev, todayStr);
  const isCoffeeChat = detectCoffeeChat(ev.title, ev.summary, ev.tags, category);
  const circleInfo = classifyCircleBuilding({ ...ev, category });
  const dual = computeDualScore({ ...ev, district, hubZone, category });
  return {
    ...ev,
    district,
    hubZone,
    category,
    recordType,
    contentType: recordType,
    isCoffeeChat,
    ...circleInfo,
    ...dual,
    enrichedBy: ev.enrichedBy || "rules"
  };
});

// Filter by date window (keep upcoming + recent past for dated events; keep recent 25 days for undated leads)
const todayMs = new Date(`${todayStr}T00:00:00+08:00`).getTime();
const minMs = todayMs - (cfg.windowDaysPast ?? 2) * 86400000;
const maxMs = todayMs + (cfg.windowDaysFuture ?? 90) * 86400000;
const minLeadMs = todayMs - 25 * 86400000;

// L0–L1: Hard Filter with auditable reject log
const auditDropped = [];
const l1Ctx = { todayStr, todayMs, minMs, maxMs, minLeadMs };
let filteredMarketingBait = 0;

const inWindow = rawCombined
  .map((ev) => ({ ...ev, city: ev.city || cfg.city || "杭州", tier: resolveSourceTier(ev, sourceTierMap) }))
  .filter((ev) => {
    const l1 = evaluateL1HardFilter(ev, l1Ctx);
    if (!l1.pass) {
      if (l1.reason === "营销引流/卖课") filteredMarketingBait++;
      auditDropped.push({
        title: (ev.title || "").slice(0, 80),
        source: ev.sourceName || ev.sourceId || "unknown",
        tier: ev.tier,
        stage: "L1",
        reason: l1.reason
      });
      return false;
    }
    if ((ev.overallScore ?? 60) < 48) {
      auditDropped.push({
        title: (ev.title || "").slice(0, 80),
        source: ev.sourceName || ev.sourceId || "unknown",
        tier: ev.tier,
        stage: "L1",
        reason: `初始评分过低(${ev.overallScore ?? 0})`
      });
      return false;
    }
    return true;
  });
const inWindowAll = rawCombined;
const filteredOnlineOrNoise = rawCombined.length - inWindow.length;

const deduped = deduplicateEvents(inWindow);

// Optional OpenAI-compatible LLM enrichment (gracefully skips when LLM_API_KEY is unset)
const llmRes = await enrichEventsWithLLM(deduped);

// Re-apply time-window, concluded-news filter & score threshold after LLM enrichment so backfilled dates/scores cannot bypass filtering
let filteredPostLlmWindow = 0;
let filteredPostLlmScore = 0;
let filteredConcludedLeads = 0;
const rawFinalEvents = llmRes.events
  .filter((ev) => {
    if (ev.date) {
      const startMs = new Date(`${ev.date}T00:00:00+08:00`).getTime();
      const endStr = ev.endDate || ev.date;
      const endMs = new Date(`${endStr}T00:00:00+08:00`).getTime();
      if ((!Number.isNaN(endMs) && endMs < minMs) || (!Number.isNaN(startMs) && startMs > maxMs)) {
        filteredPostLlmWindow++;
        return false;
      }
    }
    if (isMarketingBait(ev.title, ev.summary, ev.organizer)) {
      filteredMarketingBait++;
      return false;
    }
    if (isOnlineOrNoiseEvent(ev.title, ev.venue, ev.summary)) {
      return false;
    }
    const bucket = classifyRecordBucket(ev, todayStr);
    if (bucket === "lead" && isNonActionableLead(ev, todayStr)) {
      filteredConcludedLeads++;
      return false;
    }
    if (isConcludedNewsLead(ev)) {
      filteredConcludedLeads++;
      return false;
    }
    const minScore = ev.enrichedBy === "llm" ? 52 : 48;
    if ((ev.overallScore ?? 60) < minScore) {
      filteredPostLlmScore++;
      return false;
    }
    return true;
  })
  .map((ev) => {
    const guarded = sanitizeEventTrustworthiness(ev, { todayStr, nowMs: Date.now() });
    const calibrated = calibrateWithTier({ ...guarded, _scoreCalibrated: true }, sourceTierMap);
    const nextEv = { ...guarded, ...calibrated, city: guarded.city || cfg.city || "杭州" };
    const finalGuarded = sanitizeEventTrustworthiness(nextEv, { todayStr, nowMs: Date.now() });
    const circleInfo = classifyCircleBuilding(finalGuarded);
    const publishBucket = classifyPublishBucket(finalGuarded, todayStr, sourceTierMap);
    const recordType = classifyRecordBucket(finalGuarded, todayStr);
    const enriched = recordType === "lead"
      ? enrichLeadItem(finalGuarded, todayStr)
      : { ...finalGuarded, recordType: "event", contentType: "event" };
    return { ...enriched, ...circleInfo, publishBucket };
  })
  .filter((ev) => {
    if (ev.publishBucket === "drop") {
      auditDropped.push({
        title: (ev.title || "").slice(0, 80),
        source: ev.sourceName || ev.sourceId || "unknown",
        tier: ev.tier,
        stage: "L5",
        reason: "publishBucket=drop"
      });
      return false;
    }
    return true;
  });

const finalEvents = applyFeaturedCuration(rawFinalEvents, todayStr, sourceTierMap);

// Resolve Google News RSS redirect links to direct target URLs (cached in data/url-cache.json)
const urlResolveRes = await resolveGoogleNewsUrls(finalEvents, {
  enableNetwork: true,
  concurrency: 5,
  timeoutMs: 8000
});
const resolvedFinalEvents = urlResolveRes.items;

// Sort: official upcoming ascending -> leads (dated_social asc -> upcoming_lead -> industry_news) -> recent past desc
const LEAD_KIND_ORDER = { dated_social: 0, upcoming_lead: 1, industry_news: 2 };
resolvedFinalEvents.sort((a, b) => {
  const aEnd = a.endDate || a.date;
  const bEnd = b.endDate || b.date;
  const aRank = a.recordType === "event" && aEnd ? (aEnd >= todayStr ? 0 : 2) : 1;
  const bRank = b.recordType === "event" && bEnd ? (bEnd >= todayStr ? 0 : 2) : 1;
  if (aRank !== bRank) return aRank - bRank;
  if (aRank === 0) {
    const dc = a.date.localeCompare(b.date);
    if (dc !== 0) return dc;
    return (b.overallScore || 0) - (a.overallScore || 0);
  }
  if (aRank === 1) {
    const ka = LEAD_KIND_ORDER[a.leadKind] ?? 1;
    const kb = LEAD_KIND_ORDER[b.leadKind] ?? 1;
    if (ka !== kb) return ka - kb;
    if (a.leadKind === "dated_social") {
      const dc = (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
      if (dc !== 0) return dc;
    }
    const qc = (b.overallScore || 0) - (a.overallScore || 0);
    if (qc !== 0) return qc;
    return (b.publishedAt || "0000-00-00").localeCompare(a.publishedAt || "0000-00-00");
  }
  const dc = (b.date || "").localeCompare(a.date || "");
  if (dc !== 0) return dc;
  return (b.overallScore || 0) - (a.overallScore || 0);
});

const confirmedEventCount = resolvedFinalEvents.filter((e) => e.recordType === "event").length;
const leadRecordCount = resolvedFinalEvents.filter((e) => e.recordType === "lead").length;
const upcomingCount = resolvedFinalEvents.filter((e) => e.recordType === "event" && (e.endDate || e.date) >= todayStr).length;
const recentPastCount = resolvedFinalEvents.filter((e) => e.recordType === "event" && (e.endDate || e.date) < todayStr).length;
const socialLeadCount = resolvedFinalEvents.filter(
  (e) => e.recordType === "lead" || e.channel === "x" || e.channel === "xiaohongshu" || e.channel === "wechat" || e.channel === "news"
).length;
const officialCount = resolvedFinalEvents.filter((e) => e.trustLevel === "official").length;
const circleBuildingCount = resolvedFinalEvents.filter((e) => e.circleFit && (!e.date || (e.endDate || e.date) >= todayStr)).length;

const byHub = Object.fromEntries(HUB_ZONES.map((z) => [z, 0]));
for (const e of resolvedFinalEvents) {
  const z = HUB_ZONES.includes(e.hubZone) ? e.hubZone : "其他片区";
  byHub[z] = (byHub[z] || 0) + 1;
}

const byIntent = { knowledge: 0, collab: 0, both: 0 };
for (const e of resolvedFinalEvents) {
  const k = e.primaryIntent === "knowledge" || e.primaryIntent === "collab" ? e.primaryIntent : "both";
  byIntent[k] = (byIntent[k] || 0) + 1;
}

const leadItems = resolvedFinalEvents.filter((e) => e.recordType === "lead");
const byLeadKind = leadItems.reduce(
  (acc, e) => {
    const k =
      e.leadKind === "dated_social" || e.leadKind === "industry_news"
        ? e.leadKind
        : "upcoming_lead";
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  },
  { dated_social: 0, upcoming_lead: 0, industry_news: 0 }
);
const byLeadPlatform = leadItems.reduce((acc, e) => {
  const k = e.platformKey || "community";
  acc[k] = (acc[k] || 0) + 1;
  return acc;
}, {});

const bySourceWithHealth = Object.fromEntries(
  allResults.map((r) => {
    const fetchedCount = r.events?.length || 0;
    const isZero = !r.stats?.disabled && fetchedCount === 0;
    const consecutiveZeroRuns = isZero ? (prevZeroRuns[r.source] || 0) + 1 : 0;
    const healthAlert = consecutiveZeroRuns >= PIPELINE_RULES.staleZeroRunAlertThreshold;
    return [
      r.source,
      {
        ...r.stats,
        tier: sourceTierMap[r.source] || "C",
        consecutiveZeroRuns,
        healthAlert
      }
    ];
  })
);

const funnel = {
  rawFetched: rawCombined.length,
  afterL1HardFilter: inWindow.length,
  afterL3Dedup: deduped.length,
  afterLlmAndL4: finalEvents.length,
  finalPublished: resolvedFinalEvents.length,
  droppedL1: auditDropped.filter((d) => d.stage === "L1").length,
  droppedL5: auditDropped.filter((d) => d.stage === "L5").length,
  droppedDedup: Math.max(0, inWindow.length - deduped.length),
  droppedLlmSpam: llmRes.stats.filteredSpam || 0,
  featuredCount: resolvedFinalEvents.filter((e) => e.publishBucket === "featured").length
};

const report = {
  generatedAt: new Date().toISOString(),
  beijingDate: todayStr,
  durationMs: Date.now() - startTs,
  llmEnabled: Boolean(llmRes.stats.enabled),
  llmStats: llmRes.stats,
  urlResolveStats: urlResolveRes.stats,
  funnel,
  totals: {
    rawFetched: rawCombined.length,
    inWindow: inWindow.length,
    filteredOnlineOrNoise,
    filteredMarketingBait,
    filteredConcludedLeads,
    filteredByLlmSpam: llmRes.stats.filteredSpam || 0,
    filteredPostLlmWindow,
    filteredPostLlmScore,
    finalDeduped: resolvedFinalEvents.length,
    events: confirmedEventCount,
    leads: leadRecordCount,
    datedSocial: byLeadKind.dated_social,
    upcomingLeads: byLeadKind.upcoming_lead,
    industryNews: byLeadKind.industry_news,
    upcoming: upcomingCount,
    recentPast: recentPastCount,
    socialLeads: socialLeadCount,
    official: officialCount,
    circleBuilding: circleBuildingCount
  },
  bySource: bySourceWithHealth,
  byChannel: resolvedFinalEvents.reduce((acc, e) => {
    acc[e.channel || "official"] = (acc[e.channel || "official"] || 0) + 1;
    return acc;
  }, {}),
  byLeadKind,
  byLeadPlatform,
  byCategory: resolvedFinalEvents.reduce((acc, e) => {
    acc[e.category] = (acc[e.category] || 0) + 1;
    return acc;
  }, {}),
  byHub,
  byIntent,
  byDistrict: resolvedFinalEvents.reduce((acc, e) => {
    acc[e.district] = (acc[e.district] || 0) + 1;
    return acc;
  }, {})
};

const outDir = path.resolve(__dirname, "../data");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "events-live.json"),
  JSON.stringify({ meta: report, events: resolvedFinalEvents }, null, 2),
  "utf8"
);
fs.writeFileSync(path.join(outDir, "crawl-report.json"), JSON.stringify(report, null, 2), "utf8");
fs.writeFileSync(
  path.join(outDir, "filter-audit.json"),
  JSON.stringify(
    {
      generatedAt: report.generatedAt,
      beijingDate: todayStr,
      funnel,
      droppedCount: auditDropped.length,
      droppedByReason: auditDropped.reduce((acc, d) => {
        acc[d.reason] = (acc[d.reason] || 0) + 1;
        return acc;
      }, {}),
      dropped: auditDropped
    },
    null,
    2
  ),
  "utf8"
);

console.log("\n✅ 采集完成！");
console.log(JSON.stringify(report, null, 2));
console.log("\n📋 近期活动与线索预览（前 20 条）：");
for (const ev of resolvedFinalEvents.slice(0, 20)) {
  console.log(
    `  [${ev.date || `线索:${ev.publishedAt || "近期"}`}] [${ev.hubZone}] [${ev.category}] [知${ev.knowledgeScore}/合${ev.collabScore}] ${ev.title}  (${ev.sourceName})`
  );
}
