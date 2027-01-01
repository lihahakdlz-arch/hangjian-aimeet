import { fetchJson, fetchText, fetchGoogleNewsRss } from "../lib/http.mjs";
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

function unixSecToIsoDate(sec) {
  const n = Number(sec);
  if (!n || Number.isNaN(n)) return null;
  const ms = n > 1e12 ? n : n * 1000;
  const bj = new Date(ms + 8 * 3600 * 1000);
  return Number.isNaN(bj.getTime()) ? null : bj.toISOString().slice(0, 10);
}

function unixSecToTimeText(sec) {
  const n = Number(sec);
  if (!n || Number.isNaN(n)) return "";
  const ms = n > 1e12 ? n : n * 1000;
  const bj = new Date(ms + 8 * 3600 * 1000);
  if (Number.isNaN(bj.getTime())) return "";
  const hhmm = bj.toISOString().slice(11, 16);
  return hhmm === "00:00" ? "" : hhmm;
}

function parseRssXmlItems(xml = "") {
  const items = [];
  const blocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  for (const m of blocks) {
    const block = m[1];
    const pick = (tag) => {
      const hit = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return hit ? decodeHtml(hit[1].replace(/<!\[CDATA\[|\]\]>/g, "")).trim() : "";
    };
    const rawTitle = pick("title");
    const rawLink = pick("link");
    const rawDesc = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || "";
    const link = extractRealArticleUrl(rawLink, rawDesc, block);
    const desc = stripTags(pick("description")).slice(0, 260);
    const pubDate = toIsoDate(pick("pubDate"));
    if (!rawTitle || !link) continue;

    let title = rawTitle;
    let media = "";
    if (rawTitle.includes(" - ")) {
      const parts = rawTitle.split(" - ");
      if (parts.length > 1) {
        const suffix = parts.pop().trim();
        if (suffix.length <= 24) media = suffix;
        title = parts.join(" - ").trim();
      }
    }
    items.push({ title, link, desc, pubDate, media });
  }
  return items;
}

function isRecentPubDate(pubDate, maxAgeDays = 35) {
  if (!pubDate) return true;
  const ms = new Date(`${pubDate}T00:00:00+08:00`).getTime();
  if (Number.isNaN(ms)) return true;
  const diffDays = (Date.now() - ms) / 86400000;
  return diffDays <= maxAgeDays && diffDays >= -2;
}

async function crawlJuejin(jCfg, errors) {
  if (jCfg?.enabled === false) return [];
  const endpoint = jCfg?.apiUrl || "https://api.juejin.cn/event_api/v1/event/event_list";
  const count = jCfg?.count || 60;
  const res = await fetchJson(endpoint, {
    method: "POST",
    timeoutMs: 12000,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ city_alias: "", count, cursor: 0, order_type: 1 })
  });
  if (!res.ok || res.data?.err_no !== 0 || !Array.isArray(res.data?.data)) {
    errors.push(`Juejin: HTTP ${res.status} ${res.data?.err_msg || res.error || ""}`.trim());
    return [];
  }

  const out = [];
  const seen = new Set();
  for (const ev of res.data.data) {
    const title = decodeHtml(ev.title || "").trim();
    const city = String(ev.city || "").trim();
    if (!title || city === "线上") continue;
    const hay = `${title} ${city} ${ev.brief || ""}`;
    if (!/杭州/.test(city) && !isHangzhouRelated(hay)) continue;
    if (PAST_RECAP_RE.test(title) || FETCH_NOISE_RE.test(hay)) continue;
    const url = ev.url || `https://juejin.cn/events/all`;
    if (seen.has(url + title)) continue;
    seen.add(url + title);

    const date = unixSecToIsoDate(ev.event_start_time);
    const endDate = unixSecToIsoDate(ev.event_end_time) || date;
    const timeText = unixSecToTimeText(ev.event_start_time);
    const normalized = normalizeEvent({
      id: ev.id ? `juejin-${ev.id}` : undefined,
      title,
      summary: ev.brief ? decodeHtml(ev.brief) : `掘金开发者社区收录的杭州线下技术/行业大会与活动，点击查看详情与报名。`,
      date,
      endDate,
      dateConfirmed: Boolean(date),
      timeText,
      venue: "杭州（详见掘金活动页）",
      organizer: "稀土掘金 · 活动中心",
      feeText: /免费/.test(hay) ? "免费" : "待确认",
      coverUrl: ev.screenshot || ev.image_banner_web || "",
      url,
      sourceId: "extra-platforms",
      sourceName: "掘金活动 · 杭州",
      channel: "official",
      contentType: date ? "event" : "lead",
      trustLevel: "official",
      registrationStatus: "报名开放",
      tags: ["掘金", "开发者", "科技"]
    });
    out.push({ ...normalized, sourceChannel: "official", isLead: !date });
  }
  return out;
}

async function crawlEventbrite(ebCfg, errors) {
  if (ebCfg?.enabled === false) return [];
  const urls = Array.isArray(ebCfg?.urls) && ebCfg.urls.length > 0
    ? ebCfg.urls
    : [
        "https://www.eventbrite.com/d/china--hangzhou/science-and-tech--events/",
        "https://www.eventbrite.com/d/china--hangzhou/business--events/",
        "https://www.eventbrite.com/d/china--hangzhou/events/"
      ];

  const out = [];
  const seen = new Set();
  for (const pageUrl of urls) {
    const res = await fetchText(pageUrl, { timeoutMs: 14000, retries: 1 });
    if (!res.ok) {
      errors.push(`Eventbrite (${pageUrl.split("/").slice(-2, -1)[0]}): HTTP ${res.status}`);
      continue;
    }
    const ldBlocks = [...res.text.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    for (const m of ldBlocks) {
      let parsed;
      try {
        parsed = JSON.parse(m[1]);
      } catch {
        continue;
      }
      const list = Array.isArray(parsed?.itemListElement)
        ? parsed.itemListElement
        : Array.isArray(parsed)
          ? parsed
          : [parsed];
      for (const entry of list) {
        const ev = entry?.item || entry;
        if (!ev || !ev.name || !ev.url) continue;
        if (seen.has(ev.url)) continue;

        const locName = ev.location?.name || "";
        const locAddr =
          typeof ev.location?.address === "string"
            ? ev.location.address
            : [ev.location?.address?.streetAddress, ev.location?.address?.addressLocality, ev.location?.address?.addressRegion]
                .filter(Boolean)
                .join(", ");
        const venueStr = [locName, locAddr].filter(Boolean).join(" · ");
        const title = decodeHtml(ev.name);
        const desc = decodeHtml(ev.description || "");
        const hay = `${title} ${venueStr} ${desc}`;

        // Strictly require Hangzhou location/mention (Eventbrite sometimes mixes Suzhou/Shanghai/Virtual events)
        if (!/hangzhou|杭州|zhejiang|浙江|西湖|余杭|滨江|拱墅|上城|萧山/i.test(`${venueStr} ${title}`)) continue;
        if (/suzhou|蘇州|苏州|shanghai|上海|virtual|online|webinar/i.test(`${venueStr} ${title}`) && !/hangzhou|杭州/i.test(venueStr)) {
          continue;
        }
        const enTechBizRe = /\b(ai|tech|technology|software|computer|engineering|science|startup|founder|entrepreneur|business|venture|invest|summit|conference|forum|hackathon|developer|hardware|robotics|cloud|data|blockchain|web3|saas|innovation)\b/i;
        const ebLifestyleNoiseRe = /hairpin|brooch|mother-of-pearl|pottery|painting|language talkspace|英语角|yoga|cooking|handicraft|jewelry|makeup/i;
        if (ebLifestyleNoiseRe.test(`${title} ${desc}`)) continue;
        if (!isBroadTargetEvent(title, desc) && !enTechBizRe.test(`${title} ${desc}`)) continue;
        if (FETCH_NOISE_RE.test(hay)) continue;

        seen.add(ev.url);
        const date = toIsoDate(ev.startDate);
        const endDate = toIsoDate(ev.endDate) || date;
        const normalized = normalizeEvent({
          title,
          summary: desc || `Eventbrite 杭州国际科技/商业活动（地点：${venueStr || "Hangzhou"}），点击查看官方报名页。`,
          date,
          endDate,
          dateConfirmed: Boolean(date),
          venue: venueStr || "杭州（详见 Eventbrite 页面）",
          organizer: ev.organizer?.name || "Eventbrite · Hangzhou",
          feeText: "待确认",
          coverUrl: typeof ev.image === "string" ? ev.image : ev.image?.url || "",
          url: ev.url,
          sourceId: "extra-platforms",
          sourceName: "Eventbrite · 杭州",
          channel: "official",
          contentType: date ? "event" : "lead",
          trustLevel: "official",
          registrationStatus: "RSVP 开放",
          tags: ["Eventbrite", "国际化", "科技"]
        });
        out.push({ ...normalized, sourceChannel: "official", isLead: !date });
      }
    }
  }
  return out;
}

async function crawlMediaRss(mediaCfg, errors) {
  if (mediaCfg && !Array.isArray(mediaCfg) && mediaCfg.enabled === false) return [];
  const feeds = Array.isArray(mediaCfg)
    ? mediaCfg
    : Array.isArray(mediaCfg?.feeds)
      ? mediaCfg.feeds
      : [];
  if (feeds.length === 0) return [];
  const out = [];
  const seen = new Set();
  for (const feed of feeds) {
    if (!feed?.url) continue;
    const res = await fetchText(feed.url, { timeoutMs: 12000, retries: 1 });
    if (!res.ok) {
      errors.push(`MediaRSS "${feed.name}": HTTP ${res.status}`);
      continue;
    }
    const items = parseRssXmlItems(res.text);
    for (const it of items) {
      if (!it.title || seen.has(it.title) || /\uFFFD/.test(it.title)) continue;
      const hay = `${it.title} ${it.desc}`;
      if (PAST_RECAP_RE.test(it.title) || FETCH_NOISE_RE.test(hay)) continue;
      if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(it.title, it.desc)) continue;
      if (!isRecentPubDate(it.pubDate, 35)) continue;

      seen.add(it.title);
      const eventDate = extractEventDate(hay, it.pubDate);
      const isLead = !eventDate;
      const normalized = normalizeEvent({
        title: it.title.slice(0, 110),
        summary: it.desc || `来自「${feed.name}」官方 RSS 的杭州科技/商业活动资讯。`,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: it.pubDate,
        venue: "杭州（详见原文）",
        organizer: feed.name,
        feeText: /免费/.test(hay) ? "免费" : "待确认",
        url: it.link,
        sourceId: "extra-platforms",
        sourceName: `直连 RSS · ${feed.name}`,
        channel: "news",
        contentType: isLead ? "lead" : "event",
        trustLevel: "lead",
        registrationStatus: isLead ? "媒体情报" : "媒体直连活动",
        tags: [feed.name, "直连RSS", "创投"]
      });
      out.push({ ...normalized, sourceChannel: "news", isLead });
    }
  }
  return out;
}

async function crawlExpoAndLabs(elCfg, errors) {
  if (elCfg?.enabled === false) return [];
  const queries = Array.isArray(elCfg?.queries) && elCfg.queries.length > 0
    ? elCfg.queries
    : [
        {
          label: "杭州国际会展",
          defaultDistrict: "萧山区",
          defaultVenue: "杭州国际博览中心/大会展中心（详见原文）",
          tags: ["行业展会", "峰会", "产业"],
          q: "杭州 (国际博览中心 OR 大会展中心) (科技 OR AI OR 数字 OR 智能 OR 产业) (展会 OR 博览会 OR 峰会 OR 大会) when:45d"
        },
        {
          label: "西湖大学·之江实验室",
          defaultDistrict: "西湖区",
          defaultVenue: "杭州 · 西湖大学/之江实验室（详见原文）",
          tags: ["西湖大学", "之江实验室", "学术前沿"],
          q: "杭州 (西湖大学 OR 之江实验室) (论坛 OR 讲座 OR 峰会 OR 研讨会 OR 学术) when:45d"
        },
        {
          label: "创投媒体·杭州活动",
          defaultDistrict: "杭州市区",
          defaultVenue: "杭州（详见原文）",
          tags: ["36氪", "创投", "产业峰会"],
          q: "杭州 (36氪 OR 机器之心 OR 创业邦 OR 钛媒体) (峰会 OR 论坛 OR 路演 OR 沙龙 OR 报名) when:45d"
        }
      ];

  const out = [];
  const seen = new Set();
  for (const item of queries) {
    const res = await fetchGoogleNewsRss(item.q, 18000);
    if (!res.ok) {
      errors.push(`ExpoLabs "${item.label}": HTTP ${res.status}`);
      continue;
    }
    const parsed = parseRssXmlItems(res.text);
    for (const it of parsed) {
      const key = it.title.toLowerCase().replace(/[\s\-_|｜·•:：,，.。!！?？()（）【】[\]「」]/g, "").slice(0, 30);
      if (!key || seen.has(key)) continue;
      const hay = `${it.title} ${it.desc}`;
      if (PAST_RECAP_RE.test(it.title) || FETCH_NOISE_RE.test(hay)) continue;
      if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(it.title, it.desc)) continue;
      if (!isRecentPubDate(it.pubDate, 35)) continue;

      seen.add(key);
      const eventDate = extractEventDate(hay, it.pubDate);
      const isLead = !eventDate;
      const detectedDistrict = detectDistrict(hay);
      const district = detectedDistrict !== "杭州市区" ? detectedDistrict : (item.defaultDistrict || "杭州市区");
      const normalized = normalizeEvent({
        title: it.title.slice(0, 110),
        summary: it.desc || `来自「${it.media || item.label}」的杭州会展/科研/创投活动资讯，点击原文查看详情。`,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: it.pubDate,
        venue: item.defaultVenue || "杭州（详见原文）",
        district,
        feeText: /免费|公益/.test(hay) ? "免费" : "待确认",
        organizer: it.media || item.label,
        url: it.link,
        sourceId: "extra-platforms",
        sourceName: `${item.label} · ${it.media || "资讯"}`,
        channel: "hubs",
        contentType: isLead ? "lead" : "event",
        trustLevel: isLead ? "lead" : "official",
        registrationStatus: isLead ? "会展/科研线索" : "活动资讯",
        tags: [...new Set([...(item.tags || []), "杭州"])]
      });
      out.push({ ...normalized, sourceChannel: "hubs", isLead });
    }
  }
  return out;
}

async function fetchJike(jikeCfg, errors) {
  if (jikeCfg?.enabled === false) return [];
  const out = [];
  const seen = new Set();

  // Optional RSSHub / custom Jike feeds
  for (const feed of jikeCfg?.rssFeeds || []) {
    const feedUrl = typeof feed === "string" ? feed : feed?.url;
    const feedName = typeof feed === "string" ? "即刻订阅" : feed?.name || "即刻订阅";
    if (!feedUrl) continue;
    const res = await fetchText(feedUrl, { timeoutMs: 12000, retries: 1 });
    if (!res.ok) {
      errors.push(`JikeRSS "${feedName}": HTTP ${res.status}`);
      continue;
    }
    for (const it of parseRssXmlItems(res.text)) {
      if (!it.title || seen.has(it.title) || /\uFFFD/.test(it.title)) continue;
      const hay = `${it.title} ${it.desc}`;
      if (PAST_RECAP_RE.test(it.title) || FETCH_NOISE_RE.test(hay)) continue;
      if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(it.title, it.desc)) continue;
      if (!isRecentPubDate(it.pubDate, 45)) continue;
      seen.add(it.title);
      const eventDate = extractEventDate(hay, it.pubDate);
      const isLead = !eventDate;
      const normalized = normalizeEvent({
        title: it.title.slice(0, 110),
        summary: it.desc || `来自即刻「${feedName}」的杭州线下活动/小聚线索。`,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: it.pubDate,
        venue: "杭州（详见即刻原帖）",
        district: detectDistrict(hay),
        feeText: /免费/.test(hay) ? "免费" : /AA|饮品/.test(hay) ? "AA/饮品" : "待确认",
        organizer: feedName,
        url: it.link,
        sourceId: "extra-platforms",
        sourceName: "即刻 · 杭州圈子",
        channel: "jike",
        contentType: isLead ? "lead" : "event",
        trustLevel: "lead",
        registrationStatus: isLead ? "即刻圈子线索" : "即刻活动线索",
        tags: ["即刻", "杭州圈子", "主理人"]
      });
      out.push({ ...normalized, sourceChannel: "jike", isLead });
    }
  }

  // Zero-config public Google News RSS discovery for Jike Hangzhou posts/leads
  const queries = Array.isArray(jikeCfg?.rssQueries) && jikeCfg.rssQueries.length > 0
    ? jikeCfg.rssQueries
    : [
        "site:web.okjike.com 杭州 AI OR 独立开发者 OR 良渚 OR 活动 OR 小聚 when:60d",
        "即刻 杭州 AI OR 独立开发者 OR Demo Day OR Coffee Chat 线下 when:60d"
      ];
  for (const q of queries) {
    const res = await fetchGoogleNewsRss(q, 18000);
    if (!res.ok) {
      errors.push(`JikeDiscover: HTTP ${res.status}`);
      continue;
    }
    for (const it of parseRssXmlItems(res.text)) {
      const key = it.title.toLowerCase().replace(/[\s\-_|｜·•:：,，.。!！?？()（）【】[\]「」]/g, "").slice(0, 30);
      if (!key || seen.has(key) || /\uFFFD/.test(it.title)) continue;
      const hay = `${it.title} ${it.desc}`;
      if (PAST_RECAP_RE.test(it.title) || FETCH_NOISE_RE.test(hay)) continue;
      if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(it.title, it.desc)) continue;
      if (!isRecentPubDate(it.pubDate, 45)) continue;
      seen.add(key);
      const eventDate = extractEventDate(hay, it.pubDate);
      const isLead = !eventDate;
      const normalized = normalizeEvent({
        title: it.title.slice(0, 110),
        summary: it.desc || `即刻杭州圈子公开活动线索（来源：${it.media || "即刻"}），点击查看详情。`,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: it.pubDate,
        venue: "杭州（详见原文）",
        district: detectDistrict(hay),
        feeText: /免费/.test(hay) ? "免费" : /AA|饮品/.test(hay) ? "AA/饮品" : "待确认",
        organizer: it.media || "即刻 · 杭州圈子",
        url: it.link,
        sourceId: "extra-platforms",
        sourceName: "即刻 · 杭州圈子",
        channel: "jike",
        contentType: isLead ? "lead" : "event",
        trustLevel: "lead",
        registrationStatus: isLead ? "即刻圈子线索" : "即刻活动线索",
        tags: ["即刻", "杭州圈子", "独立开发"]
      });
      out.push({ ...normalized, sourceChannel: "jike", isLead });
    }
  }
  return out;
}

async function fetchVerticalRssQueries(cfg, defaults, meta, errors) {
  if (cfg?.enabled === false) return [];
  const queries = Array.isArray(cfg?.rssQueries) && cfg.rssQueries.length > 0 ? cfg.rssQueries : defaults;
  const maxAgeDays = cfg?.maxPubAgeDays ?? 45;
  const out = [];
  const seen = new Set();

  for (const q of queries) {
    const res = await fetchGoogleNewsRss(q, 18000);
    if (!res.ok) {
      errors.push(`${meta.errLabel}: HTTP ${res.status}`);
      continue;
    }
    for (const it of parseRssXmlItems(res.text)) {
      const key = it.title.toLowerCase().replace(/[\s\-_|｜·•:：,，.。!！?？()（）【】[\]「」]/g, "").slice(0, 30);
      if (!key || seen.has(key) || /\uFFFD/.test(it.title)) continue;
      const hay = `${it.title} ${it.desc}`;
      if (PAST_RECAP_RE.test(it.title) || FETCH_NOISE_RE.test(hay)) continue;
      if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(it.title, it.desc)) continue;
      if (!isRecentPubDate(it.pubDate, maxAgeDays)) continue;

      seen.add(key);
      const eventDate = extractEventDate(hay, it.pubDate);
      const isLead = !eventDate;
      const detectedDistrict = detectDistrict(hay);
      const district = detectedDistrict !== "杭州市区" ? detectedDistrict : (meta.defaultDistrict || "杭州市区");
      const normalized = normalizeEvent({
        title: it.title.slice(0, 110),
        summary: it.desc || `来自「${it.media || meta.sourcePrefix}」的${meta.summaryLabel}，点击原文核对时间与报名方式。`,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: it.pubDate,
        venue: meta.defaultVenue || "杭州（详见原文）",
        district,
        feeText: /免费|公益/.test(hay) ? "免费" : "待确认",
        organizer: it.media || meta.sourcePrefix,
        url: it.link,
        sourceId: "extra-platforms",
        sourceName: `${meta.sourcePrefix} · ${it.media || "资讯"}`,
        channel: "hubs",
        contentType: isLead ? "lead" : "event",
        trustLevel: isLead ? "lead" : "official",
        registrationStatus: isLead ? meta.leadStatus : meta.eventStatus,
        tags: [...new Set([...(meta.tags || []), "杭州"])]
      });
      out.push({ ...normalized, sourceChannel: "hubs", isLead });
    }
  }
  return out;
}

async function fetchEmbodiedHardware(cfg, errors) {
  return fetchVerticalRssQueries(
    cfg,
    [
      "杭州 具身智能 OR 人形机器人 OR 机器人 论坛 OR 大会 OR 沙龙 OR 工作坊 when:45d",
      "杭州 AI硬件 OR 开源硬件 OR 嘉立创 OR 开源社 OR COSCon OR ROS 线下 when:60d"
    ],
    {
      errLabel: "EmbodiedHardware",
      sourcePrefix: "具身硬件",
      summaryLabel: "杭州具身智能/AI硬件/开源生态活动资讯",
      defaultDistrict: "西湖区",
      defaultVenue: "杭州（详见原文）",
      leadStatus: "硬件/开源线索",
      eventStatus: "硬件/开源活动",
      tags: ["具身智能", "AI硬件", "开源"]
    },
    errors
  );
}

async function fetchVcIndustry(cfg, errors) {
  return fetchVerticalRssQueries(
    cfg,
    [
      "杭州 创投 OR 投融资路演 OR 产融对接 OR 项目路演 线下 when:45d",
      "杭州 投中 OR 清科 OR 创投协会 OR 海创园 OR 浙商 峰会 OR 论坛 when:60d"
    ],
    {
      errLabel: "VcIndustry",
      sourcePrefix: "创投产融",
      summaryLabel: "杭州创投/园区产融对接活动资讯",
      defaultDistrict: "上城区",
      defaultVenue: "杭州（详见原文）",
      leadStatus: "创投/产融线索",
      eventStatus: "创投/产融活动",
      tags: ["创投", "投融资路演", "产融对接"]
    },
    errors
  );
}

const NICHE_CULTURE_NOISE_RE = /演唱会|音乐会|话剧|脱口秀|相声|儿童剧|交响乐|歌舞剧|巡回演出|专场演出/;
const BONJOUR_RECAP_OR_INTRO_RE = /今天参加了|昨天参加了|去参加了|整体体验下来|发个自我介绍|初二学生|初中学校|高中生|求职自荐/;

function extractJsStringLiteral(src, startQuoteIdx) {
  let i = startQuoteIdx + 1;
  let out = "";
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      const next = src[i + 1];
      if (next === "n") out += "\n";
      else if (next === "r") out += "\r";
      else if (next === "t") out += "\t";
      else if (next === "x") {
        out += String.fromCharCode(parseInt(src.slice(i + 2, i + 4), 16));
        i += 2;
      } else if (next === "u") {
        out += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
        i += 4;
      } else {
        out += next || "";
      }
      i += 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    i++;
  }
  return out;
}

function parseBonjourCategoryHtml(html) {
  const posts = [];
  const re = /_id:"([a-f0-9]{24})",resource_type:"post"/g;
  const seen = new Set();
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    // Stop slice at next post boundary to avoid bleeding create_time/profile from next post
    const rest = html.slice(m.index, m.index + 8000);
    const nextPostIdx = rest.indexOf(',resource_type:"post"', 40);
    const slice = nextPostIdx !== -1 ? rest.slice(0, nextPostIdx) : rest;

    const contentIdx = slice.indexOf('content:"');
    const content = contentIdx !== -1 ? extractJsStringLiteral(slice, contentIdx + 8) : "";
    const imgM = slice.match(/images:\$R\[\d+\]=\["(https:\/\/cdn\.bonjour\.bio\/[^"]+)"/);
    const createdM = slice.match(/create_time:"(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2})?)"/);
    const profileNameM = slice.match(/profile:\$R\[\d+\]=\{[^}]*name:"([^"]{1,60})"/);
    posts.push({
      id,
      url: `https://bonjour.bio/posts/${id}`,
      content: content.trim(),
      coverUrl: imgM ? imgM[1] : "",
      createdAt: createdM ? createdM[1] : null,
      author: profileNameM ? profileNameM[1] : "Bonjour! 社区"
    });
  }
  return posts;
}

export async function fetchBonjourDirect(cfg = {}, errors = []) {
  if (cfg?.bonjourDirect === false) return [];
  const categories = Array.isArray(cfg?.bonjourCategories) && cfg.bonjourCategories.length > 0
    ? cfg.bonjourCategories
    : ["event", "hackathon", "coffeeChat"];
  const maxAgeDays = cfg?.bonjourMaxAgeDays ?? 60;

  const catLabels = {
    event: { name: "Bonjour! · 推荐好活动", tag: "活动推荐", status: "Bonjour 活动线索" },
    hackathon: { name: "Bonjour! · Hackathon 组队", tag: "黑客松", status: "Bonjour 组队线索" },
    coffeeChat: { name: "Bonjour! · Coffee Chat", tag: "Coffee Chat", status: "Bonjour 约聊线索" }
  };

  const out = [];
  const seen = new Set();
  for (const slug of categories) {
    const pageUrl = `https://bonjour.bio/community/category/${encodeURIComponent(slug)}`;
    const res = await fetchText(pageUrl, { timeoutMs: 14000, retries: 1 });
    if (!res.ok) {
      errors.push(`Bonjour (${slug}): HTTP ${res.status}`);
      continue;
    }
    const posts = parseBonjourCategoryHtml(res.text);
    const meta = catLabels[slug] || { name: `Bonjour! · ${slug}`, tag: slug, status: "Bonjour 社区线索" };

    for (const p of posts) {
      if (!p.content || p.content.length < 12 || seen.has(p.id)) continue;
      if (PAST_RECAP_RE.test(p.content) || FETCH_NOISE_RE.test(p.content) || BONJOUR_RECAP_OR_INTRO_RE.test(p.content)) {
        continue;
      }
      if (!isHangzhouRelated(p.content)) continue;
      if (slug !== "coffeeChat" && slug !== "hackathon" && !isBroadTargetEvent(p.content)) continue;
      const pubDate = toIsoDate(p.createdAt);
      if (!isRecentPubDate(pubDate, maxAgeDays)) continue;

      seen.add(p.id);
      const firstLine = p.content
        .split(/\n/)
        .map((s) => s.replace(/https?:\/\/\S+/g, "").trim())
        .find((s) => s.length >= 6) || p.content.replace(/\s+/g, " ").trim();
      const title = firstLine.slice(0, 88);
      const eventDate = extractEventDate(p.content, pubDate);
      const isLead = !eventDate;
      const district = detectDistrict(p.content);
      const normalized = normalizeEvent({
        id: `bonjour-${p.id}`,
        title,
        summary: p.content.replace(/\s+/g, " ").slice(0, 240),
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: pubDate,
        venue: district !== "杭州市区" ? `杭州 · ${district}（详见 Bonjour! 原帖）` : "杭州（详见 Bonjour! 原帖）",
        district,
        feeText: /免费|我请客|公益/.test(p.content) ? "免费" : /AA|饮品/.test(p.content) ? "AA/饮品" : "待确认",
        organizer: p.author || "Bonjour! 社区",
        coverUrl: p.coverUrl,
        url: p.url,
        sourceId: "extra-platforms",
        sourceName: meta.name,
        channel: "niche",
        contentType: isLead ? "lead" : "event",
        trustLevel: "lead",
        registrationStatus: meta.status,
        tags: ["Bonjour", meta.tag, slug === "coffeeChat" ? "CoffeeChat" : "青年共创"]
      });
      out.push({ ...normalized, sourceChannel: "niche", isLead });
    }
  }
  return out;
}

async function fetchNicheCommunities(cfg, errors) {
  if (cfg?.enabled === false) return [];
  const out = [];
  const seen = new Set();

  // 0. Bonjour! direct SSR category scraper (event / hackathon / coffeeChat)
  const bonjourItems = await fetchBonjourDirect(cfg, errors);
  for (const it of bonjourItems) {
    if (!seen.has(it.title)) {
      seen.add(it.title);
      out.push(it);
    }
  }

  // 1. Eleduck (电鸭社区) public posts JSON API
  if (cfg?.eleduckApiUrl !== false) {
    const eleUrl = cfg?.eleduckApiUrl || "https://svc.eleduck.com/api/v1/posts?page=1";
    const res = await fetchJson(eleUrl, { timeoutMs: 12000, retries: 1 });
    if (res.ok && Array.isArray(res.data?.posts)) {
      for (const p of res.data.posts) {
        const title = decodeHtml(p.title || "").trim();
        const summary = stripTags(p.summary || p.content || "").slice(0, 240);
        const hay = `${title} ${summary}`;
        if (!title || seen.has(title) || PAST_RECAP_RE.test(title) || FETCH_NOISE_RE.test(hay)) continue;
        if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(title, summary)) continue;
        seen.add(title);
        const pubDate = toIsoDate(p.published_at || p.created_at);
        const eventDate = extractEventDate(hay, pubDate);
        const isLead = !eventDate;
        const url = p.id ? `https://eleduck.com/posts/${p.id}` : "https://eleduck.com/";
        const normalized = normalizeEvent({
          id: p.id ? `eleduck-${p.id}` : undefined,
          title: title.slice(0, 110),
          summary: summary || `电鸭社区杭州远程与独立开发者线下交流线索。`,
          date: eventDate,
          dateConfirmed: Boolean(eventDate),
          publishedAt: pubDate,
          venue: "杭州（详见电鸭原帖）",
          district: detectDistrict(hay),
          feeText: /免费/.test(hay) ? "免费" : /AA|饮品/.test(hay) ? "AA/饮品" : "待确认",
          organizer: p.user?.nickname || "电鸭社区 · 杭州",
          url,
          sourceId: "extra-platforms",
          sourceName: "电鸭社区 · 杭州",
          channel: "niche",
          contentType: isLead ? "lead" : "event",
          trustLevel: "lead",
          registrationStatus: isLead ? "电鸭社区线索" : "电鸭线下活动",
          tags: ["电鸭社区", "远程办公", "独立开发"]
        });
        out.push({ ...normalized, sourceChannel: "niche", isLead });
      }
    } else if (!res.ok) {
      errors.push(`Eleduck: HTTP ${res.status}`);
    }
  }

  // 2. V2EX Hangzhou node topics JSON API (fallback away from global latest.json which had 0 Hangzhou hits)
  if (cfg?.v2exApiUrl !== false) {
    const defaultHzV2exUrl = "https://www.v2ex.com/api/topics/show.json?node_name=hangzhou";
    const configuredV2Url = typeof cfg?.v2exApiUrl === "string" ? cfg.v2exApiUrl.trim() : "";
    const v2Url =
      !configuredV2Url || /topics\/latest\.json/i.test(configuredV2Url)
        ? defaultHzV2exUrl
        : configuredV2Url;
    const isHzNode = /node_name=hangzhou/i.test(v2Url);
    const res = await fetchJson(v2Url, { timeoutMs: 12000, retries: 1 });
    if (res.ok && Array.isArray(res.data)) {
      for (const t of res.data) {
        const title = decodeHtml(t.title || "").trim();
        const content = stripTags(t.content || "").slice(0, 240);
        const hay = `${title} ${content}`;
        if (!title || seen.has(title) || PAST_RECAP_RE.test(title) || FETCH_NOISE_RE.test(hay)) continue;
        const hzOk = isHzNode || t.node?.name === "hangzhou" || isHangzhouRelated(hay);
        if (!hzOk || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(title, content)) continue;
        seen.add(title);
        const pubDate = unixSecToIsoDate(t.created);
        const eventDate = extractEventDate(hay, pubDate);
        const isLead = !eventDate;
        const normalized = normalizeEvent({
          id: t.id ? `v2ex-${t.id}` : undefined,
          title: title.slice(0, 110),
          summary: content || `V2EX 杭州开发者/独立产品线下聚会线索。`,
          date: eventDate,
          dateConfirmed: Boolean(eventDate),
          publishedAt: pubDate,
          venue: "杭州（详见 V2EX 原帖）",
          district: detectDistrict(hay),
          feeText: /免费/.test(hay) ? "免费" : /AA|饮品/.test(hay) ? "AA/饮品" : "待确认",
          organizer: t.member?.username ? `V2EX @${t.member.username}` : "V2EX · 杭州",
          url: t.url || `https://www.v2ex.com/t/${t.id}`,
          sourceId: "extra-platforms",
          sourceName: "V2EX · 杭州",
          channel: "niche",
          contentType: isLead ? "lead" : "event",
          trustLevel: "lead",
          registrationStatus: isLead ? "V2EX 社区线索" : "V2EX 线下活动",
          tags: ["V2EX", "独立开发", "极客"]
        });
        out.push({ ...normalized, sourceChannel: "niche", isLead });
      }
    } else if (!res.ok) {
      errors.push(`V2EX: HTTP ${res.status}`);
    }
  }

  // 3. Curated niche youth-creator / hackathon / art-tech salon RSS queries
  const rssEntries = Array.isArray(cfg?.rssQueries) && cfg.rssQueries.length > 0
    ? cfg.rssQueries
    : [
        {
          label: "Bonjour! 社区",
          tags: ["Bonjour", "年轻创作者", "共创"],
          q: "Bonjour 社区 杭州 活动 OR 良渚 OR 共创 OR AI when:60d"
        },
        {
          label: "DoraHacks · AdventureX",
          tags: ["黑客松", "AdventureX", "DoraHacks"],
          q: "AdventureX 杭州 OR DoraHacks 杭州 黑客松 OR Demo Day when:60d"
        },
        {
          label: "天目里·大屋顶·良渚",
          tags: ["天目里", "大屋顶", "良渚"],
          q: "杭州 (天目里 OR 大屋顶 OR 良渚) (沙龙 OR 工作坊 OR 分享会 OR 展览 OR 活动) when:45d"
        },
        {
          label: "豆瓣同城 · 杭州",
          tags: ["豆瓣同城", "青年沙龙", "杭州"],
          q: "site:douban.com/event 杭州 AI OR 科技 OR 创业 OR 设计 OR 沙龙 when:60d"
        }
      ];

  for (const entry of rssEntries) {
    const q = typeof entry === "string" ? entry : entry?.q;
    const label = typeof entry === "string" ? "青年创作者社区" : entry?.label || "青年创作者社区";
    const entryTags = typeof entry === "string" ? ["青年共创"] : entry?.tags || ["青年共创"];
    if (!q) continue;

    const res = await fetchGoogleNewsRss(q, 18000);
    if (!res.ok) {
      errors.push(`NicheRSS "${label}": HTTP ${res.status}`);
      continue;
    }
    for (const it of parseRssXmlItems(res.text)) {
      const key = it.title.toLowerCase().replace(/[\s\-_|｜·•:：,，.。!！?？()（）【】[\]「」]/g, "").slice(0, 30);
      if (!key || seen.has(key) || /\uFFFD/.test(it.title)) continue;
      const hay = `${it.title} ${it.desc}`;
      if (PAST_RECAP_RE.test(it.title) || FETCH_NOISE_RE.test(hay) || NICHE_CULTURE_NOISE_RE.test(hay)) continue;
      if (!isHangzhouRelated(hay) || !BROAD_EVENT_SIGNAL_RE.test(hay) || !isBroadTargetEvent(it.title, it.desc)) continue;
      if (!isRecentPubDate(it.pubDate, 45)) continue;

      seen.add(key);
      const eventDate = extractEventDate(hay, it.pubDate);
      const isLead = !eventDate;
      const normalized = normalizeEvent({
        title: it.title.slice(0, 110),
        summary: it.desc || `来自「${label}」的杭州青年创作者/独立开发者线下活动资讯。`,
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt: it.pubDate,
        venue: "杭州（详见原文）",
        district: detectDistrict(hay),
        feeText: /免费|公益/.test(hay) ? "免费" : /AA|饮品/.test(hay) ? "AA/饮品" : "待确认",
        organizer: it.media || label,
        url: it.link,
        sourceId: "extra-platforms",
        sourceName: `${label} · ${it.media || "资讯"}`,
        channel: "niche",
        contentType: isLead ? "lead" : "event",
        trustLevel: isLead ? "lead" : "official",
        registrationStatus: isLead ? "青年社区线索" : "青年社区活动",
        tags: [...new Set([...entryTags, "杭州"])]
      });
      out.push({ ...normalized, sourceChannel: "niche", isLead });
    }
  }

  return out;
}

export async function fetchExtraPlatforms(config = {}) {
  if (config && config.enabled === false) {
    return {
      source: "extra-platforms",
      items: [],
      events: [],
      errors: [],
      stats: { skipped: true, fetched: 0, byPlatform: {}, errors: [] }
    };
  }

  const errors = [];
  const [
    juejinItems,
    eventbriteItems,
    mediaRssItems,
    expoLabsItems,
    jikeItems,
    embodiedHardwareItems,
    vcIndustryItems,
    nicheCommunitiesItems
  ] = await Promise.all([
    crawlJuejin(config.juejin, errors),
    crawlEventbrite(config.eventbrite, errors),
    crawlMediaRss(config.mediaRss, errors),
    crawlExpoAndLabs(config.expoAndLabs, errors),
    fetchJike(config.jike, errors),
    fetchEmbodiedHardware(config.embodiedHardware, errors),
    fetchVcIndustry(config.vcIndustry, errors),
    fetchNicheCommunities(config.nicheCommunities, errors)
  ]);

  const byPlatform = {
    juejin: juejinItems.length,
    eventbrite: eventbriteItems.length,
    mediaRss: mediaRssItems.length,
    expoAndLabs: expoLabsItems.length,
    jike: jikeItems.length,
    embodiedHardware: embodiedHardwareItems.length,
    vcIndustry: vcIndustryItems.length,
    nicheCommunities: nicheCommunitiesItems.length
  };

  const combined = [
    ...juejinItems,
    ...eventbriteItems,
    ...mediaRssItems,
    ...expoLabsItems,
    ...jikeItems,
    ...embodiedHardwareItems,
    ...vcIndustryItems,
    ...nicheCommunitiesItems
  ];
  const maxItems = config?.maxItems ?? 80;
  const finalItems = combined.slice(0, maxItems);

  return {
    source: "extra-platforms",
    items: finalItems,
    events: finalItems,
    errors,
    stats: {
      fetched: finalItems.length,
      byPlatform,
      errors
    }
  };
}
