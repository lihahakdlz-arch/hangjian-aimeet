import { fetchText, mapPool } from "../lib/http.mjs";
import { decodeHtml, stripTags, normalizeEvent, toIsoDate } from "../lib/normalize.mjs";
import { getBeijingTodayStr } from "../lib/leads.mjs";

const DEFAULT_API_URL = "https://www.baijing.cn/activity/ajax/get_activitys/";
const DEFAULT_REFERER = "https://www.baijing.cn/activity/";
const ENDED_STATUS_RE = /已结束|回看|已截止|已报满/;
const ONLINE_RE = /线上活动|在线直播|线上直播|腾讯会议|飞书会议|钉钉直播|webinar/i;
const TOPIC_RE = /AI|AIGC|出海|跨境|DTC|品牌|泛娱乐|游戏|短剧|影游|应用|App|增长|流量|营销|独立站|科技|智能体|电商|创业|峰会|沙龙|私享|闭门/i;

function parseDateTimePair(startRaw = "", endRaw = "", fallbackDate = "") {
  const s = String(startRaw || "").trim();
  const e = String(endRaw || "").trim();
  const sm = s.match(/(202\d[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/);
  const em = e.match(/(202\d[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/);

  const date = toIsoDate(sm ? sm[1] : fallbackDate);
  const endDate = toIsoDate(em ? em[1] : date) || date;
  const st = sm?.[2] || "";
  const et = em?.[2] || "";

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
  } else if (date && endDate && st) {
    timeText = `${date.slice(5)} ${st} - ${endDate.slice(5)}${et ? ` ${et}` : ""}`;
    timeKnown = true;
    startAt = `${date}T${st.padStart(5, "0")}:00+08:00`;
  }
  return { date, endDate, timeText, timeKnown, startAt };
}

function buildFeeText(priceRaw) {
  const p = String(priceRaw ?? "").trim();
  if (!p || p === "0" || p === "0.00" || /免费/.test(p)) return "免费";
  if (/^\d+(?:\.\d+)?$/.test(p)) return `${p}元`;
  return p;
}

async function fetchBaijingPage(apiUrl, params) {
  const body = new URLSearchParams(params).toString();
  const res = await fetchText(apiUrl, {
    method: "POST",
    timeoutMs: 15000,
    retries: 1,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest",
      Referer: DEFAULT_REFERER,
      Accept: "application/json, text/javascript, */*; q=0.01"
    },
    body
  });
  if (!res.ok) {
    return { ok: false, list: [], total: 0, error: `HTTP ${res.status} ${res.error || ""}`.trim() };
  }
  try {
    const json = JSON.parse(res.text);
    const actObj = json?.data?.data?.activitys || {};
    const list = Array.isArray(actObj.list) ? actObj.list : [];
    const total = Number(actObj.total || 0);
    return { ok: true, list, total, error: null };
  } catch (err) {
    return { ok: false, list: [], total: 0, error: `JSON parse failed: ${err.message}` };
  }
}

async function enrichBaijingDetail(ev) {
  const res = await fetchText(ev.url, { timeoutMs: 10000, retries: 0 });
  if (!res.ok) return ev;
  const html = res.text;
  const metaDesc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1];
  if (metaDesc) {
    const d = decodeHtml(metaDesc).trim();
    if (d.length >= 20 && !/白鲸出海致力于|全球最大的/.test(d)) {
      ev.summary = d.slice(0, 240);
    }
  }
  const clean = stripTags(html.slice(0, 60000));
  const orgM = clean.match(/(?:主办方|主办单位)[:：]\s*([^\s,，。；;|]{2,36})/);
  if (orgM && !/待定|未知/.test(orgM[1])) {
    ev.organizer = orgM[1].trim();
  }
  return ev;
}

export async function crawlBaijing(cfg = {}) {
  if (cfg?.enabled === false) {
    return { source: "baijing", events: [], stats: { scanned: 0, fetched: 0, disabled: true, errors: [] } };
  }

  const apiUrl = cfg?.apiUrl || DEFAULT_API_URL;
  const todayStr = getBeijingTodayStr();
  const currentYear = todayStr.slice(0, 4);
  const minCutoff = new Date(new Date(`${todayStr}T00:00:00+08:00`).getTime() - 2 * 86400000)
    .toISOString()
    .slice(0, 10);
  const maxCutoff = new Date(new Date(`${todayStr}T00:00:00+08:00`).getTime() + 120 * 86400000)
    .toISOString()
    .slice(0, 10);

  const errors = [];
  const seenIds = new Set();
  const rawItems = [];

  // Query 1: Hangzhou-filtered list (page 1 usually contains all newest/upcoming items)
  const hzRes = await fetchBaijingPage(apiUrl, {
    pn: "1",
    hot_city: "杭州",
    month: "",
    year: "",
    activity_ype: ""
  });
  if (!hzRes.ok) {
    errors.push(`baijing(杭州): ${hzRes.error}`);
  } else {
    for (const row of hzRes.list) {
      const a = row?.activity_info || row;
      if (a?.id && !seenIds.has(a.id)) {
        seenIds.add(a.id);
        rawItems.push(a);
      }
    }
  }

  // Query 2: Current-year list (pages 1-2) to catch Hangzhou events with blank city tag
  for (let pn = 1; pn <= 2; pn++) {
    const yrRes = await fetchBaijingPage(apiUrl, {
      pn: String(pn),
      hot_city: "",
      month: "",
      year: currentYear,
      activity_ype: ""
    });
    if (!yrRes.ok) {
      errors.push(`baijing(${currentYear} p${pn}): ${yrRes.error}`);
      break;
    }
    for (const row of yrRes.list) {
      const a = row?.activity_info || row;
      if (a?.id && !seenIds.has(a.id)) {
        seenIds.add(a.id);
        rawItems.push(a);
      }
    }
    if (yrRes.list.length === 0 || pn * 12 >= yrRes.total) break;
  }

  const matched = [];
  for (const a of rawItems) {
    const title = decodeHtml(a.title || "").trim();
    const city = decodeHtml(a.city || "").trim();
    const district = decodeHtml(a.district || "").trim();
    const address = decodeHtml(a.address || "").trim();
    const status = decodeHtml(a.status || "").trim();
    if (!title) continue;
    if (ENDED_STATUS_RE.test(status)) continue;

    const placeHay = `${city} ${a.province || ""} ${district} ${address}`;
    if (ONLINE_RE.test(placeHay) || ONLINE_RE.test(title)) continue;
    if (!/杭州/.test(placeHay) && !/杭州/.test(title)) continue;

    const dt = parseDateTimePair(a.start_time, a.end_time, a.time);
    if (!dt.date) continue;
    const endStr = dt.endDate || dt.date;
    if (endStr < minCutoff || dt.date > maxCutoff) continue;

    if (!TOPIC_RE.test(title)) continue;

    const cleanTitle = title.replace(/（202\d-\d{2}-\d{2}(?:至202\d-\d{2}-\d{2})?）\s*$/, "").trim();
    const venue = address || [city, district].filter(Boolean).join("") || "杭州市（审核通过后告知详细地址）";
    const feeText = buildFeeText(a.price);

    matched.push({
      id: `baijing-${a.id}`,
      title: cleanTitle || title,
      summary: `白鲸出海杭州线下活动，聚焦出海增长、AI 应用或泛娱乐生态交流${venue ? `（${venue}）` : ""}。`,
      date: dt.date,
      endDate: endStr,
      timeText: dt.timeText,
      timeKnown: dt.timeKnown,
      startAt: dt.startAt,
      city: "杭州",
      district: district || undefined,
      venue,
      mode: "线下",
      feeText,
      registrationStatus: status || "报名开放",
      organizer: "白鲸出海",
      coverUrl: a.image ? decodeHtml(a.image) : "",
      url: `https://www.baijing.cn/activity/${a.id}`,
      sourceId: "baijing",
      sourceName: "白鲸出海",
      channel: "official",
      trustLevel: "official",
      tags: ["出海", "AI应用", "商务拓展", "杭州"]
    });
  }

  const enriched =
    matched.length > 0 ? await mapPool(matched.slice(0, 10), 2, enrichBaijingDetail) : [];
  const all = [...enriched, ...matched.slice(10)].map(normalizeEvent);

  return {
    source: "baijing",
    events: all,
    stats: {
      scanned: rawItems.length,
      fetched: all.length,
      errors
    }
  };
}
