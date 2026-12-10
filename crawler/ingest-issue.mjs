import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText } from "./lib/http.mjs";
import { fetchLumaBySlug } from "./sources/luma.mjs";
import { fetchTweetViaFxTwitter } from "./sources/x-twitter.mjs";
import { parseXhsNoteUrl } from "./sources/xiaohongshu.mjs";
import { parseWechatArticleUrl } from "./sources/wechat-mp.mjs";
import { decodeHtml, normalizeEvent, toIsoDate, extractEventDate, detectChannel } from "./lib/normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manualPath = path.resolve(__dirname, "../data/manual-events.json");

const issueTitle = process.env.ISSUE_TITLE || "";
const issueBody = process.env.ISSUE_BODY || process.argv[2] || "";

function extractField(body, keys) {
  for (const k of keys) {
    const m = body.match(new RegExp(`^\\s*${k}\\s*[:：]\\s*(.+)$`, "im"));
    if (m && m[1].trim()) return m[1].trim();
  }
  return "";
}

const urlMatch = `${issueBody}\n${issueTitle}`.match(/https?:\/\/[^\s)>"'\]`]+/i);
const inputUrl = urlMatch ? urlMatch[0].replace(/[.,;!?]+$/, "") : "";

const overrideTitle = extractField(issueBody, ["标题", "活动标题", "title"]) || issueTitle.replace(/^\[投喂\]\s*/i, "").trim();
const overrideDate = toIsoDate(extractField(issueBody, ["日期", "活动日期", "date"]));
const overrideVenue = extractField(issueBody, ["地点", "场地", "venue"]);
const overrideFee = extractField(issueBody, ["费用", "fee"]);
const overrideSummary = extractField(issueBody, ["简介", "备注", "summary"]);

if (!inputUrl && !overrideTitle) {
  console.error("❌ 未在提交内容中找到有效活动链接或标题。");
  process.exit(1);
}

async function parseGenericUrl(url) {
  const res = await fetchText(url, { timeoutMs: 12000 });
  if (!res.ok || !res.text) return null;
  const html = res.text;
  const pickMeta = (prop) => {
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i")) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
    return m ? decodeHtml(m[1]) : "";
  };
  const title = pickMeta("og:title") || decodeHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  if (!title || title.length < 4) return null;
  const desc = pickMeta("og:description") || pickMeta("description");
  const coverUrl = pickMeta("og:image");
  const eventDate = extractEventDate(`${title} ${desc}`);
  const ch = detectChannel("", url);
  return normalizeEvent({
    title: title.slice(0, 80),
    summary: (desc || title).slice(0, 240),
    date: eventDate,
    dateConfirmed: Boolean(eventDate),
    publishedAt: toIsoDate(new Date().toISOString()),
    venue: "杭州（详见原链接）",
    coverUrl,
    url,
    sourceId: ch === "official" ? "manual" : ch,
    sourceName: "自助投喂收录",
    channel: ch,
    contentType: eventDate ? "event" : "lead",
    trustLevel: "official",
    tags: ["自助投喂", "AI"]
  });
}

let item = null;
if (inputUrl) {
  if (/lu\.ma\/|luma\.com\//i.test(inputUrl)) {
    item = await fetchLumaBySlug(inputUrl, "自助投喂 · Luma");
  } else if (/mp\.weixin\.qq\.com/i.test(inputUrl)) {
    item = await parseWechatArticleUrl(inputUrl);
  } else if (/xiaohongshu\.com|xhslink\.com/i.test(inputUrl)) {
    item = await parseXhsNoteUrl(inputUrl);
  } else if (/(?:x\.com|twitter\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i.test(inputUrl)) {
    const t = await fetchTweetViaFxTwitter(inputUrl);
    if (t) {
      if (t.lumaSlugs?.length > 0) {
        item = await fetchLumaBySlug(`https://lu.ma/${t.lumaSlugs[0]}`, `X (@${t.handle}) → Luma`);
      }
      if (!item) {
        const publishedAt = toIsoDate(t.createdAt);
        const eventDate = extractEventDate(t.text, publishedAt);
        item = normalizeEvent({
          id: `manual-${t.id}`,
          title: t.text.split("\n")[0].replace(/https?:\/\/\S+/g, "").trim().slice(0, 76) || `X 活动 · @${t.handle}`,
          summary: t.text.slice(0, 240),
          date: eventDate,
          dateConfirmed: Boolean(eventDate),
          publishedAt,
          venue: "杭州（详见 X 原帖）",
          organizer: `${t.author} (@${t.handle})`,
          coverUrl: t.coverUrl,
          url: inputUrl,
          sourceId: "x",
          sourceName: `X · @${t.handle}`,
          channel: "x",
          contentType: eventDate ? "event" : "lead",
          trustLevel: "official",
          tags: ["X", "自助投喂", "AI"]
        });
      }
    }
  }
  if (!item) {
    item = await parseGenericUrl(inputUrl);
  }
}

// Fallback: build item from manual fields even if target link blocked anti-bot OG fetch (e.g. some xhslink URLs)
if (!item) {
  const ch = detectChannel("", inputUrl);
  item = normalizeEvent({
    title: overrideTitle || `杭州 AI 活动线索 (${ch})`,
    summary: overrideSummary || (inputUrl ? `由自助投喂入口提交：${inputUrl}` : ""),
    date: overrideDate,
    dateConfirmed: Boolean(overrideDate),
    publishedAt: toIsoDate(new Date().toISOString()),
    venue: overrideVenue || "杭州（详见原链接）",
    feeText: overrideFee || "待确认",
    url: inputUrl || "https://lihahakdlz-arch.github.io/hangjian-aimeet/",
    sourceId: ch === "official" ? "manual" : ch,
    sourceName: ch === "xiaohongshu" ? "小红书 · 自助投喂" : "自助投喂收录",
    channel: ch,
    contentType: overrideDate ? "event" : "lead",
    trustLevel: "official",
    tags: ["自助投喂", "AI"]
  });
} else {
  // Apply optional user overrides cleanly
  const patched = {
    ...item,
    ...(overrideTitle && overrideTitle !== "自助投喂活动" ? { title: overrideTitle } : {}),
    ...(overrideDate ? { date: overrideDate, endDate: overrideDate, dateConfirmed: true, contentType: "event" } : {}),
    ...(overrideVenue ? { venue: overrideVenue } : {}),
    ...(overrideFee ? { feeText: overrideFee } : {}),
    ...(overrideSummary ? { summary: overrideSummary } : {})
  };
  item = normalizeEvent(patched);
}

let existing = [];
if (fs.existsSync(manualPath)) {
  try {
    existing = JSON.parse(fs.readFileSync(manualPath, "utf8"));
  } catch {
    existing = [];
  }
}

const filtered = existing.filter((e) => e.id !== item.id && (!item.url || e.url !== item.url));
filtered.unshift(item);
fs.mkdirSync(path.dirname(manualPath), { recursive: true });
fs.writeFileSync(manualPath, JSON.stringify(filtered, null, 2), "utf8");

console.log("✅ 自助投喂入库成功:", item.title, "|", item.channel, "|", item.date || `线索:${item.publishedAt}`, "|", item.url);
