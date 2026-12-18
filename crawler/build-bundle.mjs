import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectCoffeeChat } from "./lib/normalize.mjs";
import {
  classifyRecordBucket,
  enrichLeadItem,
  getBeijingTodayStr,
  isConcludedNewsLead
} from "./lib/leads.mjs";
import { resolveGoogleNewsUrls } from "./lib/url-resolver.mjs";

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

// Ensure every item carries up-to-date isCoffeeChat and honest timeKnown/startAt fields
const allItems = urlResolvedItems.map((item) => {
  const hasParsedTime = Boolean(item.timeText && /\d{1,2}:\d{2}/.test(item.timeText));
  const looksFabricated09 =
    typeof item.startAt === "string" && /T09:00:00\+08:00$/.test(item.startAt) && !hasParsedTime;
  const timeKnown =
    typeof item.timeKnown === "boolean"
      ? item.timeKnown
      : Boolean(hasParsedTime || (item.startAt && !looksFabricated09));
  const startAt = timeKnown ? item.startAt || null : null;

  return {
    ...item,
    timeKnown,
    startAt,
    isCoffeeChat:
      typeof item.isCoffeeChat === "boolean"
        ? item.isCoffeeChat
        : detectCoffeeChat(item.title, item.summary, item.tags, item.category)
  };
});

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
  .filter((item) => !isConcludedNewsLead(item))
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
const upcomingEventsCount = events.filter((e) => (e.endDate || e.date) >= todayStr).length;
const pastEventsCount = events.filter((e) => (e.endDate || e.date) < todayStr).length;
const datedSocialCount = leads.filter((item) => item.leadKind === "dated_social").length;
const upcomingLeadCount = leads.filter((item) => item.leadKind === "upcoming_lead").length;
const industryNewsCount = leads.filter((item) => item.leadKind === "industry_news").length;
const coffeeChatCount = [...events, ...leads].filter((item) => item.isCoffeeChat).length;

const livePayload = {
  generatedAt: meta.generatedAt || new Date().toISOString(),
  beijingDate: todayStr,
  totals: {
    ...(meta.totals || {}),
    events: events.length,
    upcoming: upcomingEventsCount,
    recentPast: pastEventsCount,
    leads: leads.length,
    datedSocial: datedSocialCount,
    upcomingLeads: upcomingLeadCount,
    industryNews: industryNewsCount,
    filteredConcludedLeads: filteredConcludedLeadCount,
    coffeeChats: coffeeChatCount
  },
  byHub: meta.byHub || {},
  byCategory: meta.byCategory || {},
  byIntent: meta.byIntent || {},
  llmEnabled: Boolean(meta.llmEnabled),
  events,
  leads,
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
  `✅ 已生成 site/data-live.js (${kb} KB) — 正式活动: ${events.length}（近期正式 ${upcomingEventsCount} / 近期回顾 ${pastEventsCount}），社媒线索: ${leads.length}（已定档社媒 ${datedSocialCount} / 未定档预告 ${upcomingLeadCount} / 行业快讯 ${industryNewsCount}，过滤已落幕/回顾 ${filteredConcludedLeadCount}），直链缓存命中: ${resolvedUrlCount}/${urlCacheStats.googleNewsUrls}，Coffee Chat 相关: ${coffeeChatCount}，生态与圈子: ${circles.length}（生态合作方 ${circles.filter((c) => c.roleType === "ecosystem").length} / 同频共创人 ${circles.filter((c) => c.roleType === "peer").length} / 社区主理人 ${circles.filter((c) => c.roleType === "host").length}），LLM: ${livePayload.llmEnabled ? "开启" : "规则模式"}`
);
