import { fetchText, mapPool } from "../lib/http.mjs";
import { decodeHtml, stripTags, normalizeEvent, toIsoDate } from "../lib/normalize.mjs";
import { getBeijingTodayStr } from "../lib/leads.mjs";

const DEFAULT_CATEGORIES = ["future-salon", "future-party"];

// Strictly reject low-relevance / non-youth-business / entertainment / wellness / dating noise
const REJECT_RE =
  /相亲|单身|脱单|交友联谊|婚恋|找对象|恋爱|约会|情感咨询|情感修复|心理疗愈|心理工作坊|心理咨询|心理疏导|家庭关系|萨提亚|亲密关系|原生家庭|疗愈|正念|冥想|颂钵|芳香疗法|瑜伽|普拉提|塔罗|占卜|玄学|星座|风水|灵修|儿童|亲子|少儿|宝宝|绘本|家长|家庭教育|育儿|演唱会|音乐节|Livehouse|live\s*house|酒吧|蹦迪|夜店|电音|派对狂欢|酒局|KTV|唱K|桌游|剧本杀|狼人杀|麻将|德州|三国杀|阿瓦隆|密室|宠物|猫狗|撸猫|市集|地摊|摆摊|相声|脱口秀|开放麦|喜剧|二人转|徒步|登山|爬山|露营|骑行|旅行|远行|旅游|拼团|寻迹|打卡|招商加盟|代理招募|医美|养生|中老年|老年大学|保险沙龙|理财推介|房地产|相亲局/i;

// Keep curated salons, reading/thinking groups, design/culture/creative, podcast, startup & business meetups
const KEEP_RE =
  /读书|书店|新书|共读|思辨|哲学|文学|社科|历史|心理学书|书评|写作|独立出版|zine|沙龙|分享会|对谈|讲座|论坛|圆桌|播客|podcast|文化交流|跨界|设计|建筑|艺术|电影|观影|影像|纪录片|摄影|策展|展览|独立创作|创作者|主理人|创业|商业|品牌|增长|出海|跨境|AI|人工智能|科技|互联网|产品|开发者|编程|开源|黑客松|路演|投融资|私董|闭门|自由职业|超级个体|OPC/i;

const PLATFORM_ORG_RE = /^(?:豆瓣|豆瓣同城|douban|活动行|未知|待定|暂无)$/i;

function parseDoubanList(html = "", categorySlug = "") {
  const events = [];
  const blocks = html.split(/<li\b[^>]*class=["'][^"']*list-entry[^"']*["'][^>]*>/i).slice(1);

  for (const rawBlock of blocks) {
    // Only parse actual Event microdata entries (skip sidebar host cards)
    if (!/itemprop=["']summary["']/i.test(rawBlock)) continue;
    const endIdx = rawBlock.indexOf("</li>\n  <li") > 0 ? rawBlock.indexOf("</li>\n  <li") : rawBlock.length;
    const block = rawBlock.slice(0, Math.min(endIdx, 4000));

    const urlMatch = block.match(/href=["'](https:\/\/www\.douban\.com\/event\/(\d+)\/?)["']/i);
    if (!urlMatch) continue;
    const url = urlMatch[1];
    const eventId = urlMatch[2];

    const titleMatch = block.match(/<span[^>]*itemprop=["']summary["'][^>]*>([\s\S]*?)<\/span>/i);
    const title = titleMatch ? stripTags(titleMatch[1]).trim() : "";
    if (!title) continue;

    const imgMatch =
      block.match(/data-lazy=["'](https?:\/\/[^"']+)["']/i) ||
      block.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*itemprop=["']photo["']/i);
    const coverUrl = imgMatch && !/blank\.gif/i.test(imgMatch[1]) ? decodeHtml(imgMatch[1]) : "";

    const startDtMatch = block.match(/itemprop=["']startDate["'][^>]*datetime=["']([^"']+)["']/i);
    const endDtMatch = block.match(/itemprop=["']endDate["'][^>]*datetime=["']([^"']+)["']/i);
    const startRaw = startDtMatch ? startDtMatch[1].trim() : "";
    const endRaw = endDtMatch ? endDtMatch[1].trim() : "";

    const date = toIsoDate(startRaw);
    const endDate = toIsoDate(endRaw) || date;

    // Extract clean clock time from microdata startDate/endDate or readable event-time text
    const startClock = (startRaw.match(/T(\d{2}:\d{2})/) || [])[1] || "";
    const endClock = (endRaw.match(/T(\d{2}:\d{2})/) || [])[1] || "";
    let timeText = "";
    let timeKnown = false;
    let startAt = null;
    if (startClock && startClock !== "00:00") {
      timeText = endClock && endClock !== "00:00" ? `${startClock}-${endClock}` : startClock;
      timeKnown = true;
      if (date) startAt = `${date}T${startClock}:00+08:00`;
    } else {
      const liTime = block.match(/<li[^>]*class=["']event-time["'][^>]*>([\s\S]*?)<\/li>/i);
      const t = liTime ? stripTags(liTime[1]).replace(/^时间[:：]\s*/, "").trim() : "";
      const cm = t.match(/(\d{1,2}:\d{2})\s*[-–~]\s*(\d{1,2}:\d{2})/) || t.match(/(\d{1,2}:\d{2})/);
      if (cm) {
        timeText = cm[2] ? `${cm[1]}-${cm[2]}` : cm[1];
        timeKnown = true;
        if (date) startAt = `${date}T${cm[1].padStart(5, "0")}:00+08:00`;
      }
    }

    const locMatch = block.match(/<meta[^>]*itemprop=["']location["'][^>]*content=["']([^"']+)["']/i);
    const venue = locMatch ? decodeHtml(locMatch[1]).replace(/^杭州\s+/, "").trim() : "";

    const feeBlock = block.match(/<li[^>]*class=["']fee["'][^>]*>([\s\S]*?)<\/li>/i);
    const feeText = feeBlock ? stripTags(feeBlock[1]).replace(/^费用[:：]\s*/, "").trim() || "待确认" : "待确认";

    events.push({
      id: `douban-hz-${eventId}`,
      title,
      date,
      endDate,
      timeText,
      timeKnown,
      startAt,
      venue,
      feeText,
      coverUrl,
      url,
      categorySlug
    });
  }

  return events;
}

function isCuratedYouthEvent(ev) {
  const hay = `${ev.title || ""} ${ev.venue || ""}`;
  if (REJECT_RE.test(hay)) return false;
  return KEEP_RE.test(hay);
}

function extractDoubanOrganizer(descText = "", html = "") {
  const fromDesc = descText.match(/(?:主办方|主办单位|联合主办|发起方|主办)[:：]\s*([^\n。；;|]{2,48})/);
  if (fromDesc) {
    const cleaned = fromDesc[1]
      .replace(/\s*(?:协办|承办|支持|合作|指导|参与方式|报名|时间|地点)[:：].*$/, "")
      .trim();
    if (cleaned.length >= 2 && !PLATFORM_ORG_RE.test(cleaned)) {
      return cleaned.slice(0, 48);
    }
  }

  // Fallback to explicit Douban host link inside the main event info (NOT sidebar!)
  const hostSection = html.match(/<span[^>]*class=["']pl["'][^>]*>\s*主办方[^<]*<\/span>([\s\S]{0,400})<\/(?:li|div)>/i);
  if (hostSection) {
    const linkM = hostSection[1].match(/<a[^>]*>([\s\S]*?)<\/a>/i);
    const rawName = linkM ? stripTags(linkM[1]) : stripTags(hostSection[1]);
    const name = rawName
      .replace(/\s*\d+\s*人(?:感兴趣|要参加|关注).*$/, "")
      .replace(/^[:：\s]+/, "")
      .trim();
    if (name.length >= 2 && name.length <= 40 && !PLATFORM_ORG_RE.test(name)) {
      return name;
    }
  }

  return "主办方待核实";
}

function extractDoubanSummary(descHtml = "") {
  if (!descHtml) return "";
  const text = decodeHtml(
    descHtml
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<div[^>]*class=["']left["'][^>]*>[\s\S]*?<\/div>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 220);
}

async function enrichDoubanDetail(ev) {
  await new Promise((r) => setTimeout(r, 350));
  const res = await fetchText(ev.url, { timeoutMs: 12000, retries: 1 });
  if (!res.ok) {
    return { ev: { ...ev, organizer: "主办方待核实", summary: ev.summary || "" }, error: `douban ${ev.id}: HTTP ${res.status}` };
  }
  const html = res.text;
  const edescMatch =
    html.match(/<div[^>]*id=["']edesc_s["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i) ||
    html.match(/<div[^>]*id=["']edesc_s["'][^>]*>([\s\S]*?)<\/div>/i);
  const descHtml = edescMatch ? edescMatch[1] : "";
  const descTextWithLines = decodeHtml(
    descHtml
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  );
  const organizer = extractDoubanOrganizer(descTextWithLines, html);
  const summary = extractDoubanSummary(descHtml);

  // Re-check reject filter against full description too (in case title hid a therapy/dating pitch)
  if (REJECT_RE.test(summary)) {
    return { ev: null, error: null };
  }

  return {
    ev: {
      ...ev,
      organizer: PLATFORM_ORG_RE.test(organizer) ? "主办方待核实" : organizer,
      summary
    },
    error: null
  };
}

export async function crawlDoubanHz(cfg = {}) {
  if (cfg?.enabled === false) {
    return { source: "douban-hz", events: [], stats: { scanned: 0, fetched: 0, disabled: true, errors: [] } };
  }

  const categories = Array.isArray(cfg?.categories) && cfg.categories.length > 0
    ? cfg.categories
    : DEFAULT_CATEGORIES;
  const maxDetails = cfg?.maxDetailFetch || 16;
  const todayStr = getBeijingTodayStr();
  const minCutoff = new Date(new Date(`${todayStr}T00:00:00+08:00`).getTime() - 2 * 86400000)
    .toISOString()
    .slice(0, 10);

  const errors = [];
  const byId = new Map();
  let scanned = 0;

  for (const slug of categories) {
    const url = `https://www.douban.com/location/hangzhou/events/${encodeURIComponent(slug)}`;
    const res = await fetchText(url, { timeoutMs: 15000, retries: 1 });
    if (!res.ok) {
      errors.push(`douban-hz(${slug}): HTTP ${res.status} ${res.error || ""}`.trim());
      continue;
    }
    const items = parseDoubanList(res.text, slug);
    scanned += items.length;
    for (const it of items) {
      if (!byId.has(it.id)) byId.set(it.id, it);
    }
  }

  // Filter future/recent & curated youth events before hitting detail pages
  const filtered = [...byId.values()].filter((it) => {
    if (!it.date) return false;
    const endStr = it.endDate || it.date;
    if (endStr < minCutoff) return false;
    return isCuratedYouthEvent(it);
  });

  const toEnrich = filtered.slice(0, maxDetails);
  const detailResults = await mapPool(toEnrich, 2, enrichDoubanDetail);

  const events = [];
  for (const r of detailResults) {
    if (r.error) errors.push(r.error);
    if (!r.ev) continue;
    events.push(
      normalizeEvent({
        id: r.ev.id,
        title: r.ev.title,
        summary: r.ev.summary || `${r.ev.title}，杭州线下青年交流活动。`,
        date: r.ev.date,
        endDate: r.ev.endDate || r.ev.date,
        timeText: r.ev.timeText,
        timeKnown: r.ev.timeKnown,
        startAt: r.ev.startAt,
        city: "杭州",
        venue: r.ev.venue || "杭州（详见豆瓣活动页）",
        mode: "线下",
        feeText: r.ev.feeText,
        registrationStatus: "报名开放",
        organizer: r.ev.organizer || "主办方待核实",
        coverUrl: r.ev.coverUrl,
        url: r.ev.url,
        sourceId: "douban-hz",
        sourceName: "豆瓣同城 · 杭州",
        channel: "official",
        trustLevel: "official",
        tags: ["青年沙龙", "文化交流", "跨界分享", "杭州"]
      })
    );
  }

  return {
    source: "douban-hz",
    events,
    stats: {
      scanned,
      fetched: events.length,
      errors
    }
  };
}
