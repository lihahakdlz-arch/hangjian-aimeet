import { fetchWithMeta } from "../lib/http.mjs";
import { getBeijingTodayStr } from "../lib/leads.mjs";
import { decodeHtml, stripTags, normalizeEvent, toIsoDate, parseDateRangeFromTimeText } from "../lib/normalize.mjs";
import { isBroadTargetEvent, isMarketingBait, FETCH_NOISE_RE, PAST_RECAP_RE } from "./_filters.mjs";

const HDX_REFERER = "https://www.huodongxing.com/eventlist";
const HDX_WAF_RE = /哎呀，访问太快了|访问频繁|请完成验证|滑动验证/;
const HDX_DETAIL_CIRCUIT_BREAKER = 3;

export function isHdxRateLimited(html = "") {
  return HDX_WAF_RE.test(String(html || ""));
}

function randBetween(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function shiftIsoDate(isoDate, deltaDays) {
  const base = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

function updateCookieJar(jar, setCookies = []) {
  for (const raw of setCookies || []) {
    const firstPart = String(raw || "").split(";")[0]?.trim();
    if (!firstPart) continue;
    const eqIdx = firstPart.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = firstPart.slice(0, eqIdx).trim();
    const val = firstPart.slice(eqIdx + 1).trim();
    if (key && val) jar.set(key, val);
  }
}

function serializeCookieJar(jar) {
  if (!jar || jar.size === 0) return "";
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function resolveHdxUrl(rawUrl = "") {
  const decoded = decodeHtml(rawUrl || "").trim();
  if (!decoded) return "";
  if (decoded.startsWith("//")) return `https:${decoded}`;
  if (decoded.startsWith("/")) return `https://www.huodongxing.com${decoded}`;
  return decoded;
}

function isCrawlMomentTimestamp(rawStr = "") {
  const s = String(rawStr || "").trim();
  if (!/^202\d[-/.]\d{1,2}[-/.]\d{1,2}[T\s]\d{1,2}:\d{2}/.test(s)) return false;
  const isoCandidate = s.includes("T") ? s : `${s.replace(/\./g, "-").replace(" ", "T")}:00+08:00`;
  const tsMs = Date.parse(isoCandidate);
  return Number.isFinite(tsMs) && Math.abs(Date.now() - tsMs) < 60 * 60 * 1000;
}

function isValidOrganizerName(name = "") {
  const s = stripTags(String(name || "")).replace(/\s+/g, " ").trim();
  if (s.length < 2 || s.length >= 60) return false;
  if (/^(?:活动行|活动行主办方|主办方|发起方|承办方|组织方|未知|待定|匿名|评论|回复|更多)$/.test(s)) return false;
  return true;
}

function extractHdxFee(rawText = "") {
  const text = String(rawText || "")
    .replace(/202\d\s*(?:元旦|元宵|年|届|春节|跨年)/g, " ")
    .replace(/\s+/g, " ");
  const freeM = text.match(/(?<![非不])(?:免费票|免费参与|免费报名|公益免费|免费)/);
  if (freeM) return freeM[0] === "免费票" ? "免费票" : "免费";

  const yenM = text.match(/[¥￥]\s*(\d{1,5}(?:\.\d{1,2})?)\s*(起)?/);
  if (yenM) {
    return Number(yenM[1]) === 0 ? "免费" : `¥${yenM[1]}${yenM[2] || ""}`;
  }
  const yuanM = text.match(/(?<!\d)(\d{1,5}(?:\.\d{1,2})?)\s*元\s*(起)?(?![旦宵节月日年届])/);
  if (yuanM) {
    const val = Number(yuanM[1]);
    if (Number.isFinite(val) && val === 0) return "免费";
    // Exclude bare 4-digit year numbers like "2027元" that survived holiday stripping
    if (Number.isFinite(val) && val >= 2020 && val <= 2035 && !yuanM[2] && !/票价|报名费|费用|早鸟|收费|人均/.test(text)) {
      return "待确认";
    }
    return `${yuanM[1]}元${yuanM[2] || ""}`;
  }
  return "待确认";
}

function formatShanghaiDateTimeParts(rawDateStr = "") {
  if (!rawDateStr) return { date: null, hhmm: "" };
  const s = String(rawDateStr).trim();
  const date = toIsoDate(s);
  const timeMatch = s.match(/(?:T|\s)(\d{2}:\d{2})(?::\d{2})?(Z|[+-]\d{2}:?\d{2})?/i);
  let hhmm = "";
  if (timeMatch) {
    if (timeMatch[2]) {
      const ms = Date.parse(s);
      if (Number.isFinite(ms)) {
        hhmm = new Date(ms + 8 * 3600 * 1000).toISOString().slice(11, 16);
      }
    } else {
      hhmm = timeMatch[1];
    }
  }
  return { date, hhmm: hhmm === "00:00" ? "" : hhmm };
}

function extractEventJsonLd(html = "") {
  const result = {};
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of blocks) {
    let parsed;
    try {
      parsed = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const queue = Array.isArray(parsed) ? [...parsed] : [parsed];
    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || typeof node !== "object") continue;
      if (Array.isArray(node["@graph"])) {
        queue.push(...node["@graph"]);
      }
      const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
      const isEvent = types.some((t) => typeof t === "string" && /event/i.test(t)) || (node.startDate && node.name);
      if (!isEvent) continue;

      if (!result.organizer && node.organizer) {
        const orgs = Array.isArray(node.organizer) ? node.organizer : [node.organizer];
        const orgNames = orgs
          .map((o) => (typeof o === "string" ? o : o?.name || ""))
          .map((s) => stripTags(s))
          .filter(isValidOrganizerName);
        if (orgNames.length > 0) result.organizer = orgNames.join(" / ").slice(0, 58);
      }

      if (!result.date && node.startDate && !isCrawlMomentTimestamp(node.startDate)) {
        const sd = formatShanghaiDateTimeParts(node.startDate);
        if (sd.date) result.date = sd.date;
        if (sd.hhmm) result.startTime = sd.hhmm;
      }
      if (!result.endDate && node.endDate && !isCrawlMomentTimestamp(node.endDate)) {
        const ed = formatShanghaiDateTimeParts(node.endDate);
        if (ed.date) result.endDate = ed.date;
        if (ed.hhmm) result.endTime = ed.hhmm;
      }

      if (!result.venue && node.location) {
        const loc = Array.isArray(node.location) ? node.location[0] : node.location;
        if (typeof loc === "string") {
          result.venue = decodeHtml(loc);
        } else if (loc && typeof loc === "object") {
          const addr =
            typeof loc.address === "string"
              ? loc.address
              : [loc.address?.addressRegion, loc.address?.addressLocality, loc.address?.streetAddress]
                  .filter(Boolean)
                  .join("");
          result.venue = [loc.name, addr].filter(Boolean).map((x) => decodeHtml(String(x))).join(" ");
        }
      }

      if (!result.summary && node.description) {
        const desc = stripTags(String(node.description));
        if (desc.length >= 12 && !/活动行，发现更多精彩活动/.test(desc)) {
          result.summary = desc.slice(0, 260);
        }
      }

      if (!result.coverUrl && node.image) {
        const img = Array.isArray(node.image) ? node.image[0] : node.image;
        const rawImg = typeof img === "string" ? img : img?.url || "";
        if (rawImg) result.coverUrl = resolveHdxUrl(rawImg);
      }

      if (!result.feeText && node.offers) {
        const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
        const prices = offers
          .map((o) => o?.price ?? o?.lowPrice)
          .filter((p) => p !== undefined && p !== null && p !== "")
          .map((p) => Number(String(p).replace(/[^\d.]/g, "")))
          .filter((n) => Number.isFinite(n));
        if (prices.length > 0) {
          const minPrice = Math.min(...prices);
          const maxPrice = Math.max(...prices);
          if (minPrice === 0 && maxPrice === 0) result.feeText = "免费";
          else if (minPrice === 0) result.feeText = "免费票起";
          else if (minPrice === maxPrice) result.feeText = `¥${minPrice}`;
          else result.feeText = `¥${minPrice}起`;
        }
      }
    }
  }
  return result;
}

async function fetchHdxPage(url, cookieJar, { referer = HDX_REFERER, timeoutMs = 14000 } = {}) {
  for (let attempt = 0; attempt <= 1; attempt++) {
    const cookieHeader = serializeCookieJar(cookieJar);
    const res = await fetchWithMeta(url, {
      timeoutMs,
      retries: 0,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        Referer: referer,
        ...(cookieHeader ? { Cookie: cookieHeader } : {})
      }
    });
    updateCookieJar(cookieJar, res.setCookies);

    const rateLimited =
      res.status === 429 ||
      res.status === 403 ||
      (res.ok && isHdxRateLimited(res.text));

    if (!rateLimited) {
      return { ...res, rateLimited: false };
    }

    if (attempt === 0) {
      await sleep(randBetween(2500, 4000));
      continue;
    }

    return {
      ...res,
      ok: false,
      rateLimited: true,
      error: res.status === 200 ? "WAF rate limit (哎呀，访问太快了)" : `HTTP ${res.status} rate limit`
    };
  }
}

export function parseListPage(html, todayStr = getBeijingTodayStr()) {
  const items = [];
  // Each card has an outer `search-tab-content-item flex` and an inner `search-tab-content-item-right`.
  // Splitting on `search-tab-content-item flex` keeps each full card intact (avoiding double-split).
  const blocks = html.split(/<div[^>]+class="[^"]*search-tab-content-item\s+flex[^"]*"[^>]*>/i).slice(1);
  const fallbackBlocks = blocks.length > 0 ? blocks : html.split('<div class="search-tab-content-item-right').slice(1);

  for (const b of fallbackBlocks) {
    const idMatch = b.match(/href="(\/event\/(\d+)[^"]*)"/i);
    if (!idMatch) continue;
    const eventId = idMatch[2];
    const url = `https://www.huodongxing.com/event/${eventId}`;

    const imgMatch =
      b.match(/<img[^>]+class="[^"]*item-logo[^"]*"[^>]+(?:data-original|data-src|src)="([^"]+)"/i) ||
      b.match(/<img[^>]+(?:data-original|data-src|src)="([^"]+huodongxing[^"]+)"/i);
    const coverUrl = imgMatch ? resolveHdxUrl(imgMatch[1]) : "";

    const titleMatch = b.match(/<a[^>]+class="[^"]*item-title[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    const title = titleMatch ? stripTags(titleMatch[1]).trim() : "";
    if (!title) continue;

    // Extract time, address, price from text inside card
    const cardText = stripTags(b.slice(0, 3200)).replace(/\s+/g, " ");
    const dateRangeMatch = cardText.match(
      /(202\d[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?)(?:\s*[-–~至]\s*(202\d[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?))?/
    );
    let date = dateRangeMatch ? toIsoDate(dateRangeMatch[1], todayStr) : null;
    let endDate = dateRangeMatch && dateRangeMatch[2] ? toIsoDate(dateRangeMatch[2], todayStr) : date;
    if (!date) {
      const parsedRange = parseDateRangeFromTimeText(cardText, todayStr);
      date = parsedRange.date;
      endDate = parsedRange.endDate || date;
    }

    const timeRange =
      cardText.match(/\d{1,2}:\d{2}\s*[-–~至]\s*\d{1,2}:\d{2}/) ||
      cardText.match(/\d{1,2}:\d{2}/);
    const feeText = extractHdxFee(cardText);

    // Address extraction: try explicit class first, then parse Hangzhou/online token directly from card text
    const addrMatch =
      b.match(/<span[^>]*class="[^"]*item-dress[^"]*"[^>]*>([\s\S]*?)<\/span>/i) ||
      b.match(/<div[^>]*class="[^"]*item-dress[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ||
      b.match(/<p[^>]*class="[^"]*item-dress[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    let venue = addrMatch ? stripTags(addrMatch[1]).trim() : "";
    if (!venue) {
      if (/线上活动|在线直播/.test(cardText)) {
        venue = "线上活动";
      } else {
        const afterDate = dateRangeMatch
          ? cardText.slice(cardText.indexOf(dateRangeMatch[0]) + dateRangeMatch[0].length)
          : cardText;
        const hzAddr = afterDate.match(/((?:浙江)?杭州[^\s|]{2,40})/);
        if (hzAddr) {
          venue = hzAddr[1].replace(/立即报名.*$/, "").trim();
        }
      }
    }

    const orgListMatch =
      b.match(/<a[^>]+href="\/org\/\d+"[^>]*>([\s\S]*?)<\/a>/i) ||
      b.match(/class="[^"]*(?:org-name|item-org)[^"]*"[^>]*>([\s\S]*?)<\/[\w]+>/i);
    const organizer = orgListMatch && isValidOrganizerName(orgListMatch[1]) ? stripTags(orgListMatch[1]) : "";

    const isOnlineList = /线上活动|在线直播|直播间观看|腾讯会议|飞书会议|钉钉直播/.test(cardText);

    items.push({
      id: `hdx-${eventId}`,
      title,
      date,
      endDate: endDate || date,
      timeText: timeRange ? timeRange[0].replace(/\s+/g, "") : "",
      venue,
      organizer,
      isOnlineList,
      feeText,
      coverUrl,
      url
    });
  }
  return items;
}

export function parseDetailPage(item, html = "", todayStr = getBeijingTodayStr()) {
  const ld = extractEventJsonLd(html);

  // Venue: prefer JS addressContent or JSON-LD location
  const addrVar = html.match(/addressContent\s*=\s*`([^`]+)`/);
  if (addrVar && addrVar[1]) {
    const addr = decodeHtml(addrVar[1]);
    if (addr.length >= 2) item.venue = addr;
  } else if (ld.venue && (!item.venue || item.venue.length < ld.venue.length)) {
    item.venue = ld.venue;
  }
  if (/线上活动|线上直播|直播间观看|腾讯会议|飞书会议|钉钉直播/i.test(item.venue || "")) {
    item.isOnline = true;
  }

  // Date & timeText: JSON-LD -> JS vars -> explicit HTML time containers (never crawl-moment timestamp)
  if (ld.date && !item.date) item.date = ld.date;
  if (ld.endDate && (!item.endDate || item.endDate === item.date)) item.endDate = ld.endDate;
  if (ld.startTime && !item.timeText) {
    item.timeText = ld.endTime && ld.endTime !== ld.startTime ? `${ld.startTime}-${ld.endTime}` : ld.startTime;
  }

  const explicitStart =
    html.match(/eventStartTime["']?\s*[:=]\s*["'](202\d[-/.]\d{1,2}[-/.]\d{1,2}(?:[T\s]+\d{1,2}:\d{2})?)["']/i) ||
    html.match(/startTime["']?\s*[:=]\s*["'](202\d[-/.]\d{1,2}[-/.]\d{1,2}[T\s]+\d{1,2}:\d{2})["']/i) ||
    html.match(/class="[^"]*(?:event-time|detail[_-]time|activity-time|time-range)[^"]*"[^>]*>([\s\S]{0,200})<\/(?:div|span|p)>/i);
  if (explicitStart) {
    const rawStr = stripTags(explicitStart[1] || "");
    if (!isCrawlMomentTimestamp(rawStr)) {
      const parsedRange = parseDateRangeFromTimeText(rawStr, todayStr);
      if (parsedRange.date && !item.date) item.date = parsedRange.date;
      if (parsedRange.endDate && (!item.endDate || item.endDate === item.date)) item.endDate = parsedRange.endDate;
      const tRange = rawStr.match(/(\d{1,2}:\d{2}\s*[-–~至]\s*\d{1,2}:\d{2})|(\d{1,2}:\d{2})/);
      if (tRange && !item.timeText) {
        item.timeText = (tRange[1] || tRange[2]).replace(/\s+/g, "");
      }
    }
  }

  // Final guard: never keep a crawl-moment timestamp in timeText
  if (item.timeText && isCrawlMomentTimestamp(item.timeText)) {
    item.timeText = "";
  }

  // Organizer: JSON-LD -> /org/ link -> explicit org/host class -> "主办方：" text
  if (ld.organizer && !isValidOrganizerName(item.organizer)) {
    item.organizer = ld.organizer;
  }
  if (!isValidOrganizerName(item.organizer)) {
    const orgSection = html.split(/id=["'](?:comment|event-comment|reviews)["']/i)[0] || html;
    const orgCandidates = [
      orgSection.match(/<a[^>]+href="\/org\/\d+[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1],
      orgSection.match(/class="[^"]*(?:org-name|organizer-name|host-name|sponsor-name|detail_user_title)[^"]*"[^>]*>([\s\S]*?)<\/[\w]+>/i)?.[1],
      orgSection.match(/(?:主办方|发起方|承办方)[：:\s]*(?:<[^>]+>\s*)*([^<\n|｜]{2,50})/i)?.[1]
    ];
    for (const cand of orgCandidates) {
      if (cand && isValidOrganizerName(cand)) {
        item.organizer = stripTags(cand).replace(/\s+/g, " ").trim();
        break;
      }
    }
  }

  // Summary: meta description -> og:description -> JSON-LD description -> detail body snippet
  const metaDesc =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1] ||
    "";
  const ogDesc =
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i)?.[1] ||
    "";
  const bodySnippetRaw =
    html.match(/id=["']event_desc_page["'][^>]*>([\s\S]{0,1800})/i)?.[1] ||
    html.match(/class="[^"]*(?:event-detail-content|detail-content|event-intro)[^"]*"[^>]*>([\s\S]{0,1800})/i)?.[1] ||
    "";

  const summaryCandidates = [
    decodeHtml(metaDesc),
    decodeHtml(ogDesc),
    ld.summary || "",
    stripTags(bodySnippetRaw).slice(0, 260)
  ];
  for (const s of summaryCandidates) {
    if (s && s.length >= 12 && !/活动行，发现更多精彩活动/.test(s)) {
      item.summary = s.slice(0, 260);
      break;
    }
  }

  // Cover image fallback from JSON-LD or og:image
  if (!item.coverUrl) {
    const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
    item.coverUrl = ld.coverUrl || (ogImg ? resolveHdxUrl(ogImg) : "");
  }

  // Fee: JSON-LD offers -> explicit ticket/price containers -> filtered HTML fallback (excludes 2027元旦)
  if (!item.feeText || item.feeText === "待确认") {
    if (ld.feeText) {
      item.feeText = ld.feeText;
    } else {
      const priceBlocks = [
        ...html.matchAll(/class="[^"]*(?:event-price|ticket-price|fee-text|price-box|ticket-item|ticket-list)[^"]*"[^>]*>([\s\S]{0,200})/gi)
      ].map((m) => stripTags(m[1]));
      for (const blk of priceBlocks) {
        const fee = extractHdxFee(blk);
        if (fee !== "待确认") {
          item.feeText = fee;
          break;
        }
      }
      if (!item.feeText || item.feeText === "待确认") {
        const cleanedBody = stripTags(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));
        const fee = extractHdxFee(cleanedBody.slice(0, 12000));
        if (fee !== "待确认") item.feeText = fee;
      }
    }
  }

  return item;
}

function roundRobinCandidates(items, keywords, maxDetailFetch) {
  const buckets = new Map();
  for (const kw of keywords) buckets.set(kw, []);

  for (const it of items) {
    const kw = it.primaryKw || it.tags?.[0] || keywords[0];
    if (!buckets.has(kw)) buckets.set(kw, []);
    buckets.get(kw).push(it);
  }

  const sortBucket = (a, b) => {
    const aHz = /杭州/.test(`${a.venue || ""} ${a.title || ""}`) ? 1 : 0;
    const bHz = /杭州/.test(`${b.venue || ""} ${b.title || ""}`) ? 1 : 0;
    if (bHz !== aHz) return bHz - aHz;
    const aDated = Boolean(a.date);
    const bDated = Boolean(b.date);
    if (aDated !== bDated) return aDated ? -1 : 1;
    if (a.date && b.date) return a.date.localeCompare(b.date);
    return 0;
  };

  for (const arr of buckets.values()) {
    arr.sort(sortBucket);
  }

  const ordered = [];
  const seen = new Set();
  const bucketLists = [...buckets.values()];
  let round = 0;
  let addedInRound = true;
  while (addedInRound) {
    addedInRound = false;
    for (const arr of bucketLists) {
      if (round < arr.length) {
        const it = arr[round];
        addedInRound = true;
        if (!seen.has(it.id)) {
          seen.add(it.id);
          ordered.push(it);
        }
      }
    }
    round++;
  }

  return {
    toFetch: ordered.slice(0, maxDetailFetch),
    overflow: ordered.slice(maxDetailFetch)
  };
}

export async function crawlHuodongxing(cfg) {
  if (!cfg?.enabled) return { source: "huodongxing", events: [], stats: { skipped: true } };
  const city = encodeURIComponent(cfg.city || "杭州");
  const keywords = cfg.keywords || ["AI", "大模型", "Agent"];
  const maxPages = cfg.maxPagesPerKeyword || 2;
  const maxDetailFetch = cfg.maxDetailFetch || 90;
  const todayStr = getBeijingTodayStr();
  const cutoffStr = shiftIsoDate(todayStr, -2);

  const tasks = [];
  for (const kw of keywords) {
    for (let page = 1; page <= maxPages; page++) {
      tasks.push({
        kw,
        url: `https://www.huodongxing.com/eventlist?orderby=n&city=${city}&qs=${encodeURIComponent(kw)}&page=${page}`
      });
    }
  }

  const errors = [];
  const rawMap = new Map();
  const cookieJar = new Map();
  let listWafHits = 0;
  let detailWafHits = 0;
  let detailCircuitBroken = false;

  // Strictly sequential concurrency=1 with 900-1400ms random jitter + Referer + session cookie
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (i > 0) await sleep(randBetween(900, 1400));
    const res = await fetchHdxPage(t.url, cookieJar, { referer: HDX_REFERER, timeoutMs: 14000 });
    if (res.rateLimited) {
      listWafHits++;
      errors.push(`${t.kw}: ${res.error}`);
      continue;
    }
    if (!res.ok) {
      errors.push(`${t.kw}: HTTP ${res.status}`);
      continue;
    }
    const items = parseListPage(res.text, todayStr);
    for (const it of items) {
      if (!rawMap.has(it.id)) {
        rawMap.set(it.id, { ...it, primaryKw: t.kw, tags: [t.kw] });
      } else {
        const existing = rawMap.get(it.id);
        if (!existing.tags.includes(t.kw)) existing.tags.push(t.kw);
      }
    }
  }

  // Dynamic date filter (todayStr - 2d) instead of hardcoded /202[0-5]/ + broad topic & noise pre-filter
  const filtered = [...rawMap.values()].filter((it) => {
    if (it.isOnlineList) return false;
    if (/线上路演|线上活动|在线直播|线上分享|在线分享|线上公开课|网络研讨会|直播课|线上训练营/.test(it.title)) return false;
    const effDate = it.endDate || it.date;
    if (effDate && effDate < cutoffStr) return false;
    if (FETCH_NOISE_RE.test(it.title) || PAST_RECAP_RE.test(it.title)) return false;
    if (isMarketingBait(it.title, it.summary, it.organizer)) return false;
    return isBroadTargetEvent(it.title, "", it.tags || []);
  });

  // Round-robin interleave across keywords so AI and business/startup/出海/park terms share detail quota evenly
  const { toFetch, overflow } = roundRobinCandidates(filtered, keywords, maxDetailFetch);
  const afterPreFilter = toFetch.length;

  let consecutiveWafHits = 0;
  for (let i = 0; i < toFetch.length; i++) {
    const it = toFetch[i];
    await sleep(randBetween(900, 1400));
    const res = await fetchHdxPage(it.url, cookieJar, { referer: HDX_REFERER, timeoutMs: 14000 });
    if (res.rateLimited) {
      detailWafHits++;
      consecutiveWafHits++;
      errors.push(`detail ${it.id}: ${res.error}`);
      // NEVER set detailFetched = true on WAF hit
      if (consecutiveWafHits >= HDX_DETAIL_CIRCUIT_BREAKER) {
        detailCircuitBroken = true;
        errors.push(`detail circuit-broken after ${consecutiveWafHits} consecutive WAF hits`);
        break;
      }
      continue;
    }
    if (!res.ok) {
      consecutiveWafHits = 0;
      errors.push(`detail ${it.id}: HTTP ${res.status}`);
      continue;
    }
    consecutiveWafHits = 0;
    it.detailFetched = true;
    parseDetailPage(it, res.text, todayStr);
  }

  const enriched = [...toFetch, ...overflow];
  const afterDetail = toFetch.filter((it) => it.detailFetched).length;

  let afterVenue = 0;
  let afterMarketing = 0;
  const events = enriched
    .filter((it) => {
      const venue = (it.venue || "").trim();
      const isPlaceholderVenue = /^(?:线上|线上活动|杭州|浙江省?杭州市?|全国|待定|详见|未知)$/i.test(venue);
      const isSignupRevealedHangzhou = /杭州/.test(venue) && /报名后(?:可)?查看(?:详细)?地址|审核后通知|详见群/.test(venue);
      const hasConcreteVenue =
        venue.length >= 4 &&
        !isPlaceholderVenue &&
        (isSignupRevealedHangzhou ||
          /路|街|道|号|楼|层|园|中心|大厦|酒店|广场|空间|大学|学院|小镇|谷|港|城|区|厅|馆|室|店|村|基地/.test(venue));
      const listFallbackOk =
        !it.detailFetched &&
        Boolean(it.date) &&
        Boolean(venue && /杭州|西湖|余杭|滨江|上城|拱墅|萧山|良渚|钱塘|临平/.test(venue));
      const isOnlineOnly =
        it.isOnline ||
        /线上|直播|腾讯会议|飞书会议|zoom|webinar/i.test(venue) ||
        /线上路演|线上活动|在线分享|网络研讨会|线上\s*\+\s*线下/.test(it.title);
      if (isOnlineOnly || (!hasConcreteVenue && !listFallbackOk)) return false;
      afterVenue++;
      if (FETCH_NOISE_RE.test(`${it.title} ${it.summary || ""}`)) return false;
      if (isMarketingBait(it.title, it.summary, it.organizer)) return false;
      afterMarketing++;
      return isBroadTargetEvent(it.title, it.summary || "", it.tags || []);
    })
    .map((it) =>
      normalizeEvent({
        ...it,
        venue: it.venue,
        organizer: isValidOrganizerName(it.organizer) ? it.organizer : "活动行主办方",
        sourceId: "huodongxing",
        sourceName: "活动行 · 杭州",
        trustLevel: "official"
      })
    );

  return {
    source: "huodongxing",
    events,
    stats: {
      rawFound: rawMap.size,
      afterDateFilter: filtered.length,
      afterPreFilter,
      afterDetail,
      afterVenue,
      afterMarketing,
      wafHits: listWafHits + detailWafHits,
      listWafHits,
      detailWafHits,
      detailCircuitBroken,
      cookieCaptured: cookieJar.size > 0,
      fetched: events.length,
      errors
    }
  };
}
