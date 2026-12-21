import { decodeHtml, detectDistrict, detectHubZone, toIsoDate } from "./normalize.mjs";
import { isSocialChatterNoise } from "../sources/_filters.mjs";

export const SOCIAL_CHANNELS = new Set(["x", "xiaohongshu", "wechat"]);

export function getBeijingTodayStr() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isValidIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function isSocialChannelItem(item = {}) {
  const channel = String(item.channel || "").toLowerCase();
  const sourceId = String(item.sourceId || "").toLowerCase();
  const url = String(item.url || "").toLowerCase();
  if (SOCIAL_CHANNELS.has(channel) || SOCIAL_CHANNELS.has(sourceId)) return true;
  if (/x\.com|twitter\.com|xiaohongshu\.com|xhslink\.com|mp\.weixin\.qq\.com/.test(url)) return true;
  return false;
}

/**
 * Strict source-based boundary between "event" (正式日程 / 近期回顾) and "lead" (社媒线索池):
 * - Past dated items (endDate || date < todayStr) -> "event" (for 近期回顾)
 * - Upcoming dated social items (x / xiaohongshu / wechat, or non-official news) -> "lead" (dated_social)
 * - Upcoming dated official / niche / manual / hubs items -> "event" (for 正式日程)
 * - Undated items -> "lead" (upcoming_lead / industry_news)
 */
export function classifyRecordBucket(item = {}, todayStr = getBeijingTodayStr()) {
  const hasDate = isValidIsoDate(item.date);
  const effectiveEndDate = isValidIsoDate(item.endDate) ? item.endDate : hasDate ? item.date : null;

  if (hasDate && effectiveEndDate < todayStr) {
    return "event";
  }

  if (hasDate && effectiveEndDate >= todayStr) {
    if (isSocialChannelItem(item)) return "lead";
    const channel = String(item.channel || "").toLowerCase();
    if (channel === "news" && item.trustLevel !== "official") return "lead";
    return "event";
  }

  return "lead";
}

const PLATFORM_META = {
  x: { key: "x", label: "X" },
  xiaohongshu: { key: "xiaohongshu", label: "小红书" },
  wechat: { key: "wechat", label: "公众号" },
  media: { key: "media", label: "科技媒体" },
  community: { key: "community", label: "本地社群" }
};

const MEDIA_HINT_RE =
  /36kr|36氪|量子位|极客公园|infoq|机器之心|虎嗅|钛媒体|澎湃|中国日报|新浪|腾讯新闻|网易新闻|搜狐|中华网|光明网|新华网|人民网|世界浙商网|凤凰网|国际金融报|潮新闻|霞光社|全网情报|直连\s*rss|媒体资讯|科技媒体/i;

const UPCOMING_OVERRIDE_RE =
  /开放报名|即日起.{0,6}报名|扫码报名|点击报名|报名通道|报名开启|免费报名|限\d+人|即将启幕|即将开启|即将举办|即将登陆|定档|招募|招人|招伙伴|找搭子|找合伙人|寻找.{0,8}伙伴|下个月|下周|本周末|本周[五六日天]|行前见面会|活动预告|诚邀|欢迎报名|欢迎参加|有没有想参加|coffee\s*chat|lu\.ma|luma\.com|call\s*for/i;

const CONCLUDED_PRESS_RE =
  /圆满落幕|顺利落幕|完美落幕|成功举办|顺利举办|圆满举办|顺利闭幕|圆满闭幕|完美收官|圆满收官|正式收官|已结束|结束了|活动回顾|精彩回顾|现场回顾|复盘总结|总结大会|正式揭牌|揭牌仪式|揭牌活动.{0,8}举行|挂牌成立|正式启用|正式开园|顺利召开|圆满召开|成功召开|在杭州召开|在杭州举行|在杭召开|在杭举行|在杭举办|在杭州举办|在(?:西湖|余杭|滨江|上城|拱墅|萧山|钱塘|临平|良渚)区?(?:.{0,8})?举行|首度落地.{0,12}举行|顺利启幕|在杭启幕|对接会举办|开业暨|亮相.{0,12}(?:大会|论坛|峰会|展会)|在杭共话|共话.{0,10}变革|落地启示|聚焦研学旅游/;

const PAST_SOCIAL_RECAP_RE =
  /^(?:去[了过]|参加[了过]|刚参加完|昨天去[了过]|周末去[了过]|打卡[了过]).{0,24}(?:活动|沙龙|峰会|大会|见面会|路演|聚会|线下)|纪念片|纪录片|活动花絮|现场花絮|回顾视频|精彩瞬间|结束了|一起见证的一天|实际到场超过|很开心[，,]也很感动|杭州场分享[:：]|(?:活动|现场|大会|沙龙|Meetup|峰会).{0,6}(?:回顾|复盘|实录|笔记|启示)/i;

const UPCOMING_LEAD_RE =
  /报名|预约|招募|招人|招伙伴|找搭子|找合伙人|寻找.{0,8}伙伴|约局|约聊|约咖啡|coffee\s*chat|小聚|线下局|线下活动|共创局|创业局|交流局|沙龙|工作坊|workshop|实战课|训练营|实战营|见面会|路演|黑客松|hackathon|meetup|demo\s*day|开放日|征集|邀约|诚邀|欢迎参加|有没有想参加|定档|即将|预告|行前|限\d+人|组队|call\s*for|rsvp|lu\.ma|luma\.com|线下AI学习|线下交流/i;

const INDUSTRY_NEWS_RE =
  /研报|报告|白皮书|行业分析|高盛|产业链|房地产|资本市场|上市|战略合作|签约|产业基地|基地落地|产业园|实验室成立|获批|政策|扶持|补贴|榜单|百强|指数|快讯|深度报道|洞察报告|博览会定档|科博会|大会四大主题|论道/;

const MEDIA_SUFFIX_RE =
  /\s*[-—|｜]\s*(?:中国日报网|新浪财经|腾讯新闻|网易新闻|搜狐|澎湃新闻|36氪|量子位|极客公园|中华网|光明网|新华网|人民网|世界浙商网|X|Twitter)\s*$/i;

const BOILERPLATE_SUMMARY_RE =
  /小红书主理人「[^」]*」发布的最新杭州线下活动\/约局线索[^。]*。?|来自「[^」]*」的最新活动情报[^。]*。?|公众号\/社群发布的杭州\s*AI\s*活动通知[^。]*。?|点击直达[^。]*。?|点击原文[^。]*。?/g;

const LEADING_EMOJI_RE = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s•·\-—|｜:：!！]+/gu;
const TRAILING_EMOJI_RE = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]+$/gu;
const CHATTER_PREFIX_RE =
  /^(?:RT\s+@[a-zA-Z0-9_]+[:：\s]*|转发[:：\s]*|转自[:：\s]*|全体起立[！!\s]*|终于也是要线下了[！!\s]*|真诚帮朋友\s*@\S+\s*推一把(?:他第一次办的)?[！!\s]*|(?:家人们|宝子们|姐妹们|兄弟们|快看|问一下|顺便问下)[，,！!：:\s]+)/i;

export function detectLeadPlatform(item = {}) {
  const channel = String(item.channel || "").toLowerCase();
  const sourceId = String(item.sourceId || "").toLowerCase();
  const sourceName = String(item.sourceName || "");
  const url = String(item.url || "").toLowerCase();

  if (channel === "x" || sourceId === "x" || /x\.com|twitter\.com/.test(url) || /^x\s*·/i.test(sourceName)) {
    return PLATFORM_META.x;
  }
  if (
    channel === "xiaohongshu" ||
    sourceId === "xiaohongshu" ||
    /xiaohongshu\.com|xhslink\.com/.test(url) ||
    /小红书/.test(sourceName)
  ) {
    return PLATFORM_META.xiaohongshu;
  }
  if (
    channel === "wechat" ||
    sourceId === "wechat" ||
    /mp\.weixin\.qq\.com/.test(url) ||
    /公众号/.test(sourceName)
  ) {
    return PLATFORM_META.wechat;
  }
  if (channel === "news" || sourceId === "news" || MEDIA_HINT_RE.test(`${sourceName} ${url}`)) {
    return PLATFORM_META.media;
  }
  return PLATFORM_META.community;
}

export function isConcludedNewsLead(item = {}) {
  // Dated events and dated_social items are never filtered by undated concluded-news rules
  if (isValidIsoDate(item.date)) return false;

  const title = decodeHtml(item.title || "");
  const cleanSummary = decodeHtml(item.summary || "").replace(BOILERPLATE_SUMMARY_RE, " ").trim();
  const reason = decodeHtml(item.recommendReason || "").trim();
  const combined = `${title} ${cleanSummary}`.trim();

  if (PAST_SOCIAL_RECAP_RE.test(title) || PAST_SOCIAL_RECAP_RE.test(cleanSummary)) return true;
  if (/(?:回顾|复盘|纪念片|已结束|实录)/.test(reason) && !UPCOMING_OVERRIDE_RE.test(title)) return true;
  if (UPCOMING_OVERRIDE_RE.test(combined)) return false;
  if (CONCLUDED_PRESS_RE.test(title)) return true;
  if (CONCLUDED_PRESS_RE.test(cleanSummary) && !UPCOMING_LEAD_RE.test(title)) return true;
  return false;
}

/**
 * Strict actionable Hangzhou offline event gate for leads:
 * - Drops pure social chatter / praise / past check-ins (no invite/registration signal)
 * - Drops concluded press releases & pure industry/park news without upcoming participation
 */
export function isNonActionableLead(item = {}, todayStr = getBeijingTodayStr()) {
  if (isSocialChatterNoise(item.title, item.summary)) return true;

  const hasDate = isValidIsoDate(item.date);
  const effectiveEndDate = isValidIsoDate(item.endDate) ? item.endDate : hasDate ? item.date : null;
  if (hasDate && effectiveEndDate >= todayStr && isSocialChannelItem(item)) {
    return false;
  }

  if (isConcludedNewsLead(item)) return true;
  const kind = classifyLeadKind(item);
  if (kind === "industry_news") return true;
  return false;
}

export function classifyLeadKind(item = {}, platformKey = null) {
  const pKey = platformKey || detectLeadPlatform(item).key;
  const title = decodeHtml(item.title || "");
  const cleanSummary = decodeHtml(item.summary || "").replace(BOILERPLATE_SUMMARY_RE, " ").trim();
  const hay = `${title} ${cleanSummary} ${(item.tags || []).join(" ")}`;

  if (item.isCoffeeChat) return "upcoming_lead";

  const hasUpcoming = UPCOMING_LEAD_RE.test(hay);
  const hasIndustryNews = INDUSTRY_NEWS_RE.test(hay);

  if (pKey === "media") {
    if (UPCOMING_OVERRIDE_RE.test(hay)) return "upcoming_lead";
    return "industry_news";
  }

  if (hasIndustryNews && !UPCOMING_OVERRIDE_RE.test(hay)) {
    return "industry_news";
  }

  if (hasUpcoming) {
    return "upcoming_lead";
  }

  if (pKey === "community" && /新闻|报道|发布|公告|揭牌|成立|签约/.test(hay)) {
    return "industry_news";
  }

  return pKey === "xiaohongshu" ? "upcoming_lead" : "industry_news";
}

export function cleanLeadTitle(rawTitle = "") {
  let t = decodeHtml(rawTitle || "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!t) return "";

  // Strip leading noise emojis & chatter prefixes repeatedly in case they are stacked
  for (let i = 0; i < 3; i++) {
    const prev = t;
    t = t.replace(LEADING_EMOJI_RE, "").replace(CHATTER_PREFIX_RE, "").trim();
    if (t === prev) break;
  }

  t = t
    .replace(MEDIA_SUFFIX_RE, "")
    .replace(TRAILING_EMOJI_RE, "")
    .replace(/\s*丨\s*/g, "｜")
    .replace(/(?<![a-zA-Z0-9])ai(?![a-zA-Z0-9])/gi, "AI")
    .replace(/coffee\s*chat/gi, "Coffee Chat")
    .replace(/\s+/g, " ")
    .trim();

  // Strip dangling inline @handles at the end of tweet-style titles
  t = t.replace(/(?:\s+@[a-zA-Z0-9_]+)+$/g, "").trim();

  // Handle long or brokenly truncated social excerpts
  const looksBrokenEnd =
    t.length >= 34 &&
    (/(?:会在|作为我的|等等|以及|并且|但是|因为|所以|关于|正在|通过|可以|或者|的|和|与|在|了)$/.test(t) ||
      /[a-zA-Z]{1,3}$/.test(t) && !/\b(?:AI|VC|PE|3D|VR|AR|XR|LLM|RAG|MCP|OPC|FDE|CES|GDG|CCF|CEO|CTO|SaaS|IoT|Web3|App|Lab|Bot)$/i.test(t));

  if (t.length > 54 || looksBrokenEnd) {
    const firstSentence = t.match(/^(.{12,52}?[。！？!])(?:\s|$)/);
    if (firstSentence) {
      t = firstSentence[1].replace(/[。]+$/, "").trim();
    } else if (t.length > 54) {
      const cut = t.slice(0, 52);
      const sepIdx = Math.max(
        cut.lastIndexOf("｜"),
        cut.lastIndexOf("|"),
        cut.lastIndexOf("！"),
        cut.lastIndexOf("？"),
        cut.lastIndexOf("。"),
        cut.lastIndexOf("，"),
        cut.lastIndexOf(" ")
      );
      t = (sepIdx >= 18 ? cut.slice(0, sepIdx) : cut).replace(/[，,、；;：:\s\-—|｜]+$/, "") + "…";
    } else if (looksBrokenEnd) {
      const sepIdx = Math.max(
        t.lastIndexOf("！"),
        t.lastIndexOf("？"),
        t.lastIndexOf("。"),
        t.lastIndexOf("｜"),
        t.lastIndexOf("|"),
        t.lastIndexOf("，"),
        t.lastIndexOf(" ")
      );
      if (sepIdx >= 14) {
        t = t.slice(0, sepIdx).replace(/[，,、；;：:\s\-—|｜]+$/, "");
      } else {
        t = t.replace(/(?:会在|作为我的|等等|的|和|与|在|了)$/, "").trim() + "…";
      }
    }
  }

  return t.replace(TRAILING_EMOJI_RE, "").trim();
}

export function extractTimeHint(item = {}) {
  if (item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
    return item.date;
  }

  const timeText = decodeHtml(item.timeText || "");
  const title = decodeHtml(item.title || "");
  const cleanSummary = decodeHtml(item.summary || "").replace(BOILERPLATE_SUMMARY_RE, " ").trim();
  const hay = `${timeText} ${title} ${cleanSummary}`;

  // 1. Explicit Chinese month + day (or range)
  const mdRange = hay.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号](?:\s*[-~至到]\s*(\d{1,2})\s*[日号])?/);
  if (mdRange) {
    const mo = Number(mdRange[1]);
    const da = Number(mdRange[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return mdRange[3] ? `${mo}月${da}-${mdRange[3]}日` : `${mo}月${da}日`;
    }
  }

  // 2. Month + 上/中/下旬
  const xun = hay.match(/(?:202\d年)?(\d{1,2})月([上中下]旬)/);
  if (xun) {
    const mo = Number(xun[1]);
    if (mo >= 1 && mo <= 12) return `${mo}月${xun[2]}`;
  }

  // 3. Year + Month or 定档/预计 X月
  const ym = hay.match(/(202\d)年(\d{1,2})月/);
  if (ym) {
    const mo = Number(ym[2]);
    if (mo >= 1 && mo <= 12) return `${ym[1]}年${mo}月`;
  }
  const scheduledMonth = hay.match(/(?:定档|预计|将于|拟于|计划)\s*(\d{1,2})月/);
  if (scheduledMonth) {
    const mo = Number(scheduledMonth[1]);
    if (mo >= 1 && mo <= 12) return `${mo}月`;
  }

  // 4. Relative timing words
  if (/本周末|这周末|本双休/.test(hay)) return "本周末";
  if (/下周末/.test(hay)) return "下周末";
  const thisWeekDay = hay.match(/(?:本周|这周)([一二三四五六日天])/);
  if (thisWeekDay) return `本周${thisWeekDay[1]}`;
  const nextWeekDay = hay.match(/下周([一二三四五六日天])?/);
  if (nextWeekDay) return nextWeekDay[1] ? `下周${nextWeekDay[1]}` : "下周";
  if (/下个月|下月/.test(hay)) return "下个月";
  if (/本月|这个月/.test(hay)) return "本月";
  const weekendDay = hay.match(/周([五六日天])|周末/);
  if (weekendDay) return weekendDay[0];

  // 5. Event-season / preview cues
  if (/CES\s*202\d\s*行前/i.test(hay)) return "CES 行前·近期";
  if (/圣诞/.test(hay)) return "圣诞前后";
  if (/跨年|元旦/.test(hay)) return "跨年前后";
  if (/近期|近日|即将|行前|倒计时/.test(hay)) return "近期";

  return "时间待核实";
}

function isGenericVenueText(venue = "") {
  const v = decodeHtml(venue || "").trim();
  if (!v) return true;
  if (/详见|见报名页|见原文|待定|未知|^杭州市?区?$|^杭州$|^杭州线下$/.test(v)) return true;
  if (/^杭州[（(].*[）)]$/.test(v)) return true;
  if (v.length > 26 && /举行|召开|举办|揭牌|开幕|启幕/.test(v)) return true;
  return false;
}

export function extractLocationHint(item = {}) {
  const venue = decodeHtml(item.venue || "").trim();
  const title = decodeHtml(item.title || "");
  const cleanSummary = decodeHtml(item.summary || "").replace(BOILERPLATE_SUMMARY_RE, " ").trim();
  const ctx = `${venue} ${title} ${cleanSummary} ${item.organizer || ""}`;

  const district =
    item.district && item.district !== "杭州市区" && item.district !== "线上"
      ? item.district
      : detectDistrict(ctx);
  const hubZone =
    item.hubZone && item.hubZone !== "其他片区"
      ? item.hubZone
      : detectHubZone(district, ctx);

  if (!isGenericVenueText(venue)) {
    const compactVenue = venue
      .replace(/^浙江省?杭州市?/, "")
      .replace(/^[·•\-—\s]+/, "")
      .trim();
    if (compactVenue.length >= 2) {
      return compactVenue.slice(0, 22);
    }
  }

  const hasDistrict = Boolean(district && district !== "杭州市区" && district !== "线上");
  const hasHub = Boolean(hubZone && hubZone !== "其他片区");

  if (hasDistrict && hasHub) {
    const shortDistrict = district.replace(/区$/, "");
    if (hubZone.includes(shortDistrict) || shortDistrict.includes(hubZone)) {
      return hubZone;
    }
    return `${shortDistrict}·${hubZone}`;
  }
  if (hasHub) return hubZone;
  if (hasDistrict) return district;

  return "杭州·地点待核实";
}

export function enrichLeadItem(item = {}, todayStr = getBeijingTodayStr()) {
  const platform = detectLeadPlatform(item);
  const hasDate = isValidIsoDate(item.date);
  const effectiveEndDate = isValidIsoDate(item.endDate) ? item.endDate : hasDate ? item.date : null;
  const isDatedSocial = hasDate && effectiveEndDate >= todayStr && isSocialChannelItem(item);

  const leadKind = isDatedSocial ? "dated_social" : classifyLeadKind(item, platform.key);
  const cleanTitle = cleanLeadTitle(item.title || "");
  const timeHint = extractTimeHint(item);
  const locationHint = extractLocationHint(item);
  const publishedAt = toIsoDate(item.publishedAt) || null;

  return {
    ...item,
    recordType: "lead",
    contentType: "lead",
    leadKind,
    platformKey: platform.key,
    platformLabel: platform.label,
    cleanTitle: cleanTitle || decodeHtml(item.title || ""),
    timeHint,
    locationHint,
    publishedAt
  };
}
