import { fetchText } from "../lib/http.mjs";
import { decodeHtml, normalizeEvent, isHangzhouRelated, isAiRelated, toIsoDate, extractEventDate } from "../lib/normalize.mjs";

const PAST_RECAP_RE = /落幕|圆满|闭幕|回顾|收官|已结束|成功举办|完美收官/;
const EVENT_SIGNAL_RE = /报名|启动|沙龙|峰会|大会|Meetup|黑客松|工作坊|Demo\s*Day|共创|开放日|专场|训练营|活动|论坛|圆桌|嘉年华|见面会|夜话|咖啡/i;

export async function crawlNewsRss(cfg) {
  if (!cfg?.enabled) return { source: "news", events: [], stats: { skipped: true } };
  const events = [];
  const errors = [];
  const seenTitles = new Set();

  for (const q of cfg.queries || []) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
    const res = await fetchText(url, { timeoutMs: 18000 });
    if (!res.ok) {
      errors.push(`RSS "${q}": HTTP ${res.status}`);
      continue;
    }
    const items = [
      ...res.text.matchAll(
        /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/gi
      )
    ];

    for (const m of items) {
      const fullTitle = decodeHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g, ""));
      const parts = fullTitle.split(" - ");
      const media = parts.length > 1 ? parts.pop().trim() : "媒体资讯";
      const title = parts.join(" - ").trim();
      const link = decodeHtml(m[2]);
      const pubDate = toIsoDate(m[3]);

      if (!title || seenTitles.has(title)) continue;
      if (PAST_RECAP_RE.test(title)) continue;
      if (!isHangzhouRelated(title) || !isAiRelated(title) || !EVENT_SIGNAL_RE.test(title)) continue;

      // Only keep articles published within recent 25 days
      if (pubDate) {
        const diffDays = (Date.now() - new Date(pubDate).getTime()) / 86400000;
        if (diffDays > 25 || diffDays < -2) continue;
      }

      seenTitles.add(title);
      const eventDate = extractEventDate(title, pubDate);
      events.push(
        normalizeEvent({
          title,
          summary: `来自「${media}」的最新活动情报（发布于 ${pubDate || "近期"}），点击原文核对具体时间与报名方式。`,
          date: eventDate,
          dateConfirmed: Boolean(eventDate),
          publishedAt: pubDate,
          venue: "杭州（详见资讯原文）",
          organizer: media,
          feeText: "待确认",
          registrationStatus: eventDate ? "资讯活动线索" : "情报线索",
          url: link,
          sourceId: "news",
          sourceName: `全网情报 · ${media}`,
          channel: "news",
          contentType: eventDate ? "event" : "lead",
          trustLevel: "lead",
          tags: ["情报线索", "AI"]
        })
      );
    }
  }

  return {
    source: "news",
    events: events.slice(0, 15),
    stats: { fetched: Math.min(events.length, 15), errors }
  };
}
