import { fetchText, fetchGoogleNewsRss, mapPool } from "../lib/http.mjs";
import {
  decodeHtml,
  stripTags,
  normalizeEvent,
  isHangzhouRelated,
  toIsoDate,
  extractEventDate,
  extractRealArticleUrl,
  detectDistrict
} from "../lib/normalize.mjs";
import {
  isBroadTargetEvent,
  PAST_RECAP_RE,
  BROAD_EVENT_SIGNAL_RE,
  FETCH_NOISE_RE
} from "./_filters.mjs";

const DEFAULT_HUB_GROUPS = [
  {
    hub: "浙大与高校创新",
    defaultDistrict: "西湖区",
    defaultVenue: "杭州 · 浙江大学/紫金港/玉泉（详见原文）",
    tags: ["浙大", "高校创新", "产学研"],
    bingQueries: [
      "杭州 (浙江大学 OR 浙大校友) (论坛 OR 沙龙 OR 路演 OR 峰会 OR 创新创业)",
      "杭州 (西湖大学 OR 浙大创新院 OR 紫金港) (学术 OR 科技 OR 创业) 活动 报名"
    ],
    googleQueries: [
      "杭州 (浙江大学 OR 浙大校友 OR 浙大创新院 OR 紫金港 OR 玉泉) (论坛 OR 路演 OR 沙龙 OR 峰会 OR 报名) when:45d"
    ]
  },
  {
    hub: "良渚文化村·玉鸟集",
    defaultDistrict: "良渚",
    defaultVenue: "杭州 · 良渚文化村/玉鸟集/大屋顶（详见原文）",
    tags: ["良渚", "玉鸟集", "主理人"],
    bingQueries: [
      "(良渚文化村 OR 玉鸟集 OR 大屋顶) (创业 OR AI OR 科技) (沙龙 OR 共创 OR 分享会)",
      "杭州 良渚 (独立开发者 OR 主理人 OR 创业 OR 黑客松 OR \"Demo Day\")"
    ],
    googleQueries: [
      "杭州 (良渚文化村 OR 玉鸟集 OR 大屋顶 OR 良渚新城) (AI OR 科技 OR 创业 OR 沙龙 OR 活动 OR 论坛) when:45d"
    ]
  },
  {
    hub: "未来科技城·梦想小镇",
    defaultDistrict: "余杭区",
    defaultVenue: "杭州 · 未来科技城/梦想小镇/EFC（详见原文）",
    tags: ["未来科技城", "梦想小镇", "创业路演"],
    bingQueries: [
      "杭州 (未来科技城 OR 梦想小镇) (路演 OR 创投 OR 创业 OR 峰会 OR 沙龙) 报名",
      "杭州 (EFC OR 人工智能小镇 OR 海创园) (科技 OR AI OR 出海 OR 投融资) 活动"
    ],
    googleQueries: [
      "杭州 (未来科技城 OR 梦想小镇 OR EFC OR 人工智能小镇) (路演 OR 峰会 OR 沙龙 OR 创投 OR 报名) when:45d"
    ]
  },
  {
    hub: "云谷·云栖小镇",
    defaultDistrict: "西湖区",
    defaultVenue: "杭州 · 云谷/云栖小镇（详见原文）",
    tags: ["云谷", "云栖小镇", "硬科技"],
    bingQueries: [
      "杭州 (云谷 OR 云栖小镇) (开发者 OR 峰会 OR 论坛 OR 沙龙 OR 生态大会)",
      "杭州 (西溪谷 OR 云栖) (AI OR 云计算 OR 机器人 OR 产业对接) 活动"
    ],
    googleQueries: [
      "杭州 (云谷 OR 云栖小镇 OR 西溪谷) (峰会 OR 论坛 OR 沙龙 OR 开发者 OR 路演 OR 报名) when:45d"
    ]
  },
  {
    hub: "滨江高新·物联网街",
    defaultDistrict: "滨江区",
    defaultVenue: "杭州 · 滨江高新区/物联网街（详见原文）",
    tags: ["滨江高新", "物联网", "产业生态"],
    bingQueries: [
      "杭州 (滨江高新区 OR 物联网街) (科技 OR 产业 OR 创业 OR 峰会 OR 路演 OR 沙龙)",
      "杭州 滨江区 (AI OR 硬件 OR 具身智能 OR 投融资 OR 生态对接) 活动"
    ],
    googleQueries: [
      "杭州 (滨江高新 OR 物联网街 OR 滨江区 OR 智造谷) (论坛 OR 路演 OR 沙龙 OR 峰会 OR 对接会) when:45d"
    ]
  },
  {
    hub: "钱江新城·产业商界",
    defaultDistrict: "上城区",
    defaultVenue: "杭州 · 钱江新城/钱江世纪城（详见原文）",
    tags: ["钱江新城", "产业对接", "投融资"],
    bingQueries: [
      "杭州 (钱江新城 OR 钱江世纪城) (创业路演 OR 产业对接 OR 投融资 OR 商业峰会 OR 论坛)",
      "杭州 (创始人 OR 投融资 OR 产融对接 OR 跨境出海) (峰会 OR 闭门会 OR 沙龙) 报名"
    ],
    googleQueries: [
      "杭州 (钱江新城 OR 钱江世纪城 OR 上城区) (路演 OR 产业对接 OR 投融资 OR 峰会 OR 论坛 OR 闭门会) when:45d"
    ]
  }
];

function extractBingTargetUrl(rawLink = "") {
  const link = decodeHtml(rawLink).trim();
  if (!link) return "";
  try {
    const u = new URL(link);
    const target = u.searchParams.get("url");
    if (target && /^https?:\/\//i.test(target)) return target;
  } catch {
    // ignore malformed URL
  }
  return link;
}

function parseRssItems(xml = "", isBing = false) {
  const items = [];
  const blocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  for (const m of blocks) {
    const block = m[1];
    const pick = (tag) => {
      const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
      const hit = block.match(re);
      return hit ? decodeHtml(hit[1].replace(/<!\[CDATA\[|\]\]>/g, "")).trim() : "";
    };
    const rawTitle = pick("title");
    const rawLink = pick("link");
    const rawDesc = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || "";
    const desc = stripTags(pick("description")).slice(0, 260);
    const pubDate = toIsoDate(pick("pubDate"));
    const newsSource = pick("News:Source") || pick("source");

    let title = rawTitle;
    let media = newsSource || "";
    if (rawTitle.includes(" - ")) {
      const parts = rawTitle.split(" - ");
      if (parts.length > 1) {
        const suffix = parts.pop().trim();
        if (!media && suffix.length <= 24) media = suffix;
        title = parts.join(" - ").trim();
      }
    }

    const url = isBing ? extractBingTargetUrl(rawLink) : extractRealArticleUrl(rawLink, rawDesc, block);
    if (!title || !url) continue;
    items.push({ title, url, desc, pubDate, media: media || "杭州创新园区资讯" });
  }
  return items;
}

function extractTimeText(text = "") {
  const m = String(text).match(/(\d{1,2}:\d{2}(?:\s*[-~—至]\s*\d{1,2}:\d{2})?)/);
  return m ? m[1] : "";
}

function extractVenueHint(text = "", fallbackVenue = "杭州（详见原文）") {
  const m = String(text).match(/(?:地点|地址|场地|举办地|在)[\s：:]*([^\n。；;，,]{3,32}(?:中心|大厦|小镇|园区|广场|酒店|空间|大学|学院|校区|文化村|玉鸟集|大屋顶|实验室|创新院|基地|厅|馆))/);
  if (m && m[1]) {
    const v = m[1].trim();
    return v.includes("杭州") ? v : `杭州 · ${v}`;
  }
  return fallbackVenue;
}

function isRecentPubDate(pubDate, maxAgeDays = 35) {
  if (!pubDate) return true;
  const ms = new Date(`${pubDate}T00:00:00+08:00`).getTime();
  if (Number.isNaN(ms)) return true;
  const diffDays = (Date.now() - ms) / 86400000;
  return diffDays <= maxAgeDays && diffDays >= -2;
}

export function normalizeBingQuery(rawQuery = "") {
  const q = String(rawQuery || "").trim();
  if (!q || q.includes("(") || !/\bOR\b/.test(q)) return q;

  // Tokenize keeping quoted phrases intact and grouping multi-word "Demo Day"
  const rawTokens = q.match(/"[^"]+"|\S+/g) || [];
  const tokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    if (rawTokens[i] === "Demo" && rawTokens[i + 1] === "Day") {
      tokens.push('"Demo Day"');
      i++;
    } else {
      tokens.push(rawTokens[i]);
    }
  }

  const out = [];
  let i = 0;
  while (i < tokens.length) {
    if (i + 2 < tokens.length && tokens[i + 1] === "OR") {
      const group = [tokens[i]];
      i++;
      while (i + 1 < tokens.length && tokens[i] === "OR") {
        group.push(tokens[i + 1]);
        i += 2;
      }
      out.push(`(${group.join(" OR ")})`);
    } else {
      out.push(tokens[i]);
      i++;
    }
  }
  return out.join(" ");
}

async function fetchBingNewsRss(query, timeoutMs = 14000) {
  const normalizedQuery = normalizeBingQuery(query);
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(normalizedQuery)}&format=rss&mkt=zh-CN`;
  return fetchText(url, { timeoutMs, retries: 1 });
}

export async function fetchHangzhouHubs(config = {}) {
  if (config && config.enabled === false) {
    return {
      source: "hangzhou-hubs",
      items: [],
      events: [],
      errors: [],
      stats: { skipped: true, fetched: 0, errors: [] }
    };
  }

  const hubGroups = Array.isArray(config?.hubGroups) && config.hubGroups.length > 0
    ? config.hubGroups
    : DEFAULT_HUB_GROUPS;
  const maxAgeDays = config?.maxPubAgeDays ?? 35;
  const maxItems = config?.maxItems ?? 45;

  const errors = [];
  const rawCollected = [];

  // 1. Bing News RSS queries (fast, resilient, low concurrency)
  const bingTasks = [];
  for (const g of hubGroups) {
    for (const q of g.bingQueries || []) {
      bingTasks.push({ group: g, query: q });
    }
  }

  await mapPool(bingTasks, 3, async ({ group, query }) => {
    await new Promise((r) => setTimeout(r, 200));
    const res = await fetchBingNewsRss(query, 14000);
    if (!res.ok) {
      errors.push(`BingRSS [${group.hub}]: HTTP ${res.status}`);
      return;
    }
    const parsed = parseRssItems(res.text, true);
    for (const it of parsed) {
      rawCollected.push({ ...it, group, provider: "BingRSS" });
    }
  });

  // 2. Google News RSS queries (sequential anti-429 queue via fetchGoogleNewsRss)
  for (const group of hubGroups) {
    for (const query of group.googleQueries || []) {
      const res = await fetchGoogleNewsRss(query, 18000);
      if (!res.ok) {
        errors.push(`GoogleRSS [${group.hub}]: HTTP ${res.status}`);
        continue;
      }
      const parsed = parseRssItems(res.text, false);
      for (const it of parsed) {
        rawCollected.push({ ...it, group, provider: "GoogleRSS" });
      }
    }
  }

  // 3. Optional direct public RSS/Atom feeds for Hangzhou hubs/universities/media
  for (const feed of config?.directFeeds || []) {
    const res = await fetchText(feed.url, { timeoutMs: 12000, retries: 1 });
    if (!res.ok) {
      errors.push(`HubFeed "${feed.name}": HTTP ${res.status}`);
      continue;
    }
    const parsed = parseRssItems(res.text, false);
    const group = {
      hub: feed.hub || feed.name || "杭州创新园区",
      defaultDistrict: feed.district || "杭州市区",
      defaultVenue: feed.venue || "杭州（详见原文）",
      tags: feed.tags || ["杭州园区", "科创"]
    };
    for (const it of parsed) {
      rawCollected.push({ ...it, media: feed.name || it.media, group, provider: "DirectRSS" });
    }
  }

  // Filter, deduplicate, and map to standard item shape
  const seen = new Set();
  const items = [];

  for (const raw of rawCollected) {
    const title = raw.title.slice(0, 110);
    const key = title.toLowerCase().replace(/[\s\-_|｜·•:：,，.。!！?？()（）【】[\]「」]/g, "").slice(0, 32);
    if (!key || seen.has(key)) continue;

    const hay = `${title} ${raw.desc || ""}`;
    if (PAST_RECAP_RE.test(title) || FETCH_NOISE_RE.test(hay)) continue;
    if (!isHangzhouRelated(hay)) continue;
    if (!BROAD_EVENT_SIGNAL_RE.test(hay)) continue;
    if (!isBroadTargetEvent(title, raw.desc || "")) continue;
    if (!isRecentPubDate(raw.pubDate, maxAgeDays)) continue;

    seen.add(key);

    const eventDate = extractEventDate(hay, raw.pubDate);
    const timeText = extractTimeText(hay);
    const venue = extractVenueHint(hay, raw.group.defaultVenue);
    const detectedDistrict = detectDistrict(`${venue} ${hay}`);
    const district = detectedDistrict !== "杭州市区" ? detectedDistrict : (raw.group.defaultDistrict || "杭州市区");
    const feeText = /免费|公益|0元/.test(hay) ? "免费" : /收费|票价|早鸟|\d+元/.test(hay) ? "收费" : "待确认";
    const isLead = !eventDate;
    const tags = [...new Set([...(raw.group.tags || []), "杭州园区"])].slice(0, 6);

    const normalized = normalizeEvent({
      title,
      date: eventDate,
      dateConfirmed: Boolean(eventDate),
      publishedAt: raw.pubDate,
      timeText,
      venue,
      district,
      feeText,
      organizer: raw.media || raw.group.hub,
      url: raw.url,
      summary: raw.desc || `来自「${raw.media}」的${raw.group.hub}线下活动资讯，点击原文核对时间与报名方式。`,
      sourceId: "hangzhou-hubs",
      sourceName: `${raw.group.hub} · ${raw.media}`,
      channel: "hubs",
      contentType: isLead ? "lead" : "event",
      trustLevel: isLead ? "lead" : "official",
      registrationStatus: isLead ? "园区情报线索" : "园区活动资讯",
      tags
    });

    items.push({
      ...normalized,
      sourceChannel: "hubs",
      isLead
    });
  }

  const finalItems = items.slice(0, maxItems);

  return {
    source: "hangzhou-hubs",
    items: finalItems,
    events: finalItems,
    errors,
    stats: {
      fetched: finalItems.length,
      rawScanned: rawCollected.length,
      errors
    }
  };
}
