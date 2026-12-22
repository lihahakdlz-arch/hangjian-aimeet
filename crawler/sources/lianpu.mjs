import { fetchText, mapPool } from "../lib/http.mjs";
import {
  decodeHtml,
  stripTags,
  normalizeEvent,
  toIsoDate,
  parseDateRangeFromTimeText
} from "../lib/normalize.mjs";

function parseLianpuTopic(html, topicName) {
  const events = [];
  const sections = html.split(/<section\b[^>]*>/i).slice(1);

  for (const sec of sections) {
    const timeMatch = sec.match(/<time[^>]*dateTime="([^"]+)"[^>]*>/i);
    const sectionDate = timeMatch ? toIsoDate(timeMatch[1]) : null;
    const articles = [...sec.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)];

    for (const m of articles) {
      const block = m[1];
      const hrefMatch = block.match(/href="(\/event\/[^"?#]+)"/i);
      if (!hrefMatch) continue;
      const url = `https://lianpu.com${hrefMatch[1]}`;

      const imgMatch = block.match(/<img[^>]+src="([^"]+)"/i);
      const coverUrl = imgMatch ? decodeHtml(imgMatch[1]) : "";

      const titleMatch =
        block.match(/<h3[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h3>/i) ||
        block.match(/alt="([^"]{4,120})"/i);
      const title = titleMatch ? stripTags(titleMatch[1]) : "";
      if (!title) continue;

      const summaryMatch = block.match(/<p[^>]*class="[^"]*line-clamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
      const summary = summaryMatch ? stripTags(summaryMatch[1]) : "";

      const orgMatches = [...block.matchAll(/<a[^>]+href="\/org\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)].map((x) =>
        stripTags(x[1])
      );
      const organizer = orgMatches.filter(Boolean).join(" / ") || "联谱收录主办方";

      // Extract time / venue / fee rows after title
      const metaRows = [...block.matchAll(/<div[^>]*class="[^"]*flex items-start gap-2[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)].map(
        (x) => stripTags(x[1])
      );
      let timeText = "";
      let venue = "";
      let feeText = "待确认";
      for (const row of metaRows) {
        if (!timeText && /\d{1,2}:\d{2}|月\d{1,2}日|全天/.test(row)) {
          timeText = row;
        } else if (/免费|¥|￥|\d+(?:\.\d+)?\s*元|AA制?|收费|付费/.test(row) && row.length < 40) {
          feeText = row;
        } else if (!venue && row.length >= 2) {
          venue = row;
        }
      }

      // Priority: derive start/end dates from card human-readable timeText first;
      // only fall back to section <time dateTime> when card timeText lacks an explicit date.
      const parsedRange = parseDateRangeFromTimeText(timeText, sectionDate);
      const date = parsedRange.date || sectionDate;
      const endDate = parsedRange.endDate || date;

      events.push({
        title,
        summary,
        date,
        endDate,
        timeText,
        venue: venue || "杭州（详见联谱活动页）",
        feeText,
        organizer,
        coverUrl,
        url,
        sourceId: "lianpu",
        sourceName: topicName,
        trustLevel: "official",
        tags: [topicName.includes("OPC") ? "OPC" : "AI", "杭州"]
      });
    }
  }
  return events;
}

async function enrichDetail(ev) {
  const res = await fetchText(ev.url, { timeoutMs: 10000, retries: 0 });
  if (!res.ok) return ev;
  const html = res.text;
  const descMatch = html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i);
  if ((!ev.summary || ev.summary.length < 20) && descMatch) {
    ev.summary = decodeHtml(descMatch[1]);
  }
  // Extract price/fee hints if still unknown
  if (ev.feeText === "待确认") {
    const feeM = html.match(/(?:免费|0元|¥\s*\d+(?:\.\d+)?|\d+\s*元(?:起|\/人)?)/);
    if (feeM) ev.feeText = feeM[0];
  }
  return ev;
}

export async function crawlLianpu(cfg) {
  if (!cfg?.enabled) return { source: "lianpu", events: [], stats: { skipped: true } };
  const rawAll = [];
  const errors = [];

  for (const topic of cfg.topics || []) {
    const res = await fetchText(topic.url, { timeoutMs: 15000 });
    if (!res.ok) {
      errors.push(`${topic.name}: HTTP ${res.status} ${res.error || ""}`);
      continue;
    }
    const parsed = parseLianpuTopic(res.text, topic.name);
    rawAll.push(...parsed);
  }

  // Deduplicate by URL before detail enrichment
  const byUrl = new Map();
  for (const e of rawAll) {
    if (!byUrl.has(e.url)) byUrl.set(e.url, e);
  }
  let list = [...byUrl.values()];

  if (cfg.fetchDetails && list.length > 0) {
    const toEnrich = list.slice(0, cfg.maxDetailFetch || 30);
    const enriched = await mapPool(toEnrich, 6, enrichDetail);
    list = [...enriched, ...list.slice(toEnrich.length)];
  }

  return {
    source: "lianpu",
    events: list.map(normalizeEvent),
    stats: { fetched: list.length, errors }
  };
}
