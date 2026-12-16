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
 * 微信公众号 (WeChat MP) 信息源采集器（三层架构）
 * 1) 公众号文章直链解析（seedArticleUrls）：直接抓取 mp.weixin.qq.com/s/... 公开 HTML，
 *    解析标题、公众号名称(nickname)、封面图、正文中的真实活动日期/杭州城区/费用。
 * 2) WeWe-RSS / WeChat2RSS / RSSHub 订阅源（rssFeeds）：支持订阅任意本地或云端公众号 RSS 源。
 * 3) 免登录公开线索发现：通过 Google News RSS 追踪公众号发布的杭州 AI 活动报名通知。
 */

const EVENT_SIGNAL_RE =
  /报名|活动|沙龙|聚会|线下|黑客松|hackathon|meetup|demo\s*day|共创|开放日|工作坊|路演|峰会|大会|专场|招募|训练营|论坛|圆桌|见面会|夜话|咖啡|对接会|闭门会|创投会|校友会|交流会/i;

const NOISE_RE = /落幕|圆满|闭幕|回顾|收官|已结束|成功举办|完美收官|文旅|宋城|相亲|校招|招聘|财报|股价/;

export async function parseWechatArticleUrl(articleUrl) {
  const res = await fetchText(articleUrl, {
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
      html.match(new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i")) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${prop}["']`, "i"));
    return m ? decodeHtml(m[1]) : "";
  };

  const title =
    pickMeta("og:title") ||
    decodeHtml(html.match(/var\s+msg_title\s*=\s*['"]([^'"]+)['"]/i)?.[1] || "") ||
    decodeHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");

  if (!title || title.length < 4 || /环境异常|验证/.test(title)) return null;

  const nickname =
    decodeHtml(html.match(/var\s+nickname\s*=\s*htmlDecode\(["']([^"']+)["']\)/i)?.[1] || "") ||
    decodeHtml(html.match(/<a[^>]+id="js_name"[^>]*>([\s\S]*?)<\/a>/i)?.[1] || "") ||
    "微信公众号";

  const coverUrl =
    pickMeta("og:image") ||
    (html.match(/var\s+msg_cdn_url\s*=\s*["']([^"']+)["']/i)?.[1] || "");

  const desc = pickMeta("og:description") || pickMeta("twitter:description") || "";
  const ctMatch = html.match(/var\s+ct\s*=\s*["']?(\d{10})["']?/);
  const publishedAt = ctMatch ? toIsoDate(new Date(Number(ctMatch[1]) * 1000).toISOString()) : null;

  const contentHtml = html.match(/id="js_content"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || "";
  const bodyText = stripTags(contentHtml).slice(0, 1500);
  const fullHay = `${title} ${desc} ${bodyText}`;

  const eventDate = extractEventDate(fullHay, publishedAt);
  const venueMatch = bodyText.match(/(?:地点|地址|场地)[：:]\s*([^\n。；;]{4,45})/);
  const venue = venueMatch ? `杭州 · ${venueMatch[1].trim()}` : "杭州（详见公众号原文）";

  return normalizeEvent({
    title: title.slice(0, 90),
    summary: (desc || bodyText || title).slice(0, 240),
    date: eventDate,
    dateConfirmed: Boolean(eventDate),
    publishedAt,
    venue,
    organizer: nickname,
    feeText: /免费|0元/.test(fullHay) ? "免费" : /早鸟|票价|\d+元|收费/.test(fullHay) ? "收费" : "待确认",
    registrationStatus: eventDate ? "公众号报名" : "公众号情报",
    coverUrl,
    url: articleUrl,
    sourceId: "wechat",
    sourceName: `公众号 · ${nickname}`,
    channel: "wechat",
    contentType: eventDate ? "event" : "lead",
    trustLevel: "official",
    tags: ["公众号", "AI"]
  });
}

async function parseWechatRssFeed(feed) {
  const feedUrl = typeof feed === "string" ? feed : feed.url;
  const feedName = typeof feed === "string" ? "公众号订阅" : feed.name || "公众号订阅";
  const res = await fetchText(feedUrl, { timeoutMs: 12000 });
  if (!res.ok) return { events: [], error: `WeChat RSS "${feedName}": HTTP ${res.status}` };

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
        title: title.slice(0, 90),
        summary: desc.slice(0, 240) || title,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: pubDate,
        venue: "杭州（详见公众号原文）",
        organizer: feedName,
        feeText: /免费/.test(hay) ? "免费" : "待确认",
        registrationStatus: eventDate ? "公众号报名" : "公众号情报",
        url: link,
        sourceId: "wechat",
        sourceName: `公众号 · ${feedName}`,
        channel: "wechat",
        contentType: eventDate ? "event" : "lead",
        trustLevel: "official",
        tags: ["公众号", "AI"]
      })
    );
  }
  return { events, error: null };
}

async function discoverWechatViaRss(queries = []) {
  const events = [];
  const errors = [];
  const seen = new Set();
  for (const q of queries) {
    const res = await fetchGoogleNewsRss(q, 18000);
    if (!res.ok) {
      errors.push(`WeChat Discover "${q}": HTTP ${res.status}`);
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
      const media = parts.length > 1 ? parts.pop().trim() : "微信公众号";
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
          summary: `公众号/社群发布的杭州 AI 活动通知（来源：${media}，发布于 ${pubDate || "近期"}），点击原文查看报名入口。`,
          date: eventDate,
          dateConfirmed: Boolean(eventDate),
          publishedAt: pubDate,
          venue: "杭州（详见公众号原文）",
          organizer: media,
          feeText: "待确认",
          registrationStatus: eventDate ? "公众号活动线索" : "公众号动态",
          url: link,
          sourceId: "wechat",
          sourceName: `公众号线索 · ${media}`,
          channel: "wechat",
          contentType: eventDate ? "event" : "lead",
          trustLevel: "lead",
          tags: ["公众号", "社媒情报", "AI"]
        })
      );
    }
  }
  return { events, errors };
}

export async function crawlWechatMp(cfg) {
  if (!cfg?.enabled) {
    return { source: "wechat", events: [], stats: { skipped: true } };
  }

  const events = [];
  const errors = [];
  const modes = [];

  // Layer 1: Direct mp.weixin.qq.com article URLs
  if (Array.isArray(cfg.seedArticleUrls) && cfg.seedArticleUrls.length > 0) {
    modes.push(`文章直采(${cfg.seedArticleUrls.length})`);
    const parsed = await mapPool(cfg.seedArticleUrls, 3, parseWechatArticleUrl);
    for (const ev of parsed) {
      if (ev) events.push(ev);
    }
  }

  // Layer 2: WeWe-RSS / WeChat2RSS / RSSHub feeds
  if (Array.isArray(cfg.rssFeeds) && cfg.rssFeeds.length > 0) {
    modes.push(`RSS订阅(${cfg.rssFeeds.length})`);
    const feedResults = await mapPool(cfg.rssFeeds, 3, parseWechatRssFeed);
    for (const r of feedResults) {
      events.push(...r.events);
      if (r.error) errors.push(r.error);
    }
  }

  // Layer 3: Zero-login public discovery
  const rssQueries = cfg.rssQueries || [
    "公众号 杭州 AI 沙龙 OR 峰会 OR 黑客松 OR 工作坊 OR 报名 when:30d",
    "site:mp.weixin.qq.com 杭州 AI 活动 OR 沙龙 when:30d"
  ];
  const disc = await discoverWechatViaRss(rssQueries);
  events.push(...disc.events);
  errors.push(...disc.errors);
  modes.push("公开线索发现(0 Token)");

  return {
    source: "wechat",
    events: events.slice(0, 25),
    stats: {
      mode: modes.join(" + "),
      fetched: Math.min(events.length, 25),
      errors
    }
  };
}
