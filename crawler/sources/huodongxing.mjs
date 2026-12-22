import { fetchText, mapPool } from "../lib/http.mjs";
import { decodeHtml, stripTags, normalizeEvent, toIsoDate } from "../lib/normalize.mjs";
import { isBroadTargetEvent, isMarketingBait, FETCH_NOISE_RE, PAST_RECAP_RE } from "./_filters.mjs";

function parseListPage(html) {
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

    const imgMatch = b.match(/<img[^>]+class="item-logo"[^>]+src="([^"]+)"/i);
    const coverUrl = imgMatch ? decodeHtml(imgMatch[1]) : "";

    const titleMatch = b.match(/<a[^>]+class="item-title"[^>]*>([\s\S]*?)<\/a>/i);
    const title = titleMatch ? stripTags(titleMatch[1]).trim() : "";
    if (!title) continue;

    // Extract time, address, price from text inside card
    const cardText = stripTags(b.slice(0, 2600)).replace(/\s+/g, " ");
    const dateRangeMatch = cardText.match(/(202\d[-/.年]\d{1,2}[-/.月]\d{1,2})(?:\s*[-–~至]\s*(202\d[-/.年]\d{1,2}[-/.月]\d{1,2}))?/);
    let date = dateRangeMatch ? toIsoDate(dateRangeMatch[1]) : null;
    const endDate = dateRangeMatch && dateRangeMatch[2] ? toIsoDate(dateRangeMatch[2]) : date;
    if (!date) {
      const mdMatch = cardText.match(/(\d{1,2})月(\d{1,2})日/);
      if (mdMatch) {
        const now = new Date();
        let yr = now.getFullYear();
        const month = Number(mdMatch[1]);
        if (now.getMonth() + 1 >= 11 && month <= 2) yr += 1;
        date = `${yr}-${String(month).padStart(2, "0")}-${String(mdMatch[2]).padStart(2, "0")}`;
      }
    }

    const timeRange = cardText.match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\s+\d{1,2}:\d{2}/) || cardText.match(/\d{1,2}:\d{2}/);
    const feeMatch = cardText.match(/免费|¥\s*\d+(?:\.\d+)?起?|￥\s*\d+(?:\.\d+)?起?|\d+元起?/);
    const feeText = feeMatch ? feeMatch[0] : "待确认";

    // Address extraction: try explicit class first, then parse Hangzhou/online token directly from card text
    const addrMatch = b.match(/<span[^>]*class="[^"]*item-dress[^"]*"[^>]*>([\s\S]*?)<\/span>/i) ||
      b.match(/<div[^>]*class="[^"]*item-dress[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ||
      b.match(/<p[^>]*class="[^"]*item-dress[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    let venue = addrMatch ? stripTags(addrMatch[1]).trim() : "";
    if (!venue) {
      if (/线上活动|在线直播/.test(cardText)) {
        venue = "线上活动";
      } else {
        const afterDate = dateRangeMatch ? cardText.slice(cardText.indexOf(dateRangeMatch[0]) + dateRangeMatch[0].length) : cardText;
        const hzAddr = afterDate.match(/((?:浙江)?杭州[^\s|]{2,40})/);
        if (hzAddr) {
          venue = hzAddr[1].replace(/立即报名.*$/, "").trim();
        }
      }
    }

    const isOnlineList = /线上活动|在线直播|直播间观看|腾讯会议|飞书会议|钉钉直播/.test(cardText);

    items.push({
      id: `hdx-${eventId}`,
      title,
      date,
      endDate: endDate || date,
      timeText: timeRange ? timeRange[0] : "",
      venue,
      isOnlineList,
      feeText,
      coverUrl,
      url
    });
  }
  return items;
}

async function enrichHdxDetail(item) {
  const res = await fetchText(item.url, { timeoutMs: 12000, retries: 1 });
  if (!res.ok) return item;
  const html = res.text;
  item.detailFetched = true;

  // Address from JS var addressContent or HTML
  const addrVar = html.match(/addressContent\s*=\s*`([^`]+)`/);
  if (addrVar && addrVar[1]) {
    item.venue = decodeHtml(addrVar[1]);
  }
  if (/线上活动|线上直播|直播间观看|腾讯会议|飞书会议|钉钉直播/i.test(item.venue || "")) {
    item.isOnline = true;
  }
  // Start/end date from explicit event-time fields on detail page (NEVER match stray page render / crawl timestamps)
  const explicitStart =
    html.match(/eventStartTime["']?\s*[:=]\s*["'](202\d[-/.]\d{1,2}[-/.]\d{1,2}(?:\s+\d{1,2}:\d{2})?)["']/i) ||
    html.match(/startTime["']?\s*[:=]\s*["'](202\d[-/.]\d{1,2}[-/.]\d{1,2}\s+\d{1,2}:\d{2})["']/i) ||
    html.match(/class="[^"]*event-time[^"]*"[^>]*>([\s\S]{0,120})<\/(?:div|span|p)>/i);
  if (explicitStart) {
    const rawStr = stripTags(explicitStart[1] || "");
    const dtM = rawStr.match(/(202\d[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/);
    if (dtM) {
      const parsedDate = toIsoDate(dtM[1]);
      if (parsedDate && !item.date) item.date = parsedDate;
      if (dtM[2] && !item.timeText) item.timeText = dtM[2];
    }
  }
  // Never keep a crawl-moment timestamp in timeText
  if (item.timeText && /^202\d[-/.]\d{1,2}[-/.]\d{1,2}\s+\d{1,2}:\d{2}$/.test(item.timeText.trim())) {
    const tsMs = Date.parse(item.timeText.replace(/\./g, "-").replace(" ", "T") + ":00+08:00");
    if (Number.isFinite(tsMs) && Math.abs(Date.now() - tsMs) < 30 * 60 * 1000) {
      item.timeText = "";
    }
  }
  // Organizer name (avoid matching comment media-heading)
  const orgMatch =
    html.match(/<a[^>]+href="\/org\/\d+"[^>]*>([\s\S]*?)<\/a>/i) ||
    html.match(/class="[^"]*org-name[^"]*"[^>]*>([\s\S]*?)<\/[\w]+>/i);
  if (orgMatch) {
    const org = stripTags(orgMatch[1]);
    if (org && org.length < 60) item.organizer = org;
  }
  // Meta description
  const descMatch = html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i);
  if (descMatch) item.summary = decodeHtml(descMatch[1]);

  // Price from detail page
  if (item.feeText === "待确认") {
    const priceM = html.match(/免费票|免费|¥\s*\d+(?:\.\d+)?|￥\s*\d+(?:\.\d+)?/);
    if (priceM) item.feeText = priceM[0];
  }
  return item;
}

export async function crawlHuodongxing(cfg) {
  if (!cfg?.enabled) return { source: "huodongxing", events: [], stats: { skipped: true } };
  const city = encodeURIComponent(cfg.city || "杭州");
  const keywords = cfg.keywords || ["AI", "大模型", "Agent"];
  const maxPages = cfg.maxPagesPerKeyword || 2;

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

  // Throttle concurrency to avoid Huodongxing rate limiting
  await mapPool(tasks, 2, async (t) => {
    await new Promise((r) => setTimeout(r, 350));
    const res = await fetchText(t.url, { timeoutMs: 12000 });
    if (!res.ok) {
      errors.push(`${t.kw}: HTTP ${res.status}`);
      return;
    }
    const items = parseListPage(res.text);
    for (const it of items) {
      if (!rawMap.has(it.id)) {
        rawMap.set(it.id, { ...it, tags: [t.kw] });
      } else {
        rawMap.get(it.id).tags.push(t.kw);
      }
    }
  });

  // Pre-filter broad tech/startup/business & non-online & non-outdated-year BEFORE detail fetch
  const candidates = [...rawMap.values()]
    .filter((it) => {
      if (it.isOnlineList) return false;
      if (/线上路演|线上活动|在线直播|线上分享|在线分享|线上公开课|网络研讨会|直播课|线上训练营/.test(it.title)) return false;
      if (/202[0-5]/.test(it.title)) return false;
      if (FETCH_NOISE_RE.test(it.title) || PAST_RECAP_RE.test(it.title)) return false;
      if (isMarketingBait(it.title, it.summary, it.organizer)) return false;
      return isBroadTargetEvent(it.title, "", it.tags || []);
    })
    .sort((a, b) => {
      const aHz = /杭州/.test(`${a.venue || ""} ${a.title || ""}`) ? 1 : 0;
      const bHz = /杭州/.test(`${b.venue || ""} ${b.title || ""}`) ? 1 : 0;
      return bHz - aHz;
    })
    .slice(0, 65);
  const afterPreFilter = candidates.length;

  const enriched = await mapPool(candidates, 2, async (it) => {
    await new Promise((r) => setTimeout(r, 250));
    return enrichHdxDetail(it);
  });
  const afterDetail = enriched.filter((it) => it.detailFetched).length;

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
        organizer: it.organizer || "活动行主办方",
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
      afterPreFilter,
      afterDetail,
      afterVenue,
      afterMarketing,
      fetched: events.length,
      errors
    }
  };
}
