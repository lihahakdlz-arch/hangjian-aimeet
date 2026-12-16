import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText, fetchGoogleNewsRss, mapPool } from "../lib/http.mjs";
import {
  decodeHtml,
  stripTags,
  normalizeEvent,
  isHangzhouRelated,
  toIsoDate,
  extractEventDate,
  extractRealArticleUrl
} from "../lib/normalize.mjs";
import { isBroadTargetEvent } from "./_filters.mjs";

/**
 * 小红书 (Xiaohongshu) 信息源采集器（三层架构）
 * 1) 笔记直链解析（seedNoteUrls）：支持 xiaohongshu.com/explore/...、discovery/item/...、xhslink.com/...，
 *    自动提取 OG 标题/简介/封面、识别活动日期与杭州城区。
 * 2) RSSHub / 自定义小红书订阅源（rssFeeds）：配置自建或可用 RSSHub 路由即可自动追踪杭州 AI 主理人笔记。
 * 3) 免登录公开线索发现：通过 Google News RSS 追踪小红书主理人/小红书发起的杭州 AI 线下活动报道与情报。
 */

const EVENT_SIGNAL_RE =
  /报名|活动|沙龙|聚会|线下|黑客松|hackathon|meetup|demo\s*day|共创|开放日|工作坊|路演|峰会|大会|专场|小聚|夜话|咖啡|主理人|市集|训练营|闭门会|圆桌|对接会|交流会|论坛|分享会/i;

const NOISE_RE = /校招|内推|招聘|相亲|文旅|旅游攻略|探店|美食|穿搭|护肤|美妆|股价|财报|落幕|圆满|收官|已结束/;

export async function parseXhsNoteUrl(noteUrl) {
  const res = await fetchText(noteUrl, {
    timeoutMs: 12000,
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "zh-CN,zh;q=0.9"
    }
  });
  if (!res.ok || !res.text) return null;
  const html = res.text;
  const pickMeta = (prop) => {
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i")) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
    return m ? decodeHtml(m[1]) : "";
  };

  let title = pickMeta("og:title") || (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  title = decodeHtml(title).replace(/\s*-\s*小红书\s*$/, "").trim();
  const desc = pickMeta("og:description") || pickMeta("description");
  const coverUrl = pickMeta("og:image");
  if (!title || title.length < 4 || /安全限制|验证码|登录/.test(title)) return null;

  const combined = `${title} ${desc}`;
  const eventDate = extractEventDate(combined);

  return normalizeEvent({
    title: title.slice(0, 80),
    summary: (desc || title).slice(0, 240),
    date: eventDate,
    dateConfirmed: Boolean(eventDate),
    publishedAt: toIsoDate(new Date().toISOString()),
    venue: "杭州（详见小红书原帖）",
    organizer: "小红书 · 杭州 AI 主理人",
    feeText: /免费/.test(combined) ? "免费" : /AA|饮品/.test(combined) ? "AA/饮品" : "待确认",
    registrationStatus: eventDate ? "小红书报名线索" : "小红书动态",
    coverUrl,
    url: res.url || noteUrl,
    sourceId: "xiaohongshu",
    sourceName: "小红书 · 笔记直采",
    channel: "xiaohongshu",
    contentType: eventDate ? "event" : "lead",
    trustLevel: "lead",
    tags: ["小红书", "主理人", "AI"]
  });
}

async function parseRssFeed(feed) {
  const feedUrl = typeof feed === "string" ? feed : feed.url;
  const feedName = typeof feed === "string" ? "小红书订阅" : feed.name || "小红书订阅";
  const res = await fetchText(feedUrl, { timeoutMs: 12000 });
  if (!res.ok) return { events: [], error: `XHS RSS "${feedName}": HTTP ${res.status}` };

  const items = [
    ...res.text.matchAll(
      /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?(?:<description>([\s\S]*?)<\/description>)?[\s\S]*?(?:<pubDate>([\s\S]*?)<\/pubDate>)?[\s\S]*?<\/item>/gi
    )
  ];

  const events = [];
  for (const m of items) {
    const title = decodeHtml((m[1] || "").replace(/<!\[CDATA\[|\]\]>/g, ""));
    const link = decodeHtml(m[2] || "");
    const desc = stripTags((m[3] || "").replace(/<!\[CDATA\[|\]\]>/g, ""));
    const pubDate = toIsoDate(m[4] || "");
    const hay = `${title} ${desc}`;
    if (!title || NOISE_RE.test(hay)) continue;
    if (!isHangzhouRelated(hay) || !isBroadTargetEvent(hay) || !EVENT_SIGNAL_RE.test(hay)) continue;

    const eventDate = extractEventDate(hay, pubDate);
    events.push(
      normalizeEvent({
        title: title.slice(0, 80),
        summary: desc.slice(0, 240) || title,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: pubDate,
        venue: "杭州（详见小红书原帖）",
        organizer: feedName,
        feeText: /免费/.test(hay) ? "免费" : "待确认",
        registrationStatus: "小红书线索",
        url: link,
        sourceId: "xiaohongshu",
        sourceName: `小红书 · ${feedName}`,
        channel: "xiaohongshu",
        contentType: eventDate ? "event" : "lead",
        trustLevel: "lead",
        tags: ["小红书", "主理人", "AI"]
      })
    );
  }
  return { events, error: null };
}

async function discoverXhsViaRss(queries = []) {
  const events = [];
  const errors = [];
  const seen = new Set();
  for (const q of queries) {
    const res = await fetchGoogleNewsRss(q, 18000);
    if (!res.ok) {
      errors.push(`XHS Discover "${q}": HTTP ${res.status}`);
      continue;
    }
    const items = [
      ...res.text.matchAll(
        /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?(?:<description>([\s\S]*?)<\/description>)?[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/gi
      )
    ];
    for (const m of items) {
      const fullTitle = decodeHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g, ""));
      const parts = fullTitle.split(" - ");
      const media = parts.length > 1 ? parts.pop().trim() : "小红书线索";
      const title = parts.join(" - ").trim();
      const link = extractRealArticleUrl(m[2], m[3] || "", m[0]);
      const desc = stripTags((m[3] || "").replace(/<!\[CDATA\[|\]\]>/g, "")).slice(0, 240);
      const pubDate = toIsoDate(m[4]);
      const hay = `${title} ${desc}`;
      if (!title || seen.has(title) || NOISE_RE.test(title)) continue;
      if (!isHangzhouRelated(hay) || !isBroadTargetEvent(hay) || !EVENT_SIGNAL_RE.test(hay)) continue;
      if (pubDate) {
        const diffDays = (Date.now() - new Date(pubDate).getTime()) / 86400000;
        if (diffDays > 35 || diffDays < -2) continue;
      }
      seen.add(title);
      const eventDate = extractEventDate(hay, pubDate);
      events.push(
        normalizeEvent({
          title,
          summary: `小红书/主理人相关杭州 AI 活动线索（来源：${media}，发布于 ${pubDate || "近期"}），点击核对报名方式。`,
          date: eventDate,
          dateConfirmed: Boolean(eventDate),
          publishedAt: pubDate,
          venue: "杭州（详见原文）",
          organizer: media,
          feeText: "待确认",
          registrationStatus: "小红书/主理人线索",
          url: link,
          sourceId: "xiaohongshu",
          sourceName: `小红书/主理人 · ${media}`,
          channel: "xiaohongshu",
          contentType: eventDate ? "event" : "lead",
          trustLevel: "lead",
          tags: ["小红书", "主理人", "AI"]
        })
      );
    }
  }
  return { events, errors };
}

export async function crawlXiaohongshu(cfg) {
  if (!cfg?.enabled) {
    return { source: "xiaohongshu", events: [], stats: { skipped: true } };
  }

  const events = [];
  const errors = [];
  const modes = [];

  // Layer 0: Browser-synced real Xiaohongshu events (data/xhs-events.json), max 14 days old
  const XHS_LOCAL_MAX_AGE_MS = 14 * 86400000;
  let localStaleFiltered = 0;
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const xhsLocalPath = path.resolve(__dirname, "../../data/xhs-events.json");
  if (fs.existsSync(xhsLocalPath)) {
    try {
      const localArr = JSON.parse(fs.readFileSync(xhsLocalPath, "utf8"));
      if (Array.isArray(localArr) && localArr.length > 0) {
        const nowMs = Date.now();
        let keptLocal = 0;
        for (const item of localArr) {
          const refDate = toIsoDate(item.date) || toIsoDate(item.publishedAt);
          if (refDate) {
            const refMs = new Date(`${refDate}T00:00:00+08:00`).getTime();
            if (!Number.isNaN(refMs) && nowMs - refMs > XHS_LOCAL_MAX_AGE_MS) {
              localStaleFiltered++;
              continue;
            }
          }
          keptLocal++;
          events.push(
            normalizeEvent({
              ...item,
              dateConfirmed: Boolean(item.date),
              sourceId: "xiaohongshu",
              sourceName: item.sourceName || `小红书 · ${item.organizer || "主理人"}`,
              channel: "xiaohongshu",
              contentType: item.date ? "event" : "lead",
              trustLevel: item.date ? "official" : "lead"
            })
          );
        }
        modes.push(`登录态实采(${keptLocal}/${localArr.length})`);
      }
    } catch (err) {
      errors.push(`xhs-events.json: ${err.message}`);
    }
  }

  // Layer 1: Direct seed note URLs
  if (Array.isArray(cfg.seedNoteUrls) && cfg.seedNoteUrls.length > 0) {
    modes.push(`笔记直采(${cfg.seedNoteUrls.length})`);
    const parsed = await mapPool(cfg.seedNoteUrls, 3, parseXhsNoteUrl);
    for (const ev of parsed) {
      if (ev) events.push(ev);
    }
  }

  // Layer 2: Configured RSSHub / custom XHS feeds
  if (Array.isArray(cfg.rssFeeds) && cfg.rssFeeds.length > 0) {
    modes.push(`RSS订阅(${cfg.rssFeeds.length})`);
    const feedResults = await mapPool(cfg.rssFeeds, 3, parseRssFeed);
    for (const r of feedResults) {
      events.push(...r.events);
      if (r.error) errors.push(r.error);
    }
  }

  // Layer 3: Zero-login public discovery
  const rssQueries = cfg.rssQueries || [
    "小红书 杭州 AI 沙龙 OR 活动 OR 聚会 OR 黑客松 OR Demo when:30d",
    "site:xiaohongshu.com 杭州 AI 活动 OR 沙龙 OR Meetup when:30d"
  ];
  const disc = await discoverXhsViaRss(rssQueries);
  events.push(...disc.events);
  errors.push(...disc.errors);
  modes.push("公开线索发现(0 Token)");

  return {
    source: "xiaohongshu",
    events: events.slice(0, 40),
    stats: {
      mode: modes.join(" + "),
      fetched: Math.min(events.length, 40),
      localStaleFiltered,
      errors
    }
  };
}
