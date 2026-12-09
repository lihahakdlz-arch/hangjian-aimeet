import { fetchText } from "../lib/http.mjs";
import { normalizeEvent } from "../lib/normalize.mjs";

function extractBalancedJsonObjects(text, marker) {
  const results = [];
  let pos = 0;
  while (true) {
    const idx = text.indexOf(marker, pos);
    if (idx === -1) break;
    // Walk backwards to find opening '{'
    let start = idx;
    while (start > 0 && text[start] !== "{") start--;
    if (text[start] !== "{") {
      pos = idx + marker.length;
      continue;
    }
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let i = start; i < Math.min(text.length, start + 6000); i++) {
      const ch = text[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === "\\") {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    if (end > start) {
      try {
        const obj = JSON.parse(text.slice(start, end));
        if (obj && obj.title && obj.city) results.push(obj);
      } catch {
        // ignore malformed slice
      }
      pos = end;
    } else {
      pos = idx + marker.length;
    }
  }
  return results;
}

export async function crawlWaytoAGI(cfg) {
  if (!cfg?.enabled) return { source: "waytoagi", events: [], stats: { skipped: true } };
  const res = await fetchText(cfg.url || "https://events.waytoagi.com/", { timeoutMs: 15000 });
  if (!res.ok) {
    return { source: "waytoagi", events: [], stats: { fetched: 0, errors: [`HTTP ${res.status} ${res.error || ""}`] } };
  }

  // Next.js RSC payload escapes quotes as \"
  const unescaped = res.text.replace(/\\"/g, '"').replace(/\\u0026/g, "&");
  const rawObjs = extractBalancedJsonObjects(unescaped, '"city":"杭州"');

  const seen = new Set();
  const events = [];
  for (const item of rawObjs) {
    if (seen.has(item.id || item.title)) continue;
    seen.add(item.id || item.title);

    const regUrl =
      item.externalRegUrl && item.externalRegUrl !== "$undefined"
        ? item.externalRegUrl
        : `https://events.waytoagi.com/events/${item.id}`;
    const coverUrl =
      item.cover && typeof item.cover === "object" && item.cover.url ? item.cover.url : "";
    const endDate = item.endDate && item.endDate !== "$undefined" ? item.endDate : item.date;

    events.push(
      normalizeEvent({
        id: `waytoagi-${item.id}`,
        title: item.title,
        summary: item.summary && item.summary !== "$undefined" ? item.summary : `${item.organizerName || "WaytoAGI"} 杭州线下活动`,
        date: item.date,
        endDate,
        timeText: item.time && item.time !== "$undefined" ? item.time : "",
        venue: item.venue || "杭州",
        mode: item.eventMode === "online" ? "线上" : "线下",
        organizer: item.organizerName || "WaytoAGI",
        feeText: item.price && item.price !== "$undefined" ? String(item.price) : "待确认",
        registrationStatus: item.full ? "已报满" : "报名开放",
        coverUrl,
        url: regUrl,
        sourceId: "waytoagi",
        sourceName: "WaytoAGI 活动日历",
        trustLevel: "official",
        tags: Array.isArray(item.tags) ? item.tags : ["WaytoAGI"]
      })
    );
  }

  return {
    source: "waytoagi",
    events,
    stats: { fetched: events.length, errors: [] }
  };
}
