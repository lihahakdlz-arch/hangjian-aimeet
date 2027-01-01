import { fetchText } from "../lib/http.mjs";
import { decodeHtml, stripTags, normalizeEvent, toIsoDate } from "../lib/normalize.mjs";
import { getBeijingTodayStr } from "../lib/leads.mjs";

const HZGCEC_API_URL = "https://www.hzgcec.com/buyer/buyer/content/getFc";
const HZGCEC_PAGE_URL = "https://www.hzgcec.com/pc/zhanhui.html";
const HZGCEC_CATEGORY_ID = "1744256700312850432";
const HZGCEC_SITE_ID = "1742094905250811904";

const HIE_EXPO_URL = "https://www.hiechangzhou.com/expo/index.html";

// Strictly reject unrelated trade expos
const REJECT_EXPO_RE =
  /婚博|婚庆|嫁娶|建材|卫浴|陶瓷|五金|机电|门窗|厨卫|家居|家具|家装|装饰|装修|中老年|老年|养老|农展|农业|畜牧|种业|渔具|垂钓|医疗器械|制药|药机|口腔|眼科|美容|美发|美业|医美|化妆品|母婴|孕婴|童装|内衣|纺织|面料|辅料|纱线|缝制|珠宝|玉石|宠物|食品机械|包装机械|印刷|锅炉|机床|汽配|电动车|摩托车|殡葬|宗教|佛事|空调制冷|暖通|泵阀/i;

// Keep young-relevant tech / AI / ecommerce / consumer brand / design / cultural / startup expos
const KEEP_EXPO_RE =
  /AI|人工智能|大模型|机器人|具身|科技|数字经济|数字化|互联网|软件|云计算|算力|芯片|半导体|物联网|智能制造|低空|无人机|新能源|跨境|电商|出海|网红品牌|新消费|消费品牌|设计|文创|文化产业|创意|动漫|游戏|二次元|潮流|潮玩|创业|科创|创新|新质生产力|未来产业/i;

function addDays(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00+08:00`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toIsoDate(dt);
}

function parseExpoOrganizer(desc = "") {
  const s = decodeHtml(desc || "").replace(/\r/g, "");
  const m = s.match(/(?:主办单位|主办方|主办)[:：]\s*([^\n;；]{2,60})/);
  if (m) {
    const clean = m[1]
      .replace(/\s*(?:承办单位|承办方|协办单位|支持单位)[:：].*$/, "")
      .trim();
    if (clean.length >= 2) return clean.slice(0, 60);
  }
  return "主办方待核实";
}

function buildExpoTags(title = "") {
  const tags = ["杭州大展", "行业展会"];
  if (/AI|人工智能|大模型|算力/i.test(title)) tags.push("AI");
  if (/机器人|具身|智能制造/i.test(title)) tags.push("机器人");
  if (/跨境|电商|出海/i.test(title)) tags.push("跨境电商");
  if (/网红|品牌|新消费|潮玩/i.test(title)) tags.push("消费品牌");
  if (/文化|文创|设计|创意|动漫|游戏/i.test(title)) tags.push("设计文创");
  if (/数字|互联网|科技|科创|创业/i.test(title)) tags.push("科技");
  return [...new Set(tags)].slice(0, 6);
}

function isRelevantExpo(title = "", desc = "") {
  const hay = `${title} ${desc}`;
  if (REJECT_EXPO_RE.test(hay)) return false;
  return KEEP_EXPO_RE.test(hay);
}

async function fetchHzgcec(todayStr, endWindowStr, cfg = {}) {
  const url = cfg?.hzgcecApiUrl || HZGCEC_API_URL;
  const res = await fetchText(url, {
    method: "POST",
    timeoutMs: 15000,
    retries: 1,
    headers: {
      "Content-Type": "application/json",
      Origin: "https://www.hzgcec.com",
      Referer: HZGCEC_PAGE_URL,
      Accept: "application/json, text/plain, */*"
    },
    body: JSON.stringify({
      categoryId: cfg?.hzgcecCategoryId || HZGCEC_CATEGORY_ID,
      pageCurrent: 1,
      pageSize: 50,
      exhibitionType: "",
      exhibitionStartTime: todayStr,
      exhibitionEndTime: endWindowStr,
      exhibitionName: "",
      siteId: cfg?.hzgcecSiteId || HZGCEC_SITE_ID
    })
  });

  if (!res.ok) {
    return { scanned: 0, events: [], error: `hzgcec: HTTP ${res.status} ${res.error || ""}`.trim() };
  }

  let data = [];
  try {
    const json = JSON.parse(res.text);
    data = Array.isArray(json?.result?.data) ? json.result.data : [];
  } catch (err) {
    return { scanned: 0, events: [], error: `hzgcec JSON parse failed: ${err.message}` };
  }

  const events = [];
  for (const row of data) {
    const title = decodeHtml(row.exhibitionName || "").trim();
    const desc = decodeHtml(row.description || "").trim();
    if (!title || !isRelevantExpo(title, desc)) continue;

    // Strip placeholder CMS clock times (e.g. "09:09:06") — date only
    const date = toIsoDate((row.exhibitionStartTime || "").slice(0, 10));
    const endDate = toIsoDate((row.exhibitionEndTime || "").slice(0, 10)) || date;
    if (!date) continue;
    if (endDate < todayStr || date > endWindowStr) continue;

    const space = decodeHtml(row.exhibitionSpace || "").trim();
    const venue = space ? `杭州大会展中心 · ${space}` : "杭州大会展中心";
    const rawUrl = decodeHtml(row.exhibitionUrl || "").trim();
    const eventUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : HZGCEC_PAGE_URL;
    const organizer = parseExpoOrganizer(desc);
    const summaryParts = [`杭州大会展中心排期展览`];
    if (row.openInfo) summaryParts.push(decodeHtml(row.openInfo));
    if (desc) summaryParts.push(desc.replace(/\n+/g, "，"));

    events.push(
      normalizeEvent({
        id: `hzgcec-${row.id || title}`,
        title,
        summary: summaryParts.join("，").slice(0, 240),
        date,
        endDate,
        timeText: "",
        timeKnown: false,
        startAt: null,
        city: "杭州",
        district: "萧山区",
        venue,
        mode: "线下",
        feeText: "待确认",
        registrationStatus: "排期已公布",
        organizer,
        coverUrl: row.cover ? decodeHtml(row.cover) : "",
        url: eventUrl,
        sourceId: "hz-venues",
        sourceName: "杭州大会展中心",
        channel: "official",
        trustLevel: "official",
        tags: buildExpoTags(title)
      })
    );
  }

  return { scanned: data.length, events, error: null };
}

async function fetchHiechangzhou(todayStr, endWindowStr, cfg = {}) {
  const url = cfg?.hiechangzhouUrl || HIE_EXPO_URL;
  const res = await fetchText(url, { timeoutMs: 12000, retries: 1 });
  if (!res.ok) {
    return { scanned: 0, events: [], error: `hiechangzhou: HTTP ${res.status} ${res.error || ""}`.trim() };
  }

  // Current hiechangzhou.com static pages expose exhibition history only; scan defensively for any future-dated items
  const html = res.text;
  const events = [];
  let scanned = 0;

  const anchorRe = /<a\b[^>]*href=["']([^"']*(?:expo|meeting|detail)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set();
  for (const m of html.matchAll(anchorRe)) {
    const href = decodeHtml(m[1]).trim();
    const text = stripTags(m[2]).trim();
    if (!text || text.length < 6) continue;
    const dm = text.match(/(202\d[年\-/.]\d{1,2}[月\-/.]\d{1,2})/);
    if (!dm) continue;
    scanned++;
    const date = toIsoDate(dm[1]);
    if (!date || date < todayStr || date > endWindowStr) continue;
    const cleanTitle = text.replace(dm[0], "").trim();
    if (!cleanTitle || seen.has(cleanTitle) || !isRelevantExpo(cleanTitle, "")) continue;
    seen.add(cleanTitle);

    const fullUrl = /^https?:\/\//i.test(href) ? href : `https://www.hiechangzhou.com${href.startsWith("/") ? "" : "/"}${href}`;
    events.push(
      normalizeEvent({
        id: `hie-${date}-${cleanTitle}`,
        title: cleanTitle,
        summary: `杭州国际博览中心排期活动，具体展馆与入场方式请以官网公告为准。`,
        date,
        endDate: date,
        timeText: "",
        timeKnown: false,
        startAt: null,
        city: "杭州",
        district: "萧山区",
        venue: "杭州国际博览中心",
        mode: "线下",
        feeText: "待确认",
        registrationStatus: "排期已公布",
        organizer: "主办方待核实",
        coverUrl: "",
        url: fullUrl,
        sourceId: "hz-venues",
        sourceName: "杭州国际博览中心",
        channel: "official",
        trustLevel: "official",
        tags: buildExpoTags(cleanTitle)
      })
    );
  }

  return { scanned, events, error: null };
}

export async function crawlHzVenues(cfg = {}) {
  if (cfg?.enabled === false) {
    return { source: "hz-venues", events: [], stats: { scanned: 0, fetched: 0, disabled: true, errors: [] } };
  }

  const todayStr = getBeijingTodayStr();
  const futureDays = Number(cfg?.windowDaysFuture || 90);
  const endWindowStr = addDays(todayStr, futureDays);

  const [hzgcecRes, hieRes] = await Promise.all([
    fetchHzgcec(todayStr, endWindowStr, cfg).catch((err) => ({
      scanned: 0,
      events: [],
      error: `hzgcec: ${err.message}`
    })),
    fetchHiechangzhou(todayStr, endWindowStr, cfg).catch((err) => ({
      scanned: 0,
      events: [],
      error: `hiechangzhou: ${err.message}`
    }))
  ]);

  const errors = [hzgcecRes.error, hieRes.error].filter(Boolean);
  const events = [...hzgcecRes.events, ...hieRes.events];

  return {
    source: "hz-venues",
    events,
    stats: {
      scanned: hzgcecRes.scanned + hieRes.scanned,
      fetched: events.length,
      byVenue: {
        hzgcec: hzgcecRes.events.length,
        hiechangzhou: hieRes.events.length
      },
      errors
    }
  };
}
