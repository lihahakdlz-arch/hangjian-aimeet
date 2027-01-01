import { fetchJson } from "../lib/http.mjs";
import { decodeHtml, extractEventDate, normalizeEvent, stripTags, toIsoDate } from "../lib/normalize.mjs";
import { isBroadTargetEvent, PAST_RECAP_RE, isMarketingBait } from "./_filters.mjs";

function normalizeTimestampMs(rawTs) {
  if (rawTs === null || rawTs === undefined || rawTs === "") return null;
  if (typeof rawTs === "string" && !/^\d+(?:\.\d+)?$/.test(rawTs.trim())) {
    const parsed = Date.parse(rawTs);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const n = Number(rawTs);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

function timestampToIsoDate(rawTs) {
  const ms = normalizeTimestampMs(rawTs);
  return ms ? toIsoDate(new Date(ms)) : null;
}

function timestampToTimeText(rawTs) {
  const ms = normalizeTimestampMs(rawTs);
  if (!ms) return "";
  const bj = new Date(ms + 8 * 3600 * 1000);
  if (Number.isNaN(bj.getTime())) return "";
  const hhmm = bj.toISOString().slice(11, 16);
  return hhmm === "00:00" ? "" : hhmm;
}

/**
 * ModelScope (魔搭社区) Official Activities JSON API
 * Endpoint: https://modelscope.cn/api/v1/activities?PageNumber=1&PageSize=30
 */
export async function crawlModelScope(cfg) {
  if (!cfg?.enabled) return { source: "modelscope", events: [], stats: { fetched: 0, disabled: true, errors: [] } };
  const apiUrl = cfg.apiUrl || "https://modelscope.cn/api/v1/activities?PageNumber=1&PageSize=30";
  const errors = [];
  const events = [];

  const res = await fetchJson(apiUrl, { timeoutMs: 12000, retries: 1 });
  if (!res.ok) {
    return { source: "modelscope", events: [], stats: { fetched: 0, errors: [`ModelScope API: HTTP ${res.status}`] } };
  }

  const list = res.data?.Data?.Activities || [];
  let scanned = 0;
  for (const it of list) {
    scanned++;
    const title = decodeHtml(it.Title || "").trim();
    const desc = stripTags(it.Desc || "").trim();
    const content = stripTags(it.Content || "").slice(0, 600);
    if (!title) continue;

    const hay = `${title} ${desc} ${content}`;
    // Only keep Hangzhou offline activities
    if (!/杭州|云谷|云栖|梦想小镇|未来科技城|良渚|滨江/.test(hay)) continue;
    if (PAST_RECAP_RE.test(title) || isMarketingBait(title, desc)) continue;
    if (!isBroadTargetEvent(title, desc) && !/开发者大会|沙龙|黑客松|工作坊|线下|meetup/i.test(hay)) continue;
    if (/线上(?:直播|大赛|课程|训练营)|纯线上/.test(title) && !/杭州站|在杭州|线下/.test(hay)) continue;

    const pubDate = timestampToIsoDate(it.GmtPublished ?? it.GmtCreated);
    const startRaw = it.StartTime ?? it.GmtStart ?? it.startTime;
    const endRaw = it.EndTime ?? it.GmtEnd ?? it.endTime;
    const startDate = timestampToIsoDate(startRaw);
    const endDate = timestampToIsoDate(endRaw) || startDate;
    const eventDate = startDate || extractEventDate(`${title} ${desc} ${content}`, pubDate);
    const timeText = startRaw ? timestampToTimeText(startRaw) : "";

    const url = it.Url
      ? it.Url.startsWith("http")
        ? it.Url
        : `https://modelscope.cn${it.Url}`
      : it.ContentUrl || `https://modelscope.cn/events`;

    events.push(
      normalizeEvent({
        id: `modelscope-api-${it.Id || eventDate || title.slice(0, 12)}`,
        title,
        summary: desc || content.slice(0, 180) || "魔搭社区官方活动通知",
        date: eventDate,
        endDate: endDate || eventDate,
        timeText,
        publishedAt: pubDate,
        venue: /杭州[^\n，。；]{2,30}/.exec(hay)?.[0] || "杭州（详见魔搭社区活动页）",
        organizer: "魔搭社区 ModelScope",
        feeText: /免费/.test(hay) ? "免费" : "待确认",
        coverUrl: it.ImageUrl || "",
        url,
        sourceId: "modelscope",
        sourceName: "魔搭社区 · 官方",
        channel: "official",
        trustLevel: "official",
        tags: ["魔搭社区", "ModelScope", "开源", "AI"]
      })
    );
  }

  return {
    source: "modelscope",
    events,
    stats: { scanned, fetched: events.length, errors }
  };
}
