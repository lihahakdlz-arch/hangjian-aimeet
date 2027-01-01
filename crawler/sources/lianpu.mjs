import { fetchText, mapPool } from "../lib/http.mjs";
import { getBeijingTodayStr } from "../lib/leads.mjs";
import {
  decodeHtml,
  stripTags,
  normalizeEvent,
  toIsoDate,
  parseDateRangeFromTimeText
} from "../lib/normalize.mjs";

function shiftIsoDate(isoDate, deltaDays) {
  const base = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

function resolveTopicTags(topicName, topic) {
  if (Array.isArray(topic?.tags) && topic.tags.length > 0) {
    return [...new Set(topic.tags.map((t) => String(t).trim()).filter(Boolean))];
  }
  const tags = [];
  if (topicName.includes("OPC")) tags.push("OPC");
  if (topicName.includes("出海")) tags.push("出海");
  if (topicName.includes("AI")) tags.push("AI");
  if (tags.length === 0) tags.push("杭州活动");
  if (!tags.includes("杭州")) tags.push("杭州");
  return tags;
}

function resolveCoverUrl(rawUrl = "") {
  const decoded = decodeHtml(rawUrl || "").trim();
  if (!decoded) return "";
  if (decoded.startsWith("//")) return `https:${decoded}`;
  if (decoded.startsWith("/")) return `https://lianpu.com${decoded}`;
  return decoded;
}

function parseLianpuTopic(html, topic) {
  const topicName = typeof topic === "string" ? topic : topic?.name || "联谱 · 杭州";
  const defaultTags = resolveTopicTags(topicName, typeof topic === "object" ? topic : null);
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
      const coverUrl = imgMatch ? resolveCoverUrl(imgMatch[1]) : "";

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
        tags: [...defaultTags]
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
    const feeM = html.match(/(?:免费|0元|¥\s*\d+(?:\.\d+)?|\d+\s*元(?:起|\/人)?(?![旦宵节月日年]))/);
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
    const parsed = parseLianpuTopic(res.text, topic);
    rawAll.push(...parsed);
  }

  // Deduplicate by URL before detail enrichment, merging topic tags
  const byUrl = new Map();
  for (const e of rawAll) {
    if (!byUrl.has(e.url)) {
      byUrl.set(e.url, e);
    } else {
      const existing = byUrl.get(e.url);
      existing.tags = [...new Set([...(existing.tags || []), ...(e.tags || [])])];
    }
  }
  let list = [...byUrl.values()];

  let detailCandidates = 0;
  let detailEnriched = 0;
  if (cfg.fetchDetails && list.length > 0) {
    const todayStr = getBeijingTodayStr();
    const cutoffStr = shiftIsoDate(todayStr, -2);
    const maxDetailFetch = cfg.maxDetailFetch || 40;

    // Prioritize active/upcoming events (>= today - 2d) and undated items; never waste detail quota on expired past events
    const prioritized = list
      .filter((e) => {
        const eff = e.endDate || e.date;
        return !eff || eff >= cutoffStr;
      })
      .sort((a, b) => {
        const aHas = Boolean(a.date);
        const bHas = Boolean(b.date);
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (a.date && b.date) return a.date.localeCompare(b.date);
        return 0;
      });

    const toEnrich = prioritized.slice(0, maxDetailFetch);
    detailCandidates = prioritized.length;
    detailEnriched = toEnrich.length;

    if (toEnrich.length > 0) {
      const enriched = await mapPool(toEnrich, 6, enrichDetail);
      const enrichedMap = new Map(enriched.map((ev) => [ev.url, ev]));
      list = list.map((ev) => enrichedMap.get(ev.url) || ev);
    }
  }

  return {
    source: "lianpu",
    events: list.map(normalizeEvent),
    stats: { fetched: list.length, detailCandidates, detailEnriched, errors }
  };
}
