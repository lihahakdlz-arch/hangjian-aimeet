import { fetchText, mapPool } from "../lib/http.mjs";
import { decodeHtml, stripTags, normalizeEvent, toIsoDate } from "../lib/normalize.mjs";
import { getBeijingTodayStr } from "../lib/leads.mjs";

const DEFAULT_LIST_URL = "https://www.cifnews.com/active";
const DEFAULT_TAGS = ["跨境出海", "电商增长", "商务拓展", "杭州"];
const GENERIC_SEO_DESC_RE = /汇集最新最全亚马逊|找跨境活动就上跨境活动吧/;
const ONLINE_ONLY_RE = /^(?:线上|纯线上|线上活动|在线直播|线上直播|腾讯会议|飞书会议)/i;

function parseCifnewsList(html = "") {
  const candidates = new Map();
  const anchorRe = /<a\b[^>]*href=["'](https?:\/\/www\.cifnews\.com\/activity\/(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;

  for (const m of html.matchAll(anchorRe)) {
    const rawUrl = decodeHtml(m[1]).split("?")[0];
    const id = m[2];
    const inner = m[3];
    const cityMatch = inner.match(/class=["'][^"']*series-item-city[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const timeMatch = inner.match(/class=["'][^"']*series-item-time[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const innerText = stripTags(inner);
    const cityText = cityMatch ? stripTags(cityMatch[1]) : "";
    const hasHangzhou = /杭州/.test(cityText) || /杭州/.test(innerText);
    if (!hasHangzhou) continue;

    const isOpen = /立即报名/.test(innerText) || /is-active/.test(m[0]);
    const listTimeText = timeMatch ? stripTags(timeMatch[1]) : "";

    if (!candidates.has(id)) {
      candidates.set(id, {
        id,
        url: rawUrl,
        listCity: cityText || "杭州市",
        listTimeText,
        isOpen
      });
    }
  }

  return [...candidates.values()];
}

function parseInfoFields(html = "") {
  const fields = {};
  const blocks = html.split(/class=["'][^"']*cif-acinfo["'][^>]*>/i).slice(1);
  for (const block of blocks) {
    const head = block.slice(0, 1200).replace(/<!--[\s\S]*?-->/g, "");
    const titleM = head.match(/class=["'][^"']*cif-acinfo__title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    if (!titleM) continue;
    const key = stripTags(titleM[1]).replace(/[:：]/g, "").trim();
    const descM =
      head.match(/class=["'][^"']*cif-acinfo__desc[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
      head.match(/class=["'][^"']*price[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    if (key && descM) {
      fields[key] = stripTags(descM[1]).trim();
    }
  }
  return fields;
}

function parseDateTimeRange(raw = "", refDateStr = null) {
  const s = decodeHtml(raw || "").trim();
  if (!s || /待定/.test(s)) {
    return { date: null, endDate: null, timeText: "", timeKnown: false, startAt: null };
  }

  const fullRange = s.match(
    /(202\d[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?\s*[~～\-–至]\s*(202\d[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/
  );
  if (fullRange) {
    const date = toIsoDate(fullRange[1], refDateStr);
    const endDate = toIsoDate(fullRange[3], refDateStr) || date;
    const st = fullRange[2] || "";
    const et = fullRange[4] || "";
    let timeText = "";
    let timeKnown = false;
    let startAt = null;
    if (date === endDate && st && et) {
      timeText = `${st}-${et}`;
      timeKnown = true;
      startAt = `${date}T${st.padStart(5, "0")}:00+08:00`;
    } else if (date === endDate && st) {
      timeText = st;
      timeKnown = true;
      startAt = `${date}T${st.padStart(5, "0")}:00+08:00`;
    } else if (st && et) {
      timeText = `${date.slice(5)} ${st} - ${endDate.slice(5)} ${et}`;
      timeKnown = true;
      startAt = `${date}T${st.padStart(5, "0")}:00+08:00`;
    }
    return { date, endDate, timeText, timeKnown, startAt };
  }

  const single = s.match(/(202\d[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?(?:\s*[~～\-–至]\s*(\d{1,2}:\d{2}))?/);
  if (single) {
    const date = toIsoDate(single[1], refDateStr);
    const st = single[2] || "";
    const et = single[3] || "";
    const timeText = st && et ? `${st}-${et}` : st;
    const timeKnown = Boolean(st);
    const startAt = date && st ? `${date}T${st.padStart(5, "0")}:00+08:00` : null;
    return { date, endDate: date, timeText, timeKnown, startAt };
  }

  return { date: null, endDate: null, timeText: "", timeKnown: false, startAt: null };
}

function extractOrganizer(html = "") {
  // Prefer explicit organizer/host text in body if present
  const clean = stripTags(html.slice(0, 80000));
  const explicitM = clean.match(/(?:主办方|主办单位|联合主办)[:：]\s*([^\s,，。；;|]{2,36})/);
  if (explicitM) {
    const org = explicitM[1].trim();
    if (org && !/^(?:雨果|雨果跨境|跨境活动吧|待定|未知)/.test(org)) {
      return org;
    }
    if (/雨果|跨境活动吧/.test(org)) return "雨果跨境";
  }

  // Fallback to page sponsor badge when it maps cleanly to 雨果跨境
  const spM = html.match(/class=["'][^"']*active-sponsor[^"']*["'][^>]*>([\s\S]{0,400})<\/a>/i);
  if (spM) {
    const bM = spM[1].match(/<b[^>]*>([\s\S]*?)<\/b>/i);
    const name = bM ? stripTags(bM[1]).trim() : "";
    if (/跨境活动吧|雨果/.test(name)) return "雨果跨境";
  }

  return "主办方待核实";
}

function extractSummary(html = "", { title, venue, feeText }) {
  const ogDesc = (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) || [])[1];
  const metaDesc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1];
  const candidate = decodeHtml(ogDesc || metaDesc || "").trim();
  if (candidate && candidate.length >= 20 && !GENERIC_SEO_DESC_RE.test(candidate)) {
    return candidate.slice(0, 240);
  }
  const bits = [`雨果跨境杭州线下跨境活动`];
  if (venue) bits.push(`地点：${venue}`);
  if (feeText && feeText !== "待确认") bits.push(`费用：${feeText}`);
  return `${title ? `${title}。` : ""}${bits.join("，")}，具体议程与报名席位请以活动页为准。`;
}

async function fetchDetail(item, todayStr) {
  const res = await fetchText(item.url, { timeoutMs: 12000, retries: 1 });
  if (!res.ok) return { event: null, error: `detail ${item.id}: HTTP ${res.status} ${res.error || ""}`.trim() };

  const html = res.text;
  const ogTitle = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || [])[1];
  const h1Title = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
  const docTitle = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const rawTitle = ogTitle || (h1Title ? stripTags(h1Title) : "") || (docTitle ? stripTags(docTitle) : "");
  const title = decodeHtml(rawTitle)
    .replace(/\s*[-|｜]\s*跨境电商活动.*$/, "")
    .replace(/\s*[-|｜]\s*跨境活动吧.*$/, "")
    .replace(/\s*[-|｜]\s*雨果跨境.*$/, "")
    .trim();
  if (!title) return { event: null, error: null };

  const fields = parseInfoFields(html);
  const dt = parseDateTimeRange(fields["时间"] || "", todayStr);
  if (!dt.date) return { event: null, error: null };

  const rawVenue = fields["地点"] || item.listCity || "";
  if (ONLINE_ONLY_RE.test(rawVenue) || !/杭州/.test(rawVenue)) {
    return { event: null, error: null };
  }

  const priceBlock = html.match(/class=["'][^"']*price[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|p)>/i);
  const feeText = (fields["费用"] || (priceBlock ? stripTags(priceBlock[1]) : "") || "待确认").trim();
  const coverUrl = decodeHtml(
    (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || [])[1] || ""
  );
  const organizer = extractOrganizer(html);
  const summary = extractSummary(html, { title, venue: rawVenue, feeText });

  const endStr = dt.endDate || dt.date;
  const registrationStatus =
    endStr < todayStr ? "已结束" : item.isOpen || /立即报名/.test(html) ? "报名开放" : "待确认";

  const event = normalizeEvent({
    id: `cifnews-${item.id}`,
    title,
    summary,
    date: dt.date,
    endDate: endStr,
    timeText: dt.timeText,
    timeKnown: dt.timeKnown,
    startAt: dt.startAt,
    city: "杭州",
    venue: rawVenue,
    mode: "线下",
    feeText,
    registrationStatus,
    organizer,
    coverUrl,
    url: item.url,
    sourceId: "cifnews",
    sourceName: "雨果跨境 · 杭州",
    channel: "official",
    trustLevel: "official",
    tags: DEFAULT_TAGS
  });

  return { event, error: null };
}

export async function crawlCifnews(cfg = {}) {
  if (cfg?.enabled === false) {
    return { source: "cifnews", events: [], stats: { scanned: 0, fetched: 0, disabled: true, errors: [] } };
  }

  const listUrl = cfg?.url || DEFAULT_LIST_URL;
  const errors = [];
  const todayStr = getBeijingTodayStr();
  const listRes = await fetchText(listUrl, { timeoutMs: 15000, retries: 1 });
  if (!listRes.ok) {
    return {
      source: "cifnews",
      events: [],
      stats: { scanned: 0, fetched: 0, errors: [`cifnews list: HTTP ${listRes.status} ${listRes.error || ""}`.trim()] }
    };
  }

  const candidates = parseCifnewsList(listRes.text);
  const maxDetails = cfg?.maxDetailFetch || 20;
  const toFetch = candidates.slice(0, maxDetails);

  const results = await mapPool(toFetch, 3, (item) => fetchDetail(item, todayStr));
  const minCutoff = new Date(new Date(`${todayStr}T00:00:00+08:00`).getTime() - 2 * 86400000)
    .toISOString()
    .slice(0, 10);

  const events = [];
  for (const r of results) {
    if (r.error) errors.push(r.error);
    if (!r.event) continue;
    const endStr = r.event.endDate || r.event.date;
    if (endStr && endStr < minCutoff) continue;
    events.push(r.event);
  }

  return {
    source: "cifnews",
    events,
    stats: {
      scanned: candidates.length,
      fetched: events.length,
      errors
    }
  };
}
