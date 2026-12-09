import crypto from "node:crypto";

export function decodeHtml(str = "") {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(html = "") {
  return decodeHtml(String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "));
}

const DISTRICT_RULES = [
  { name: "良渚", pattern: /良渚|文化村|大谷仓|大屋顶|瓶窑/ },
  { name: "余杭区", pattern: /余杭|未来科技城|梦想小镇|亲橙里|阿里巴巴西溪|海创园|仓前|五常|欧美金融城|EFC|人工智能小镇/ },
  { name: "西湖区", pattern: /西湖区|云谷|紫金港|西溪谷|浙大|玉泉|文三|黄龙|转塘|云栖|艺创|西湖大学|灯彩街|天目里|古墩路/ },
  { name: "滨江区", pattern: /滨江|高新区|物联网街|网易|海康|大华|长河|星光大道|宝龙城|江陵路|白马湖|网商路|信诚路/ },
  { name: "上城区", pattern: /上城|钱江新城|市民中心|近江|吴山|湖滨|来福士|新业路|UDC|望江|彭埠|丁兰|钱江世纪城北/ },
  { name: "拱墅区", pattern: /拱墅|运河|杭钢|武林|申花|远洋乐堤港|新天地|智慧网谷|城北|大关|祥符|东新/ },
  { name: "萧山区", pattern: /萧山|钱江世纪城|奥体|国际博览中心|信息港|图灵小镇|湘湖|博奥/ },
  { name: "钱塘区", pattern: /钱塘|下沙|医药港|大江东/ },
  { name: "临平区", pattern: /临平|艺尚小镇|算力小镇/ }
];

export function detectDistrict(text = "") {
  for (const rule of DISTRICT_RULES) {
    if (rule.pattern.test(text)) return rule.name;
  }
  if (/线上|腾讯会议|飞书|zoom|直播|online/i.test(text) && !/杭州|西湖|滨江|余杭|拱墅|上城|萧山/.test(text)) {
    return "线上";
  }
  return "杭州市区";
}

export function detectCategory(title = "", summary = "", tags = []) {
  const hay = `${title} ${summary} ${tags.join(" ")}`.toLowerCase();
  if (/黑客松|hackathon|demo\s*day|路演|创客马拉松|比赛|大赛|挑战赛|共创营|72h|48h/.test(hay)) {
    return "黑客松·Demo";
  }
  if (/coffee\s*chat|咖啡|茶话|夜话|酒会|饭局|破冰|小聚|闭门|围炉|主理人|opc|独立开发者|超级个体|vibe\s*coding|vibecaf|同路人|下午茶|开放日/.test(hay)) {
    return "主理人小型局";
  }
  if (/峰会|大会|summit|conf|年会|论坛|博览会|生态大会|开发者大会|产业大会/.test(hay)) {
    return "大厂·行业峰会";
  }
  return "技术沙龙·实操";
}

export function detectFeeType(feeText = "") {
  const t = String(feeText).trim();
  if (!t || /待确认|未知|未公布|详见/.test(t)) return "待确认";
  if (/免费|0元|¥0|￥0|free|公益/i.test(t) && !/押金|保证金|收费|付费|\d{2,}/.test(t)) return "免费";
  if (/押金|保证金|AA|饮品|消费/i.test(t)) return "AA/押金";
  if (/\d|收费|付费|票|元|¥|￥|\$/.test(t)) return "收费";
  return "待确认";
}

export function isAiRelated(title = "", summary = "", tags = []) {
  const hay = `${title} ${summary} ${tags.join(" ")}`;
  return /\bAI\b|AIGC|AGI|LLM|RAG|Agent|MCP|Claude|Cursor|OpenAI|Gemini|DeepSeek|Kimi|Qwen|TRAE|Dify|Vibe\s*Coding|OPC|人工智能|大模型|智能体|具身智能|人形机器人|机器人|算力|深度学习|机器学习|多模态|算法|提示词|独立开发|开源|魔搭|黑客松|Demo\s*Day|科技|开发者/i.test(
    hay
  );
}

export function isHangzhouRelated(text = "") {
  return /杭州|hangzhou|西湖|余杭|滨江|拱墅|上城|萧山|良渚|未来科技城|云谷|云栖|钱江新城|西溪|临平|钱塘|浙大/i.test(text);
}

export function toIsoDate(input) {
  if (!input) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  const m = String(input).match(/(202\d)[年\-/.](\d{1,2})[月\-/.](\d{1,2})/);
  if (m) {
    return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
  }
  const d = new Date(input);
  if (!Number.isNaN(d.getTime())) {
    const bj = new Date(d.getTime() + 8 * 3600 * 1000);
    return bj.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * 从活动标题或正文中智能提取真实的活动举办日期（区别于文章/推文发布日期）
 * 支持: 2026年12月19日 / 2026-12-19 / 12月19日 / 12.19 / 12/19
 */
export function extractEventDate(text = "", refDateStr = null) {
  const s = String(text || "");
  if (!s) return null;
  const full = s.match(/(202\d)[年\-/.](\d{1,2})[月\-/.](\d{1,2})/);
  if (full) {
    const mo = Number(full[2]);
    const da = Number(full[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${full[1]}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
  }
  const nowBj = refDateStr ? new Date(`${refDateStr}T00:00:00+08:00`) : new Date(Date.now() + 8 * 3600 * 1000);
  const refYear = nowBj.getUTCFullYear();
  const refMonth = nowBj.getUTCMonth() + 1;

  const mdCn = s.match(/(?:^|[^\d])(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (mdCn) {
    const mo = Number(mdCn[1]);
    const da = Number(mdCn[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const yr = refMonth >= 11 && mo <= 2 ? refYear + 1 : refYear;
      return `${yr}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
  }

  const mdDot = s.match(/(?:^|[^\d.])(\d{1,2})[./](\d{1,2})(?:\s*[（(]?周[一二三四五六日天]|[^\d.]|$)/);
  if (mdDot) {
    const mo = Number(mdDot[1]);
    const da = Number(mdDot[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const yr = refMonth >= 11 && mo <= 2 ? refYear + 1 : refYear;
      return `${yr}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
  }
  return null;
}

export function detectChannel(sourceId = "", url = "") {
  const sid = String(sourceId || "").toLowerCase();
  const u = String(url || "").toLowerCase();
  if (sid === "x" || /x\.com|twitter\.com/.test(u)) return "x";
  if (sid === "xiaohongshu" || /xiaohongshu\.com|xhslink\.com/.test(u)) return "xiaohongshu";
  if (sid === "wechat" || /mp\.weixin\.qq\.com/.test(u)) return "wechat";
  if (sid === "news") return "news";
  return "official";
}

export function makeStableId(prefix, key) {
  const hash = crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 10);
  return `${prefix}-${hash}`;
}

export function normalizeEvent(raw) {
  const title = decodeHtml(raw.title || "").slice(0, 120);
  const summary = decodeHtml(raw.summary || "").slice(0, 260);
  const venue = decodeHtml(raw.venue || raw.location || "杭州（具体场地见报名页）").slice(0, 120);
  const organizer = decodeHtml(raw.organizer || raw.sourceName || "主办方见原文").slice(0, 80);
  const date = toIsoDate(raw.date || raw.startAt);
  const endDate = toIsoDate(raw.endDate || raw.endAt) || date;
  const tags = [...new Set((raw.tags || []).map((t) => decodeHtml(t)).filter(Boolean))].slice(0, 8);
  const district = raw.district || detectDistrict(`${venue} ${title} ${summary}`);
  const category = raw.category || detectCategory(title, summary, tags);
  const feeText = decodeHtml(raw.feeText || "待确认").slice(0, 60);
  const feeType = raw.feeType || detectFeeType(feeText);
  const mode = raw.mode || (district === "线上" ? "线上" : "线下");
  const trustLevel = raw.trustLevel || "official"; // "official" | "lead"
  const sourceId = raw.sourceId || "unknown";
  const channel = raw.channel || detectChannel(sourceId, raw.url || "");
  const publishedAt = toIsoDate(raw.publishedAt) || (trustLevel === "lead" ? date : null);
  const contentType = raw.contentType || (date && trustLevel === "official" ? "event" : date && raw.dateConfirmed ? "event" : "lead");

  return {
    id: raw.id || makeStableId(sourceId || "evt", raw.url || `${date || publishedAt || "na"}-${title}`),
    title,
    summary,
    date,
    endDate,
    publishedAt,
    timeText: decodeHtml(raw.timeText || ""),
    startAt: raw.startAt || (date ? `${date}T09:00:00+08:00` : null),
    city: raw.city || "杭州",
    district,
    venue,
    mode,
    category,
    feeText,
    feeType,
    registrationStatus: raw.registrationStatus || (contentType === "lead" ? "社媒线索" : "报名开放"),
    organizer,
    coverUrl: raw.coverUrl || "",
    url: raw.url || "",
    sourceId,
    sourceName: raw.sourceName || "未知来源",
    channel,
    contentType,
    trustLevel,
    tags,
    crawledAt: new Date().toISOString()
  };
}

function titleFingerprint(title = "") {
  return title
    .toLowerCase()
    .replace(/[\s\-_|｜·•:：,，.。!！?？()（）【】[\]「」『』《》""''/\\]+/g, "")
    .replace(/202\d|杭州站|杭州|hangzhou/g, "");
}

function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Set();
  for (let i = 0; i < a.length - 1; i++) setA.add(a.slice(i, i + 2));
  let hit = 0;
  for (let i = 0; i < b.length - 1; i++) {
    if (setA.has(b.slice(i, i + 2))) hit++;
  }
  return (2 * hit) / (a.length - 1 + (b.length - 1));
}

const SOURCE_PRIORITY = {
  luma: 100,
  manual: 95,
  waytoagi: 90,
  huodongxing: 85,
  official: 85,
  wechat: 82,
  lianpu: 80,
  xiaohongshu: 78,
  x: 75,
  news: 50
};

export function deduplicateEvents(events) {
  const sorted = [...events].sort((a, b) => {
    const pa = SOURCE_PRIORITY[a.sourceId] || 60;
    const pb = SOURCE_PRIORITY[b.sourceId] || 60;
    if (pb !== pa) return pb - pa;
    return (b.coverUrl ? 1 : 0) - (a.coverUrl ? 1 : 0);
  });

  const kept = [];
  for (const ev of sorted) {
    if (!ev.title || ev.title.length < 4) continue;
    const fp = titleFingerprint(ev.title);
    const dup = kept.find((k) => {
      if (k.url && ev.url && k.url.split("?")[0] === ev.url.split("?")[0]) return true;
      if (k.date && ev.date && k.date !== ev.date) return false;
      const kfp = titleFingerprint(k.title);
      if (fp === kfp && fp.length >= 4) return true;
      if (k.date && ev.date && k.date === ev.date) {
        if (fp.length >= 6 && kfp.length >= 6 && (fp.includes(kfp) || kfp.includes(fp))) return true;
        // Same day + shared distinctive English/Chinese phrase (e.g. From Hangzhou to Silicon Valley)
        const enA = (ev.title.match(/[a-z]{5,}/gi) || []).map((s) => s.toLowerCase());
        const enB = new Set((k.title.match(/[a-z]{5,}/gi) || []).map((s) => s.toLowerCase()));
        if (enA.length >= 2 && enA.filter((w) => enB.has(w)).length >= 2) return true;
      }
      return diceSimilarity(fp, kfp) >= 0.72;
    });

    if (!dup) {
      kept.push({ ...ev, altSources: [] });
    } else {
      // Merge richer fields into kept event
      if (!dup.coverUrl && ev.coverUrl) dup.coverUrl = ev.coverUrl;
      if ((!dup.summary || dup.summary.length < 15) && ev.summary) dup.summary = ev.summary;
      if ((dup.feeType === "待确认" || !dup.feeText) && ev.feeType !== "待确认") {
        dup.feeText = ev.feeText;
        dup.feeType = ev.feeType;
      }
      if (dup.venue.includes("见报名页") && !ev.venue.includes("见报名页")) {
        dup.venue = ev.venue;
        dup.district = ev.district;
      }
      if (ev.url && ev.url !== dup.url) {
        dup.altSources.push({ sourceName: ev.sourceName, url: ev.url });
      }
    }
  }
  return kept;
}
