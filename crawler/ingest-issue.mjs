import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText } from "./lib/http.mjs";
import { fetchLumaBySlug } from "./sources/luma.mjs";
import { fetchTweetViaFxTwitter } from "./sources/x-twitter.mjs";
import { parseXhsNoteUrl } from "./sources/xiaohongshu.mjs";
import { parseWechatArticleUrl } from "./sources/wechat-mp.mjs";
import {
  CATEGORIES,
  HUB_ZONES,
  decodeHtml,
  detectCategory,
  detectChannel,
  detectDistrict,
  detectHubZone,
  extractEventDate,
  makeStableId,
  normalizeEvent,
  parseDateRangeFromTimeText,
  toIsoDate
} from "./lib/normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MANUAL_PATH = path.resolve(__dirname, "../data/manual-events.json");
const DEFAULT_LLM_BASE_URL = "https://api.deepseek.com/v1";
const DEFAULT_LLM_MODEL = "deepseek-chat";
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|avif)(?:[?#].*)?$/i;
const IMAGE_HOST_RE = /(?:user-images\.githubusercontent\.com|github\.com\/user-attachments\/assets\/|private-user-images\.githubusercontent\.com)/i;

const MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif"
};

function getBeijingTodayInfo() {
  const bjNow = new Date(Date.now() + 8 * 3600 * 1000);
  const iso = bjNow.toISOString().slice(0, 10);
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return { date: iso, weekday: weekdays[bjNow.getUTCDay()] || "" };
}

function cleanLinePrefix(line = "") {
  return String(line || "")
    .replace(/^[\s>*\-•·\u2022\u25AA\u25AB\u25B8]+/, "")
    .replace(/^(?:\[\s*[xX ]?\s*\]\s*)/, "")
    .replace(/\*\*/g, "")
    .replace(/^[📍🕒⏰🗓📅🏢🏠💰🎫👥🏷🔗📝✨🔥🎉📢📌]+\s*/u, "")
    .trim();
}

export function extractField(body = "", keys = []) {
  const lines = String(body || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = cleanLinePrefix(rawLine);
    if (!line) continue;
    for (const k of keys) {
      const m = line.match(new RegExp(`^${k}\\s*[:：]\\s*(.+)$`, "i"));
      if (m && m[1].trim()) return m[1].trim();
    }
  }
  return "";
}

export function extractImageUrlsFromText(text = "") {
  const s = String(text || "");
  const urls = [];
  const mdRe = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/gi;
  for (const m of s.matchAll(mdRe)) {
    urls.push(m[1].trim());
  }
  const imgRe = /<img\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
  for (const m of s.matchAll(imgRe)) {
    urls.push(decodeHtml(m[1].trim()));
  }
  return [...new Set(urls)];
}

export function stripImageMarkup(text = "") {
  return String(text || "")
    .replace(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/gi, " ")
    .replace(/<img\b[^>]*>/gi, " ");
}

export function isLikelyImageUrl(url = "") {
  if (!url) return false;
  return IMAGE_EXT_RE.test(url) || IMAGE_HOST_RE.test(url);
}

export function extractEventUrlFromText(text = "") {
  const cleaned = stripImageMarkup(text);
  const matches = cleaned.match(/https?:\/\/[^\s)>"'\]`，。；！？]+/gi) || [];
  for (const raw of matches) {
    const url = raw.replace(/[.,;!?)]+$/, "");
    if (isLikelyImageUrl(url)) continue;
    return url;
  }
  return "";
}

export function detectPlatformLabel(url = "") {
  if (!url) return "纯文本/海报";
  if (/lu\.ma\/|luma\.com\//i.test(url)) return "Luma";
  if (/mp\.weixin\.qq\.com/i.test(url)) return "公众号";
  if (/xiaohongshu\.com|xhslink\.com/i.test(url)) return "小红书";
  if (/(?:x\.com|twitter\.com)\//i.test(url)) return "X";
  if (/huodongxing\.com/i.test(url)) return "活动行";
  if (/lianpu\.com/i.test(url)) return "联谱";
  if (/cifnews\.com/i.test(url)) return "雨果跨境";
  if (/douban\.com/i.test(url)) return "豆瓣同城";
  if (/bagevent\.com/i.test(url)) return "百格活动";
  if (/10100\.com/i.test(url)) return "大数跨境";
  if (/baijing\.cn/i.test(url)) return "白鲸出海";
  if (/huodongjia\.com/i.test(url)) return "活动家";
  return "网页链接";
}

function normalizeTimeRange(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  const hmRange = s.match(/(\d{1,2})[:：](\d{2})\s*(?:[-–—~～至到])\s*(?:[上下晚午]午?|晚上)?\s*(\d{1,2})[:：](\d{2})/);
  if (hmRange) {
    const h1 = String(Number(hmRange[1])).padStart(2, "0");
    const m1 = hmRange[2];
    const h2 = String(Number(hmRange[3])).padStart(2, "0");
    const m2 = hmRange[4];
    return `${h1}:${m1}-${h2}:${m2}`;
  }
  const cnHourRange = s.match(/([早上下晚中]午|晚上|上午|下午)?\s*(\d{1,2})\s*点(?:\s*(\d{1,2})\s*分?|半)?\s*(?:[-–—~～至到])\s*([早上下晚中]午|晚上|上午|下午)?\s*(\d{1,2})\s*点(?:\s*(\d{1,2})\s*分?|半)?/);
  if (cnHourRange) {
    const to24 = (period, hRaw, mRaw, fullSeg) => {
      let h = Number(hRaw);
      const m = /半/.test(fullSeg) ? "30" : mRaw ? String(Number(mRaw)).padStart(2, "0") : "00";
      if ((/下午|晚上|晚/.test(period || "") && h < 12) || (period === "" && /下午|晚上/.test(cnHourRange[1] || "") && h < 12)) {
        h += 12;
      }
      if (h > 23) h = h % 24;
      return `${String(h).padStart(2, "0")}:${m}`;
    };
    const leftSeg = cnHourRange[0].split(/[-–—~～至到]/)[0] || "";
    const rightSeg = cnHourRange[0].split(/[-–—~～至到]/)[1] || "";
    return `${to24(cnHourRange[1] || "", cnHourRange[2], cnHourRange[3], leftSeg)}-${to24(cnHourRange[4] || "", cnHourRange[5], cnHourRange[6], rightSeg)}`;
  }
  const singleHm = s.match(/(\d{1,2})[:：](\d{2})/);
  if (singleHm) {
    return `${String(Number(singleHm[1])).padStart(2, "0")}:${singleHm[2]}`;
  }
  return "";
}

function extractFeeFromText(text = "") {
  const s = String(text || "");
  if (!s) return "";
  const labeled = extractField(s, ["费用", "票价", "门票", "报名费", "收费", "价格", "fee"]);
  if (labeled) return labeled.slice(0, 60);

  const aaPrice = s.match(/(?:AA\s*制?|AA\s*饮品|饮品自理|茶位费|场地费)[^，。；\n]{0,16}/i);
  if (aaPrice) return aaPrice[0].trim().slice(0, 40);

  const priceHit = s.match(
    /(?:早鸟票|门票|报名费|费用|票价|收费|人均|仅需|定价)?\s*[¥￥]?\s*(\d{1,5}(?:\.\d{1,2})?)\s*元(?!旦|年|月|日|\d)(?:\s*\/\s*人)?/i
  );
  if (priceHit) {
    const val = Number(priceHit[1]);
    if (Number.isFinite(val) && val === 0) return "免费";
    if (Number.isFinite(val) && val >= 1 && val <= 50000) {
      return priceHit[0].trim().replace(/^[:：\s]+/, "").slice(0, 40);
    }
  }

  const yuanSign = s.match(/[¥￥]\s*(\d{1,5}(?:\.\d{1,2})?)(?:\s*\/\s*人)?/);
  if (yuanSign) {
    const val = Number(yuanSign[1]);
    if (Number.isFinite(val) && val === 0) return "免费";
    if (Number.isFinite(val) && val >= 1 && val <= 50000) return `${yuanSign[0].trim()}`.slice(0, 30);
  }

  if (/免费参加|免费开放|免费报名|公益免费|0元参加|免费入场|free\s*entry|免费/i.test(s)) {
    return "免费";
  }
  return "";
}

function extractVenueFromText(text = "") {
  const labeled = extractField(text, ["地点", "地址", "场地", "场馆", "位置", "坐标", "venue", "location"]);
  if (labeled) return labeled.slice(0, 100);

  const lines = String(text || "").split(/\r?\n/).map(cleanLinePrefix).filter(Boolean);
  for (const line of lines) {
    if (line.length > 90) continue;
    const m = line.match(
      /((?:杭州[市]?\s*)?(?:良渚|余杭|未来科技城|未科|西湖|云谷|云栖|滨江|上城|钱江新城|钱江世纪城|拱墅|萧山|钱塘|临平|天目里|玉鸟集|大屋顶|梦想小镇|欧美金融城|EFC|奥体|紫金港|紫霞街|物联网街)[^，。！？；\n]{2,42}(?:大厦|中心|空间|咖啡馆?|咖啡厅|咖啡|小镇|园区|产业园|基地|酒店|展馆|报告厅|礼堂|会展中心|广场|书店|楼|层|室|号|屋顶|街区|公园))/i
    );
    if (m) return m[1].trim().slice(0, 80);
  }
  const atIn = String(text || "").match(/在\s*((?:良渚|未来科技城|未科|云谷|云栖|滨江|钱江新城|西湖|余杭|上城|拱墅|萧山|天目里|玉鸟集|大屋顶|梦想小镇|EFC)[^，。！？；\n]{2,32})/);
  if (atIn) {
    return atIn[1].replace(/(?:举办|办一场|开展|组织|举行|集合|见面).*$/, "").trim().slice(0, 80);
  }
  return "";
}

function extractTitleFromText(text = "") {
  const labeled = extractField(text, ["标题", "活动标题", "活动名称", "主题", "活动主题", "title"]);
  if (labeled) return labeled.slice(0, 100);

  const cleanedText = stripImageMarkup(text);
  const lines = cleanedText
    .split(/\r?\n/)
    .map(cleanLinePrefix)
    .filter((l) => l && !/^https?:\/\//i.test(l));

  const skipLineRe = /^(?:时间|日期|活动时间|地点|地址|场地|费用|票价|门票|报名费|主办方?|发起方?|承办方?|链接|报名链接|报名方式|适合人群|简介|备注|群公告|各位伙伴|大家好|哈喽|嗨|家人们|小伙伴们)[:：]?/i;
  for (const line of lines) {
    const stripped = line.replace(/https?:\/\/\S+/g, "").trim();
    if (!stripped || stripped.length < 4) continue;
    if (skipLineRe.test(stripped) && stripped.length < 40) continue;
    if (/^(?:各位|大家好|欢迎转发|接龙|扫码报名|点击报名)/.test(stripped) && lines.length > 1) continue;
    const bracketTitle = stripped.match(/^[【\[]([^】\]]{4,60})[】\]]\s*(.*)$/);
    if (bracketTitle) {
      const inner = bracketTitle[1].trim();
      const rest = bracketTitle[2].trim();
      if (/^(?:活动通知|通知|招募|报名|本周活动|活动预告|诚邀)$/.test(inner) && rest.length >= 4) {
        return rest.slice(0, 90);
      }
      return (rest && rest.length <= 24 ? `${inner} · ${rest}` : inner).slice(0, 90);
    }
    return stripped.slice(0, 90);
  }
  return "";
}

function extractSummaryFromText(text = "", title = "") {
  const labeled = extractField(text, ["简介", "活动简介", "内容", "详情", "亮点", "备注", "summary"]);
  if (labeled) return labeled.slice(0, 260);
  const cleaned = stripImageMarkup(text)
    .replace(/https?:\/\/\S+/gi, "")
    .split(/\r?\n/)
    .map(cleanLinePrefix)
    .filter((l) => l && l !== title && !/^(?:链接|报名链接)[:：]/i.test(l))
    .join("；")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 240);
}

/**
 * Mode B regex fallback extractor (works with zero LLM key and never throws).
 */
export function extractEventWithRegex(rawText = "", refDateStr = null) {
  const refDate = refDateStr || getBeijingTodayInfo().date;
  const text = stripImageMarkup(rawText || "").trim();
  if (!text) return {};

  const title = extractTitleFromText(text);
  const dateField = extractField(text, ["日期", "活动日期", "时间", "活动时间", "date"]);
  const dateHay = dateField || text;

  // Handle compact Chinese date range like "1月10日-12日" or "2027年1月10日至12日"
  let date = null;
  let endDate = null;
  const compactRange = dateHay.match(/(?:(202\d)[年\-/.])?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?\s*(?:[-–—~～至到])\s*(\d{1,2})\s*[日号]/);
  if (compactRange) {
    const yr = compactRange[1] ? Number(compactRange[1]) : Number(refDate.slice(0, 4));
    const mo = String(Number(compactRange[2])).padStart(2, "0");
    const d1 = String(Number(compactRange[3])).padStart(2, "0");
    const d2 = String(Number(compactRange[4])).padStart(2, "0");
    date = toIsoDate(`${yr}-${mo}-${d1}`, refDate);
    endDate = toIsoDate(`${yr}-${mo}-${d2}`, refDate);
  }
  if (!date) {
    const range = parseDateRangeFromTimeText(dateHay, refDate);
    date = range.date;
    endDate = range.endDate;
  }
  if (!date) {
    date = extractEventDate(dateHay, refDate) || extractEventDate(text, refDate);
    endDate = date;
  }
  if (date && (!endDate || endDate < date)) endDate = date;

  const timeText = normalizeTimeRange(dateField) || normalizeTimeRange(text);
  const venue = extractVenueFromText(text);
  const organizer = extractField(text, ["主办方", "主办", "发起方", "发起人", "组织方", "承办方", "主理人", "联合主办", "organizer"]).slice(0, 60);
  const feeText = extractFeeFromText(text);
  const summary = extractSummaryFromText(text, title);
  const audienceHint = extractField(text, ["适合人群", "面向人群", "受众", "audience"]).slice(0, 40);
  const recommendReason = extractField(text, ["推荐理由", "亮点", "reason"]).slice(0, 120);
  const catField = extractField(text, ["分类", "类型", "category"]);
  const registrationStatus = extractField(text, ["报名方式", "报名", "报名状态"]);
  const district = detectDistrict(`${venue} ${title} ${summary}`);
  const hubZone = detectHubZone(district, `${venue} ${title} ${summary}`);
  const category = CATEGORIES.includes(catField) ? catField : detectCategory(title, summary, []);

  return {
    title,
    date,
    endDate,
    timeText,
    venue,
    district,
    hubZone,
    organizer,
    feeText,
    category,
    summary,
    audienceHint,
    recommendReason,
    registrationStatus: registrationStatus ? registrationStatus.slice(0, 30) : ""
  };
}

function extractJsonObject(rawText = "") {
  const cleaned = String(rawText || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("LLM 返回内容不是合法 JSON");
  }
}

export async function buildLocalImageDataUrl(imagePathOrUrl = "") {
  const s = String(imagePathOrUrl || "").trim();
  if (!s) return "";
  if (/^data:image\//i.test(s)) return s;
  if (/^https?:\/\//i.test(s)) {
    // Try downloading image into data URI for maximum compatibility across vision providers
    try {
      const res = await fetch(s, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; HangjianIngest/1.0)"
        },
        signal: AbortSignal.timeout(12000)
      });
      if (res.ok) {
        const ct = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0 && buf.length <= 6 * 1024 * 1024 && ct.startsWith("image/")) {
          return `data:${ct};base64,${buf.toString("base64")}`;
        }
      }
    } catch {
      // Fallback to raw remote URL below
    }
    return s;
  }

  const resolved = path.resolve(s);
  if (!fs.existsSync(resolved)) {
    throw new Error(`找不到本地海报图片: ${resolved}`);
  }
  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_BY_EXT[ext] || "image/png";
  const buf = fs.readFileSync(resolved);
  return `data:${mime};base64,${buf.toString("base64")}`;
}

export function isLocalImagePath(arg = "") {
  if (!arg || /^https?:\/\//i.test(arg) || /^data:/i.test(arg)) return false;
  return IMAGE_EXT_RE.test(arg) && fs.existsSync(path.resolve(arg));
}

function sanitizeLlmEventFields(parsed = {}, refDate = null) {
  if (!parsed || typeof parsed !== "object") return {};
  const str = (v, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : "");
  const date = parsed.date ? toIsoDate(parsed.date, refDate) : null;
  let endDate = parsed.endDate ? toIsoDate(parsed.endDate, refDate) : date;
  if (date && (!endDate || endDate < date)) endDate = date;
  const hubZone = HUB_ZONES.includes(parsed.hubZone) ? parsed.hubZone : "";
  const category = CATEGORIES.includes(parsed.category) ? parsed.category : "";
  const tags = Array.isArray(parsed.tags)
    ? [...new Set(parsed.tags.map((t) => String(t || "").trim()).filter((t) => t && t.length <= 16))].slice(0, 6)
    : [];
  const rawUrl = str(parsed.url, 300);
  const url = /^https?:\/\//i.test(rawUrl) && !isLikelyImageUrl(rawUrl) ? rawUrl : "";

  return {
    title: str(parsed.title, 100),
    date,
    endDate,
    timeText: str(parsed.timeText, 60),
    venue: str(parsed.venue, 100),
    district: str(parsed.district, 30),
    hubZone,
    organizer: str(parsed.organizer, 60),
    feeText: str(parsed.feeText, 60),
    category,
    summary: str(parsed.summary, 260),
    audienceHint: str(parsed.audienceHint, 40),
    recommendReason: str(parsed.recommendReason, 120),
    registrationStatus: str(parsed.registrationStatus, 30),
    tags,
    url
  };
}

/**
 * Call OpenAI-compatible Chat Completions endpoint for text or vision poster extraction.
 * Gracefully returns { ok: false, reason } when LLM_API_KEY is unset or call fails.
 */
export async function extractEventWithLLM({ text = "", imageUrls = [], sourceHint = "", refDateInfo = null, timeoutMs = 45000 } = {}) {
  const apiKey = String(process.env.LLM_API_KEY || "").trim();
  const baseUrl = String(process.env.LLM_BASE_URL || DEFAULT_LLM_BASE_URL).trim() || DEFAULT_LLM_BASE_URL;
  const textModel = String(process.env.LLM_MODEL || DEFAULT_LLM_MODEL).trim() || DEFAULT_LLM_MODEL;
  const visionModel = String(process.env.LLM_VISION_MODEL || textModel).trim() || textModel;
  const useVision = Array.isArray(imageUrls) && imageUrls.length > 0;
  const model = useVision ? visionModel : textModel;

  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      mode: useVision ? "vision" : "text",
      reason: useVision
        ? "未配置 LLM_API_KEY，跳过海报视觉识别，已回退解析文本字段"
        : "未配置 LLM_API_KEY，已使用本地规则/正则解析"
    };
  }

  const today = refDateInfo || getBeijingTodayInfo();
  const systemPrompt = [
    "你是「杭见」杭州商务/AI/创业活动录入助手。请从用户提供的网页正文、微信群公告/朋友圈文本或活动海报图片中，精准抽取单场活动的结构化信息。",
    `当前北京时间：今天是 ${today.date}（${today.weekday}）。相对日期（如“明天”“本周六”“下周三”）和无年份日期（如“1月9日”）请准确换算为 YYYY-MM-DD。`,
    "只输出纯 JSON 对象，不要输出任何额外解释文字或 Markdown 代码块之外的内容。字段如下：",
    "- title: 活动标题（去除平台后缀如“ - 活动行”，保留清晰主标题）",
    "- date: 开始日期 YYYY-MM-DD，无法确认填 null",
    "- endDate: 结束日期 YYYY-MM-DD，单日活动与 date 相同，无法确认填 null",
    "- timeText: 时间段（如 \"14:00-17:30\"），无法确认填空字符串",
    "- venue: 杭州具体场地/楼宇/咖啡馆地址，无法确认填空字符串",
    "- district: 行政区（如 余杭区、西湖区、滨江区、上城区、拱墅区、萧山区、良渚 等）",
    `- hubZone: 必须是以下之一：${HUB_ZONES.join("、")}`,
    "- organizer: 主办方/发起社区/主理人，无法确认填空字符串",
    "- feeText: 费用描述（如 \"免费\"、\"AA饮品 48元/人\"、\"早鸟票 99元\"、\"待确认\"）",
    `- category: 必须是以下之一：${CATEGORIES.join("、")}`,
    "- summary: 80-180 字客观简洁的活动简介（含核心议题/环节/亮点，去掉群聊寒暄与刷屏符号）",
    "- audienceHint: 适合人群（20 字以内，如 \"杭州 AI 创业者、跨境卖家与操盘手\"）",
    "- recommendReason: 1 句具体推荐理由（40 字以内，不写空话）",
    "- registrationStatus: 报名方式或状态（如 \"免费报名\"、\"微信报名 xxx\"、\"扫码报名\"，可为空）",
    "- tags: 最多 5 个简短标签数组",
    "- url: 若文本/海报中有明确活动报名链接则填入（http/https），否则填空字符串"
  ].join("\n");

  const textPromptParts = [];
  if (sourceHint) textPromptParts.push(`输入来源：${sourceHint}`);
  if (text && text.trim()) textPromptParts.push(`待解析文本/网页内容：\n${text.trim().slice(0, 6000)}`);
  if (useVision && (!text || !text.trim())) {
    textPromptParts.push("请仔细阅读海报图片上的全部文字（标题、日期、时间、地点、主办方、费用、报名方式、议程简介）并按 JSON 字段抽取。");
  }
  const userText = textPromptParts.join("\n\n");

  const userContent = useVision
    ? [
        { type: "text", text: userText },
        ...imageUrls.slice(0, 3).map((url) => ({
          type: "image_url",
          image_url: { url }
        }))
      ]
    : userText;

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const payload = {
    model,
    temperature: 0.1,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent }
    ]
  };

  try {
    let res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!res.ok && res.status === 400) {
      // Retry without response_format for providers/vision models that reject json_object
      const fallbackPayload = { ...payload };
      delete fallbackPayload.response_format;
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(fallbackPayload),
        signal: AbortSignal.timeout(timeoutMs)
      });
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        ok: false,
        mode: useVision ? "vision" : "text",
        model,
        reason: `HTTP ${res.status}: ${errBody.slice(0, 180)}`
      };
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || "";
    const parsed = extractJsonObject(content);
    const fields = sanitizeLlmEventFields(parsed, today.date);
    return {
      ok: true,
      mode: useVision ? "vision" : "text",
      model,
      fields
    };
  } catch (err) {
    return {
      ok: false,
      mode: useVision ? "vision" : "text",
      model,
      reason: err?.message || String(err)
    };
  }
}

function extractJsonLdEvent(html = "") {
  const scripts = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const candidates = [];
  for (const m of scripts) {
    try {
      const data = JSON.parse(m[1].trim());
      const stack = Array.isArray(data) ? [...data] : [data];
      while (stack.length > 0) {
        const cur = stack.shift();
        if (!cur || typeof cur !== "object") continue;
        if (Array.isArray(cur["@graph"])) stack.push(...cur["@graph"]);
        const t = cur["@type"];
        const isEvent = t === "Event" || (Array.isArray(t) && t.includes("Event"));
        if (isEvent) candidates.push(cur);
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  const ev = candidates[0];
  if (!ev) return null;
  const loc = Array.isArray(ev.location) ? ev.location[0] : ev.location;
  const addr = loc?.address;
  const venueParts = [];
  if (typeof loc === "string") venueParts.push(loc);
  else if (loc && typeof loc === "object") {
    if (loc.name) venueParts.push(loc.name);
    if (typeof addr === "string") venueParts.push(addr);
    else if (addr && typeof addr === "object") {
      if (addr.addressLocality) venueParts.push(addr.addressLocality);
      if (addr.streetAddress) venueParts.push(addr.streetAddress);
    }
  }
  const org = Array.isArray(ev.organizer) ? ev.organizer[0] : ev.organizer;
  const organizer = typeof org === "string" ? org : org?.name || "";
  const offer = Array.isArray(ev.offers) ? ev.offers[0] : ev.offers;
  let feeText = "";
  if (offer && typeof offer === "object" && offer.price !== undefined && offer.price !== "") {
    const p = Number(offer.price);
    feeText = Number.isFinite(p) && p === 0 ? "免费" : `${offer.price}${offer.priceCurrency === "CNY" || !offer.priceCurrency ? "元" : ` ${offer.priceCurrency}`}`;
  }
  const img = Array.isArray(ev.image) ? ev.image[0] : ev.image;
  const coverUrl = typeof img === "string" ? img : img?.url || "";
  return {
    title: decodeHtml(ev.name || ""),
    summary: decodeHtml(ev.description || ""),
    startDate: ev.startDate || "",
    endDate: ev.endDate || "",
    venue: decodeHtml([...new Set(venueParts.filter(Boolean))].join(" · ")),
    organizer: decodeHtml(organizer),
    feeText: decodeHtml(feeText),
    coverUrl
  };
}

function htmlToPlainText(html = "", maxLen = 3800) {
  return decodeHtml(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<\/?(?:p|div|br|li|tr|h[1-6]|section|article)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLen);
}

/**
 * Mode A generic webpage parser (supports 活动行, 联谱, 雨果, 豆瓣, 百格, and any public event webpage).
 */
export async function parseGenericUrl(url) {
  const res = await fetchText(url, { timeoutMs: 12000 });
  if (!res.ok || !res.text) return { item: null, pageText: "" };
  const html = res.text;
  const pickMeta = (prop) => {
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i")) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
    return m ? decodeHtml(m[1]) : "";
  };

  const jsonLd = extractJsonLdEvent(html);
  const metaTitle = pickMeta("og:title") || decodeHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const cleanMetaTitle = metaTitle
    .replace(/\s*[-_|｜]\s*(?:活动行|雨果跨境|豆瓣同城|豆瓣|百格活动|联谱|Lianpu|微信公众号|小红书).*$/i, "")
    .trim();
  const title = (jsonLd?.title || cleanMetaTitle || metaTitle).slice(0, 100);
  const desc = jsonLd?.summary || pickMeta("og:description") || pickMeta("description");
  const coverUrl = jsonLd?.coverUrl || pickMeta("og:image");
  const bodySnippet = htmlToPlainText(html, 3600);
  const regexGuess = extractEventWithRegex(`${title}\n${desc}\n${bodySnippet}`);
  const eventDate = toIsoDate(jsonLd?.startDate) || regexGuess.date || extractEventDate(`${title} ${desc}`);
  const endDate = toIsoDate(jsonLd?.endDate) || regexGuess.endDate || eventDate;
  const timeText = normalizeTimeRange(jsonLd?.startDate ? `${jsonLd.startDate}-${jsonLd.endDate || ""}` : "") || regexGuess.timeText;
  const platform = detectPlatformLabel(url);
  const ch = detectChannel("", url);

  const pageText = [
    `标题: ${title}`,
    desc ? `摘要: ${desc}` : "",
    jsonLd?.startDate ? `开始时间: ${jsonLd.startDate}` : "",
    jsonLd?.endDate ? `结束时间: ${jsonLd.endDate}` : "",
    jsonLd?.venue ? `场地: ${jsonLd.venue}` : "",
    jsonLd?.organizer ? `主办方: ${jsonLd.organizer}` : "",
    jsonLd?.feeText ? `费用: ${jsonLd.feeText}` : "",
    `网页正文:\n${bodySnippet}`
  ]
    .filter(Boolean)
    .join("\n");

  if (!title || title.length < 3) {
    return { item: null, pageText };
  }

  const item = normalizeEvent({
    title,
    summary: (desc || regexGuess.summary || title).slice(0, 260),
    date: eventDate,
    endDate,
    timeText,
    dateConfirmed: Boolean(eventDate),
    publishedAt: getBeijingTodayInfo().date,
    venue: jsonLd?.venue || regexGuess.venue || "杭州（详见原链接）",
    district: regexGuess.district || undefined,
    hubZone: regexGuess.hubZone || undefined,
    organizer: jsonLd?.organizer || regexGuess.organizer || platform,
    feeText: jsonLd?.feeText || regexGuess.feeText || "待确认",
    category: regexGuess.category || undefined,
    coverUrl,
    url,
    sourceId: "manual",
    sourceName: `自助投喂 · ${platform}`,
    channel: ch,
    contentType: eventDate ? "event" : "lead",
    trustLevel: "official",
    tags: ["自助投喂", platform !== "网页链接" ? platform : "AI"].filter(Boolean)
  });

  return { item, pageText };
}

function isPlaceholderUrl(url = "") {
  return !url || /^https:\/\/lihahakdlz-arch\.github\.io\/hangjian-aimeet\/?$/i.test(String(url).trim());
}

export function dedupeAndUpsertManualEvents(existing = [], item) {
  const list = Array.isArray(existing) ? existing : [];
  const hasRealUrl = !isPlaceholderUrl(item.url);
  const normUrl = (u = "") => String(u || "").trim().replace(/\/+$/, "");
  const targetUrl = normUrl(item.url);
  const targetTitle = String(item.title || "").trim().toLowerCase();
  const targetDate = String(item.date || "").trim();

  const filtered = list.filter((e) => {
    if (!e || typeof e !== "object") return false;
    if (e.id && item.id && e.id === item.id) return false;
    if (hasRealUrl && e.url && normUrl(e.url) === targetUrl) return false;
    if (!hasRealUrl && targetTitle) {
      const eTitle = String(e.title || "").trim().toLowerCase();
      const eDate = String(e.date || "").trim();
      if (eTitle === targetTitle && eDate === targetDate) return false;
    }
    return true;
  });
  filtered.unshift(item);
  return filtered;
}

export function formatSummaryLines(item, meta = {}) {
  const dateDisplay = item.date
    ? item.endDate && item.endDate !== item.date
      ? `${item.date} ~ ${item.endDate}${item.timeText ? ` ${item.timeText}` : ""}`
      : `${item.date}${item.timeText ? ` ${item.timeText}` : ""}`
    : "待确认（线索）";

  const lines = [
    `标题：${item.title || "待确认"}`,
    `日期：${dateDisplay}`,
    `场地：${item.venue || "待确认"}${item.hubZone && item.hubZone !== "其他片区" ? `（${item.hubZone}）` : ""}`,
    `主办方：${item.organizer || "待确认"}`,
    `分类：${item.category || "跨界与学术沙龙"}`,
    `费用：${item.feeText || "待确认"}`
  ];
  if (meta.modeLabel) lines.push(`解析模式：${meta.modeLabel}`);
  if (item.url) lines.push(`链接：${item.url}`);
  return lines;
}

function writeOutputs({ resultPath, stepSummaryPath, result }) {
  if (resultPath) {
    try {
      fs.mkdirSync(path.dirname(path.resolve(resultPath)), { recursive: true });
      fs.writeFileSync(path.resolve(resultPath), JSON.stringify(result, null, 2), "utf8");
    } catch (err) {
      console.warn(`⚠️ 写入 INGEST_RESULT_PATH 失败: ${err.message}`);
    }
  }
  if (stepSummaryPath) {
    try {
      const md = result.ok
        ? [
            `### ✅ 自助投喂解析摘要${result.dryRun ? "（dry-run）" : ""}`,
            "",
            ...result.summaryLines.map((l) => `- ${l}`),
            ...(result.warnings?.length ? ["", ...result.warnings.map((w) => `> ⚠️ ${w}`)] : []),
            ""
          ].join("\n")
        : [
            `### ⚠️ 自助投喂未入库`,
            "",
            `- 原因：${result.error || "未能提取到有效活动信息"}`,
            ""
          ].join("\n");
      fs.appendFileSync(stepSummaryPath, md, "utf8");
    } catch (err) {
      console.warn(`⚠️ 写入 GITHUB_STEP_SUMMARY 失败: ${err.message}`);
    }
  }
}

export async function runIngest({
  issueTitle = "",
  rawText = "",
  explicitUrl = "",
  imageInputs = [],
  overrides = {},
  dryRun = false,
  manualPath = DEFAULT_MANUAL_PATH,
  resultPath = process.env.INGEST_RESULT_PATH || "",
  stepSummaryPath = process.env.GITHUB_STEP_SUMMARY || ""
} = {}) {
  const warnings = [];
  const today = getBeijingTodayInfo();
  const combinedText = `${rawText || ""}`.trim();

  // Extract overrides from text if not already passed
  const fallbackIssueTitle = String(issueTitle || "").replace(/^\[投喂\]\s*/i, "").trim();
  const ov = {
    title:
      overrides.title ||
      extractField(combinedText, ["标题", "活动标题", "title"]) ||
      "",
    date: overrides.date ? toIsoDate(overrides.date, today.date) : toIsoDate(extractField(combinedText, ["日期", "活动日期", "date"]), today.date),
    timeText: overrides.timeText || normalizeTimeRange(extractField(combinedText, ["时间", "活动时间"])) || extractField(combinedText, ["时间", "活动时间"]),
    venue: overrides.venue || extractField(combinedText, ["地点", "场地", "地址", "venue"]),
    feeText: overrides.feeText || extractField(combinedText, ["费用", "票价", "门票", "fee"]),
    organizer: overrides.organizer || extractField(combinedText, ["主办方", "主办", "发起方", "organizer"]),
    category: overrides.category || extractField(combinedText, ["分类", "category"]),
    summary: overrides.summary || extractField(combinedText, ["简介", "备注", "summary"]),
    url: overrides.url || extractField(combinedText, ["链接", "报名链接", "活动链接", "url"])
  };

  // Detect event URL (excluding markdown/HTML image URLs)
  const detectedUrl = explicitUrl || ov.url || extractEventUrlFromText(`${combinedText}\n${issueTitle}`);
  const inputUrl = detectedUrl && !isLikelyImageUrl(detectedUrl) ? detectedUrl : "";

  // Collect image URLs from text + explicit image inputs
  const rawImages = [...new Set([...imageInputs, ...extractImageUrlsFromText(combinedText)])].filter(Boolean);
  const remoteCoverUrl = rawImages.find((img) => /^https?:\/\//i.test(img)) || "";

  let modeLabel = "";
  let baseItem = null;
  let pageText = "";

  // Mode A: Link parsing
  if (inputUrl) {
    const platform = detectPlatformLabel(inputUrl);
    modeLabel = `链接(${platform})`;
    try {
      if (/lu\.ma\/|luma\.com\//i.test(inputUrl)) {
        baseItem = await fetchLumaBySlug(inputUrl, "自助投喂 · Luma");
      } else if (/mp\.weixin\.qq\.com/i.test(inputUrl)) {
        baseItem = await parseWechatArticleUrl(inputUrl);
      } else if (/xiaohongshu\.com|xhslink\.com/i.test(inputUrl)) {
        baseItem = await parseXhsNoteUrl(inputUrl);
      } else if (/(?:x\.com|twitter\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i.test(inputUrl)) {
        const t = await fetchTweetViaFxTwitter(inputUrl);
        if (t) {
          pageText = `X 推文作者: ${t.author} (@${t.handle})\n发布时间: ${t.createdAt || ""}\n内容:\n${t.text}`;
          if (t.lumaSlugs?.length > 0) {
            baseItem = await fetchLumaBySlug(`https://lu.ma/${t.lumaSlugs[0]}`, `X (@${t.handle}) → Luma`);
          }
          if (!baseItem) {
            const publishedAt = toIsoDate(t.createdAt);
            const eventDate = extractEventDate(t.text, publishedAt);
            baseItem = normalizeEvent({
              id: `manual-${t.id}`,
              title: t.text.split("\n")[0].replace(/https?:\/\/\S+/g, "").trim().slice(0, 76) || `X 活动 · @${t.handle}`,
              summary: t.text.slice(0, 240),
              date: eventDate,
              dateConfirmed: Boolean(eventDate),
              publishedAt,
              venue: "杭州（详见 X 原帖）",
              organizer: `${t.author} (@${t.handle})`,
              coverUrl: t.coverUrl,
              url: inputUrl,
              sourceId: "manual",
              sourceName: `X · @${t.handle}`,
              channel: "x",
              contentType: eventDate ? "event" : "lead",
              trustLevel: "official",
              tags: ["X", "自助投喂", "AI"]
            });
          }
        }
      }
      if (!baseItem) {
        const generic = await parseGenericUrl(inputUrl);
        baseItem = generic.item;
        pageText = generic.pageText || pageText;
      } else if (!pageText) {
        pageText = [
          `标题: ${baseItem.title || ""}`,
          `日期: ${baseItem.date || ""}`,
          `时间: ${baseItem.timeText || ""}`,
          `场地: ${baseItem.venue || ""}`,
          `主办方: ${baseItem.organizer || ""}`,
          `费用: ${baseItem.feeText || ""}`,
          `摘要: ${baseItem.summary || ""}`
        ].join("\n");
      }
    } catch (err) {
      warnings.push(`网页抓取异常，已尝试降级解析：${err.message}`);
    }
  }

  // Mode C: Poster image vision extraction
  let llmFields = null;
  let enrichedBy = "rules";
  if (rawImages.length > 0) {
    modeLabel = modeLabel ? `${modeLabel} + 海报` : "海报图片";
    const resolvedImages = [];
    for (const img of rawImages.slice(0, 3)) {
      try {
        const encoded = await buildLocalImageDataUrl(img);
        if (encoded) resolvedImages.push(encoded);
      } catch (err) {
        warnings.push(`海报读取失败（${img}）：${err.message}`);
      }
    }
    if (resolvedImages.length > 0) {
      const visionRes = await extractEventWithLLM({
        text: [stripImageMarkup(combinedText), pageText].filter(Boolean).join("\n\n---\n\n"),
        imageUrls: resolvedImages,
        sourceHint: inputUrl ? `活动链接 ${inputUrl} + 附带海报` : "活动海报截图",
        refDateInfo: today
      });
      if (visionRes.ok) {
        llmFields = visionRes.fields;
        enrichedBy = "llm-vision";
        modeLabel = `${modeLabel} · 视觉AI(${visionRes.model})`;
      } else {
        warnings.push(`视觉模型降级：${visionRes.reason}`);
      }
    }
  }

  // Mode A/B: Text LLM extraction (when no vision result yet)
  const textForExtract = [stripImageMarkup(combinedText), pageText].filter(Boolean).join("\n\n---\n\n").trim();
  if (!llmFields && textForExtract) {
    if (!modeLabel) modeLabel = "群公告/纯文本";
    const textRes = await extractEventWithLLM({
      text: textForExtract,
      sourceHint: inputUrl ? `活动链接 ${inputUrl}` : "微信群公告/朋友圈纯文本",
      refDateInfo: today
    });
    if (textRes.ok) {
      llmFields = textRes.fields;
      enrichedBy = "llm";
      modeLabel = `${modeLabel} · AI(${textRes.model})`;
    } else if (!textRes.skipped) {
      warnings.push(`LLM 文本精抽失败，已降级为规则/正则解析：${textRes.reason}`);
      modeLabel = `${modeLabel} · 规则降级`;
    } else {
      modeLabel = `${modeLabel} · 规则/正则`;
    }
  }

  // Regex baseline for Mode B (and fallback for Mode A/C)
  const regexFields = extractEventWithRegex(stripImageMarkup(combinedText), today.date);

  const isUseful = (v) => Boolean(v && String(v).trim() && !/^(?:待确认|杭州（详见|未知|网页链接)/.test(String(v).trim()));

  const meaningfulIssueTitle =
    fallbackIssueTitle &&
    fallbackIssueTitle.length >= 4 &&
    !/^(?:自助投喂活动|投喂|活动线索|新活动)$/.test(fallbackIssueTitle)
      ? fallbackIssueTitle
      : "";

  const finalTitle =
    (ov.title && ov.title !== "自助投喂活动" ? ov.title : "") ||
    llmFields?.title ||
    baseItem?.title ||
    meaningfulIssueTitle ||
    regexFields.title ||
    "";

  const finalUrl = inputUrl || llmFields?.url || baseItem?.url || "";

  if (!finalTitle && !finalUrl) {
    const errMsg = rawImages.length
      ? "收到海报图片但视觉识别未返回有效活动信息（请检查 LLM_API_KEY / LLM_VISION_MODEL 或在文本中补充标题/日期/地点）。"
      : "未在提交内容中找到有效活动链接、海报或可解析的活动文本。";
    const failResult = { ok: false, dryRun, error: errMsg, warnings, event: null, summaryLines: [] };
    writeOutputs({ resultPath, stepSummaryPath, result: failResult });
    console.warn(`⚠️ ${errMsg}`);
    return failResult;
  }

  const finalDate =
    ov.date ||
    llmFields?.date ||
    baseItem?.date ||
    regexFields.date ||
    null;

  const finalEndDate =
    ov.date ||
    llmFields?.endDate ||
    (baseItem?.date === finalDate ? baseItem?.endDate : null) ||
    (regexFields.date === finalDate ? regexFields.endDate : null) ||
    finalDate;

  const finalTimeText =
    ov.timeText ||
    llmFields?.timeText ||
    baseItem?.timeText ||
    regexFields.timeText ||
    "";

  const finalVenue =
    ov.venue ||
    (isUseful(llmFields?.venue) ? llmFields.venue : "") ||
    (isUseful(baseItem?.venue) ? baseItem.venue : "") ||
    (isUseful(regexFields.venue) ? regexFields.venue : "") ||
    (finalUrl ? "杭州（详见原链接）" : "杭州（具体场地待确认）");

  const finalOrganizer =
    ov.organizer ||
    (isUseful(llmFields?.organizer) ? llmFields.organizer : "") ||
    (isUseful(baseItem?.organizer) ? baseItem.organizer : "") ||
    (isUseful(regexFields.organizer) ? regexFields.organizer : "") ||
    "主办方待核实";

  const finalFeeText =
    ov.feeText ||
    (isUseful(llmFields?.feeText) ? llmFields.feeText : "") ||
    (isUseful(baseItem?.feeText) ? baseItem.feeText : "") ||
    (isUseful(regexFields.feeText) ? regexFields.feeText : "") ||
    "待确认";

  const finalSummary =
    ov.summary ||
    llmFields?.summary ||
    baseItem?.summary ||
    regexFields.summary ||
    (finalUrl ? `由自助投喂收录：${finalUrl}` : "");

  const finalCategory =
    (CATEGORIES.includes(ov.category) ? ov.category : "") ||
    llmFields?.category ||
    baseItem?.category ||
    regexFields.category ||
    undefined;

  const finalDistrict =
    (llmFields?.district && llmFields.district !== "杭州市区" ? llmFields.district : "") ||
    (baseItem?.district && baseItem.district !== "杭州市区" ? baseItem.district : "") ||
    regexFields.district ||
    undefined;

  const finalHubZone =
    (llmFields?.hubZone && llmFields.hubZone !== "其他片区" ? llmFields.hubZone : "") ||
    (baseItem?.hubZone && baseItem.hubZone !== "其他片区" ? baseItem.hubZone : "") ||
    regexFields.hubZone ||
    undefined;

  const finalTags = [
    ...new Set([
      "自助投喂",
      ...(baseItem?.tags || []),
      ...(llmFields?.tags || []),
      ...(rawImages.length > 0 ? ["海报识别"] : [])
    ])
  ].slice(0, 8);

  const stableId =
    baseItem?.id && baseItem.id.startsWith("manual-")
      ? baseItem.id
      : finalUrl
        ? makeStableId("manual", finalUrl)
        : makeStableId("manual", `${finalTitle.toLowerCase()}|${finalDate || ""}|${finalVenue}`);

  const ch = baseItem?.channel || (finalUrl ? detectChannel("", finalUrl) : rawImages.length > 0 ? "wechat" : "official");
  const normalized = normalizeEvent({
    ...(baseItem || {}),
    id: stableId,
    title: finalTitle || `杭州活动线索 (${detectPlatformLabel(finalUrl)})`,
    summary: finalSummary,
    date: finalDate,
    endDate: finalEndDate,
    timeText: finalTimeText,
    publishedAt: baseItem?.publishedAt || today.date,
    venue: finalVenue,
    district: finalDistrict,
    hubZone: finalHubZone,
    organizer: finalOrganizer,
    feeText: finalFeeText,
    category: finalCategory,
    registrationStatus:
      llmFields?.registrationStatus ||
      regexFields.registrationStatus ||
      baseItem?.registrationStatus ||
      (finalDate ? "报名开放" : "待确认"),
    coverUrl: baseItem?.coverUrl || remoteCoverUrl || "",
    url: finalUrl,
    sourceId: "manual",
    sourceName: baseItem?.sourceName || (finalUrl ? `自助投喂 · ${detectPlatformLabel(finalUrl)}` : rawImages.length > 0 ? "自助投喂 · 海报" : "自助投喂 · 群公告"),
    channel: ch,
    recordType: finalDate ? "event" : "lead",
    contentType: finalDate ? "event" : "lead",
    trustLevel: "official",
    tags: finalTags,
    enrichedBy
  });

  const item = {
    ...normalized,
    sourceId: "manual",
    trustLevel: "official",
    tier: "A",
    dateConfirmed: Boolean(finalDate),
    ...(llmFields?.audienceHint ? { audienceHint: llmFields.audienceHint } : regexFields.audienceHint ? { audienceHint: regexFields.audienceHint } : {}),
    ...(llmFields?.recommendReason ? { recommendReason: llmFields.recommendReason } : regexFields.recommendReason ? { recommendReason: regexFields.recommendReason } : {}),
    enrichedBy
  };

  if (!dryRun) {
    let existing = [];
    if (fs.existsSync(manualPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(manualPath, "utf8"));
      } catch {
        existing = [];
      }
    }
    const updated = dedupeAndUpsertManualEvents(existing, item);
    fs.mkdirSync(path.dirname(manualPath), { recursive: true });
    fs.writeFileSync(manualPath, JSON.stringify(updated, null, 2), "utf8");
  }

  const summaryLines = formatSummaryLines(item, { modeLabel: modeLabel || "规则/正则" });
  const result = {
    ok: true,
    dryRun,
    mode: modeLabel || "规则/正则",
    event: item,
    summaryLines,
    summaryText: summaryLines.join(" | "),
    warnings
  };

  writeOutputs({ resultPath, stepSummaryPath, result });

  for (const w of warnings) {
    console.warn(`⚠️ ${w}`);
  }
  if (dryRun) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log("✅ 自助投喂入库成功：\n" + summaryLines.map((l) => `  - ${l}`).join("\n"));
  }
  return result;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run") || process.env.INGEST_DRY_RUN === "1";
  const positional = args.filter((a) => !a.startsWith("--"));
  const issueTitle = process.env.ISSUE_TITLE || "";
  const issueBody = process.env.ISSUE_BODY || positional.join("\n") || "";

  const res = await runIngest({ issueTitle, rawText: issueBody, dryRun });
  if (!res.ok) {
    // Do not crash with unhandled exception; exit 0 only when gracefully degrading on poster-only missing key in CI
    const hasImageOnly = extractImageUrlsFromText(issueBody).length > 0 && Boolean(process.env.GITHUB_ACTIONS);
    if (!hasImageOnly) {
      process.exit(1);
    }
  }
}
