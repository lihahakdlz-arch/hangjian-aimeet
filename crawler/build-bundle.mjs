import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { calibrateEventScores, classifyCircleBuilding, deduplicateEvents, detectCoffeeChat, isNonHangzhouVenue } from "./lib/normalize.mjs";
import {
  classifyRecordBucket,
  enrichLeadItem,
  getBeijingTodayStr,
  isNonActionableLead
} from "./lib/leads.mjs";
import { resolveGoogleNewsUrls } from "./lib/url-resolver.mjs";
import { isMarketingBait } from "./sources/_filters.mjs";
import {
  PIPELINE_RULES,
  applyFeaturedCuration,
  calibrateWithTier,
  classifyPublishBucket,
  sanitizeEventTrustworthiness
} from "./lib/pipeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsPath = path.resolve(__dirname, "../data/events-live.json");
const circlesPath = path.resolve(__dirname, "../data/circles.json");
const live = JSON.parse(fs.readFileSync(eventsPath, "utf8"));
const circles = fs.existsSync(circlesPath) ? JSON.parse(fs.readFileSync(circlesPath, "utf8")) : [];

const meta = live.meta || {};
const rawItems = Array.isArray(live.events) ? live.events : [];

// Apply offline cached / legacy base64 Google News URL resolutions (zero network delay)
const { items: urlResolvedItems, stats: urlCacheStats } = await resolveGoogleNewsUrls(rawItems, {
  enableNetwork: false
});

// Ensure every item carries up-to-date isCoffeeChat and honest timeKnown/startAt fields,
// and immediately drop any non-Hangzhou or marketing/lead-gen bait even when rebuilding from existing data.
let filteredMarketingBait = 0;
let filteredNonHangzhou = 0;
const preDedupItems = urlResolvedItems
  .filter((item) => {
    if (isNonHangzhouVenue(item.title, item.venue, item.summary)) {
      filteredNonHangzhou++;
      return false;
    }
    if (isMarketingBait(item.title, item.summary, item.organizer)) {
      filteredMarketingBait++;
      return false;
    }
    if (/心理疗愈|音乐治疗|正念冥想|颂钵|芳香疗法|瑜伽|塔罗/.test(`${item.title || ""} ${item.summary || ""}`)) {
      return false;
    }
    return true;
  })
  .map((item) => {
    const hasParsedTime = Boolean(item.timeText && /\d{1,2}:\d{2}/.test(item.timeText));
    const looksFabricated09 =
      typeof item.startAt === "string" && /T09:00:00\+08:00$/.test(item.startAt) && !hasParsedTime;
    const timeKnown =
      typeof item.timeKnown === "boolean"
        ? item.timeKnown
        : Boolean(hasParsedTime || (item.startAt && !looksFabricated09));
    const startAt = timeKnown ? item.startAt || null : null;

    const guarded = sanitizeEventTrustworthiness(item, {
      todayStr: meta.beijingDate || getBeijingTodayStr(),
      nowMs: meta.generatedAt ? Date.parse(meta.generatedAt) || Date.now() : Date.now()
    });
    const calibrated = calibrateWithTier({ ...guarded, _scoreCalibrated: true });
    const finalItem = sanitizeEventTrustworthiness({ ...guarded, ...calibrated }, {
      todayStr: meta.beijingDate || getBeijingTodayStr(),
      nowMs: meta.generatedAt ? Date.parse(meta.generatedAt) || Date.now() : Date.now()
    });

    const circleInfo = classifyCircleBuilding(finalItem);
    return {
      ...finalItem,
      ...circleInfo,
      city: finalItem.city || "杭州",
      timeKnown,
      startAt,
      isCoffeeChat:
        typeof finalItem.isCoffeeChat === "boolean"
          ? finalItem.isCoffeeChat
          : detectCoffeeChat(finalItem.title, finalItem.summary, finalItem.tags, finalItem.category)
    };
  });

const allItems = deduplicateEvents(preDedupItems);

const todayStr = meta.beijingDate || getBeijingTodayStr();

const events = [];
const rawLeads = [];
for (const item of allItems) {
  const bucket = classifyRecordBucket(item, todayStr);
  if (bucket === "event") {
    events.push({ ...item, recordType: "event", contentType: "event" });
  } else {
    rawLeads.push(item);
  }
}

const LEAD_KIND_ORDER = { dated_social: 0, upcoming_lead: 1, industry_news: 2 };
const leads = rawLeads
  .filter((item) => !isNonActionableLead(item, todayStr))
  .map((item) => enrichLeadItem(item, todayStr))
  .sort((a, b) => {
    const ka = LEAD_KIND_ORDER[a.leadKind] ?? 1;
    const kb = LEAD_KIND_ORDER[b.leadKind] ?? 1;
    if (ka !== kb) return ka - kb;
    if (a.leadKind === "dated_social") {
      const dc = (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
      if (dc !== 0) return dc;
      return (b.overallScore || 0) - (a.overallScore || 0);
    }
    if (a.leadKind === "industry_news") {
      const pc = (b.publishedAt || "0000-00-00").localeCompare(a.publishedAt || "0000-00-00");
      if (pc !== 0) return pc;
      return (b.overallScore || 0) - (a.overallScore || 0);
    }
    const sc = (b.overallScore || 0) - (a.overallScore || 0);
    if (sc !== 0) return sc;
    return (b.publishedAt || "0000-00-00").localeCompare(a.publishedAt || "0000-00-00");
  });

const filteredConcludedLeadCount = rawLeads.length - leads.length;

const bucketedEvents = events.map((e) => ({
  ...e,
  publishBucket: classifyPublishBucket(e, todayStr)
}));
const bucketedLeads = leads.map((e) => ({
  ...e,
  publishBucket: classifyPublishBucket(e, todayStr)
}));

const enrichedEvents = applyFeaturedCuration(
  bucketedEvents.filter((e) => e.publishBucket !== "drop"),
  todayStr
);
const enrichedLeads = bucketedLeads.filter((e) => e.publishBucket !== "drop");
const filteredDroppedCount =
  bucketedEvents.length - enrichedEvents.length + (bucketedLeads.length - enrichedLeads.length);

const upcomingEventsCount = enrichedEvents.filter((e) => (e.endDate || e.date) >= todayStr).length;
const pastEventsCount = enrichedEvents.filter((e) => (e.endDate || e.date) < todayStr).length;
const datedSocialCount = enrichedLeads.filter((item) => item.leadKind === "dated_social").length;
const upcomingLeadCount = enrichedLeads.filter((item) => item.leadKind === "upcoming_lead").length;
const industryNewsCount = enrichedLeads.filter((item) => item.leadKind === "industry_news").length;
const coffeeChatCount = [...enrichedEvents, ...enrichedLeads].filter((item) => item.isCoffeeChat).length;
const circleBuildingCount = [...enrichedEvents, ...enrichedLeads].filter(
  (item) => item.circleFit && (!item.date || (item.endDate || item.date) >= todayStr)
).length;

const publishedFeaturedCount = [...enrichedEvents, ...enrichedLeads].filter(
  (e) => e.publishBucket === "featured"
).length;

const livePayload = {
  generatedAt: meta.generatedAt || new Date().toISOString(),
  beijingDate: todayStr,
  rules: PIPELINE_RULES,
  funnel: {
    ...(meta.funnel || {}),
    rawFetched: meta.funnel?.rawFetched ?? meta.totals?.rawFetched ?? 0,
    afterL1HardFilter: meta.funnel?.afterL1HardFilter ?? meta.totals?.inWindow ?? 0,
    afterL3Dedup: meta.funnel?.afterL3Dedup ?? meta.totals?.finalDeduped ?? 0,
    finalPublished: enrichedEvents.length + enrichedLeads.length,
    featuredCount: publishedFeaturedCount
  },
  totals: {
    ...(meta.totals || {}),
    events: enrichedEvents.length,
    upcoming: upcomingEventsCount,
    recentPast: pastEventsCount,
    leads: enrichedLeads.length,
    datedSocial: datedSocialCount,
    upcomingLeads: upcomingLeadCount,
    industryNews: industryNewsCount,
    filteredNonHangzhou,
    filteredMarketingBait,
    filteredConcludedLeads: filteredConcludedLeadCount,
    filteredDropped: filteredDroppedCount,
    coffeeChats: coffeeChatCount,
    circleBuilding: circleBuildingCount
  },
  byHub: meta.byHub || {},
  byCategory: meta.byCategory || {},
  byIntent: meta.byIntent || {},
  llmEnabled: Boolean(meta.llmEnabled),
  events: enrichedEvents,
  leads: enrichedLeads,
  circles
};

const bundleJs = [
  "// Auto-generated from data/events-live.json",
  `window.__HANGJIAN_LIVE__=${JSON.stringify(livePayload)};`,
  ""
].join("\n");

const siteDir = path.resolve(__dirname, "../site");
fs.mkdirSync(siteDir, { recursive: true });
const outPath = path.join(siteDir, "data-live.js");
fs.writeFileSync(outPath, bundleJs, "utf8");
const kb = (Buffer.byteLength(bundleJs, "utf8") / 1024).toFixed(1);
const resolvedUrlCount = urlCacheStats.cacheHits + urlCacheStats.decodedOffline;
console.log(
  `✅ 已生成 site/data-live.js (${kb} KB) — 正式活动: ${enrichedEvents.length}（近期正式 ${upcomingEventsCount} / 近期回顾 ${pastEventsCount}），社媒线索: ${enrichedLeads.length}（已定档社媒 ${datedSocialCount} / 未定档预告 ${upcomingLeadCount} / 行业快讯 ${industryNewsCount}，过滤营销引流 ${filteredMarketingBait} / 已落幕回顾 ${filteredConcludedLeadCount} / 丢弃 drop ${filteredDroppedCount}），直链缓存命中: ${resolvedUrlCount}/${urlCacheStats.googleNewsUrls}，Coffee Chat 相关: ${coffeeChatCount}，生态与圈子: ${circles.length}（生态合作方 ${circles.filter((c) => c.roleType === "ecosystem").length} / 同频共创人 ${circles.filter((c) => c.roleType === "peer").length} / 社区主理人 ${circles.filter((c) => c.roleType === "host").length}），LLM: ${livePayload.llmEnabled ? "开启" : "规则模式"}`
);
