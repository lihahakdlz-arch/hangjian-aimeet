import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectCoffeeChat } from "./lib/normalize.mjs";
import { enrichLeadItem, isConcludedNewsLead } from "./lib/leads.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsPath = path.resolve(__dirname, "../data/events-live.json");
const circlesPath = path.resolve(__dirname, "../data/circles.json");
const live = JSON.parse(fs.readFileSync(eventsPath, "utf8"));
const circles = fs.existsSync(circlesPath) ? JSON.parse(fs.readFileSync(circlesPath, "utf8")) : [];

const meta = live.meta || {};
const rawItems = Array.isArray(live.events) ? live.events : [];

// Ensure every item carries up-to-date isCoffeeChat and honest timeKnown/startAt fields
const allItems = rawItems.map((item) => {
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

const events = allItems.filter((item) => (item.recordType || (item.date ? "event" : "lead")) === "event");
const rawLeads = allItems.filter((item) => (item.recordType || (item.date ? "event" : "lead")) === "lead");
const leads = rawLeads.filter((item) => !isConcludedNewsLead(item)).map((item) => enrichLeadItem(item));
const filteredConcludedLeadCount = rawLeads.length - leads.length;
const upcomingLeadCount = leads.filter((item) => item.leadKind === "upcoming_lead").length;
const industryNewsCount = leads.filter((item) => item.leadKind === "industry_news").length;
const coffeeChatCount = [...events, ...leads].filter((item) => item.isCoffeeChat).length;

const livePayload = {
  generatedAt: meta.generatedAt || new Date().toISOString(),
  beijingDate: meta.beijingDate || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10),
  totals: {
    ...(meta.totals || {}),
    events: events.length,
    leads: leads.length,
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
console.log(
  `✅ 已生成 site/data-live.js (${kb} KB) — 正式活动: ${events.length}，社媒线索: ${leads.length}（预告/约局 ${upcomingLeadCount} / 行业快讯 ${industryNewsCount}，过滤已落幕/回顾 ${filteredConcludedLeadCount}），Coffee Chat 相关: ${coffeeChatCount}，生态与圈子: ${circles.length}（生态合作方 ${circles.filter((c) => c.roleType === "ecosystem").length} / 同频共创人 ${circles.filter((c) => c.roleType === "peer").length} / 社区主理人 ${circles.filter((c) => c.roleType === "host").length}），LLM: ${livePayload.llmEnabled ? "开启" : "规则模式"}`
);
