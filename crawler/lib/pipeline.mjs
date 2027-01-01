import {
  calibrateEventScores,
  isNonHangzhouVenue,
  isOnlineOrNoiseEvent,
  isTargetEvent,
  parseDateRangeFromTimeText
} from "./normalize.mjs";
import {
  isConcludedNewsLead,
  isNonActionableLead,
  isSocialChannelItem,
  isValidIsoDate
} from "./leads.mjs";
import {
  isMarketingBait,
  isSocialChatterNoise,
  PAST_RECAP_RE,
  TRADITIONAL_OLD_GUARD_RE,
  isPureLiteraryClub
} from "../sources/_filters.mjs";

/**
 * Single source of truth for L0–L5 thresholds (synced to frontend via build-bundle.mjs).
 */
export const PIPELINE_RULES = {
  featuredMinScore: 70,
  featuredMinScoreIncomplete: 80,
  featuredMinCompleteness: 3,
  featuredMaxHorizonDays: 30,
  featuredMaxSpanDays: 30,
  featuredMaxPerOrganizer: 2,
  featuredMaxCount: 10,
  featuredAllowedTiers: ["A", "B"],
  allMinCompleteness: 2,
  tierDLowCompletenessCap: 70,
  tierDLowCompletenessThreshold: 3,
  tierAMaxBeforeComplete: 90,
  missingVenueCap: 78,
  traditionalForumCap: 66,
  literaryClubCap: 66,
  maxScore: 96,
  staleZeroRunAlertThreshold: 6,
  syncHoursBj: ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"]
};

const FEATURED_LEAD_GEN_NOISE_RE = /板块波动|机会在哪|智能体获客|AI获客|获客实战/i;
const FEATURED_SERIES_STRIP_RE =
  /第[一二三四五六七八九十\d]+期|第[一二三四五六七八九十\d]+季|\bS\d+\b|Phase\s*\d+|[\s：:｜|\-—·•()（）]+/gi;

function dayDiffInclusive(startIso, endIso) {
  const sMs = Date.parse(`${startIso}T00:00:00+08:00`);
  const eMs = Date.parse(`${endIso}T00:00:00+08:00`);
  if (!Number.isFinite(sMs) || !Number.isFinite(eMs)) return 0;
  return Math.round((eMs - sMs) / 86400000);
}

function isVerifiedOrganizer(org = "") {
  const s = String(org || "").trim();
  if (!s || s === "主办方待核实") return false;
  if (/待核实|见原文|未知来源/.test(s)) return false;
  return true;
}

function buildFeaturedSeriesKey(title = "") {
  return String(title || "")
    .toLowerCase()
    .replace(FEATURED_SERIES_STRIP_RE, "")
    .trim();
}

function normalizeOrganizerKey(org = "") {
  return String(org || "")
    .toLowerCase()
    .replace(/[\s/·•()（）]+/g, "")
    .trim();
}

export const TIER_LABELS = {
  A: "官方",
  B: "社区",
  C: "媒体",
  D: "社媒"
};

const TIER_RANK = { A: 4, B: 3, C: 2, D: 1 };

/**
 * L0: Resolve source reliability tier (A / B / C / D).
 */
export function resolveSourceTier(ev = {}, sourceTierMap = {}) {
  if (ev.tier && TIER_RANK[ev.tier]) return ev.tier;
  const sid = String(ev.sourceId || "").toLowerCase();
  if (sourceTierMap[sid] && TIER_RANK[sourceTierMap[sid]]) return sourceTierMap[sid];
  if (/^(?:manual|luma|lianpu|huodongxing|official|modelscope|cifnews|baijing|hz-venues)$/i.test(sid)) return "A";
  if (/^(?:douban-hz)$/i.test(sid)) return "B";
  const sig = `${ev.sourceName || ""} ${ev.url || ""}`;
  if (/lu\.ma|luma\.com|lianpu\.com|huodongxing\.com|gdg\.community\.dev|modelscope\.cn|cloud\.tencent\.com|forum\.trae\.cn|qishifu\.ai/i.test(sig)) {
    return "A";
  }
  if (/^(?:waytoagi|extra-platforms|extraplatforms)$/i.test(sid)) {
    if (/掘金|juejin|bonjour|agicamp|bagevent|百格/i.test(sig)) return "A";
    if (/datawhale|waytoagi|eleduck|v2ex|豆瓣/i.test(sig)) return "B";
    if (/媒体|快讯|rss|36氪|量子位|infoq|霞光社|新华网|凤凰网|世界浙商网|中华网|17173|rceo/i.test(sig)) return "C";
    return "B";
  }
  if (/^(?:news|hangzhou-hubs)$/i.test(sid) || ev.channel === "news") return "C";
  if (/^(?:x|xiaohongshu|wechat)$/i.test(sid) || isSocialChannelItem(ev)) return "D";
  return "C";
}

function hasSpecificVenue(venue = "") {
  const v = String(venue || "").trim();
  if (!v || v.length < 4) return false;
  if (/详见|见报名页|见原文|待定|待核实|未知|^杭州市?区?$|^杭州$|^浙江省?杭州市?$/.test(v)) return false;
  return true;
}

function hasSpecificTime(ev = {}) {
  if (ev.timeText && /\d{1,2}:\d{2}/.test(String(ev.timeText))) return true;
  if (ev.timeKnown === true && ev.startAt && !/T09:00:00\+08:00$/.test(String(ev.startAt))) return true;
  return false;
}

function hasFeeInfo(ev = {}) {
  const ft = String(ev.feeType || "").trim();
  const tx = String(ev.feeText || "").trim();
  if (ft && ft !== "待确认" && ft !== "未知") return true;
  if (tx && !/待确认|未知|未公布|详见/.test(tx)) return true;
  return false;
}

function hasDirectRegistrationUrl(url = "") {
  const u = String(url || "").trim();
  if (!/^https?:\/\//i.test(u)) return false;
  if (/news\.google\.com|bing\.com\/search/i.test(u)) return false;
  return true;
}

/**
 * L2: Information completeness score (0–5) with explicit missing fields.
 */
export function computeCompleteness(ev = {}) {
  const checks = [
    { key: "date", label: "日期", ok: isValidIsoDate(ev.date) },
    { key: "time", label: "时间段", ok: hasSpecificTime(ev) },
    { key: "venue", label: "具体场地", ok: hasSpecificVenue(ev.venue) },
    { key: "fee", label: "费用", ok: hasFeeInfo(ev) },
    { key: "url", label: "直达报名链接", ok: hasDirectRegistrationUrl(ev.url) }
  ];
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  const score = checks.length - missing.length;
  return {
    score,
    max: 5,
    missing,
    fields: Object.fromEntries(checks.map((c) => [c.key, c.ok]))
  };
}

/**
 * L1: Hard filter gate. Returns { pass: boolean, reason: string | null }.
 */
export function evaluateL1HardFilter(ev = {}, ctx = {}) {
  const { todayStr, minMs, maxMs, minLeadMs, todayMs } = ctx;
  const title = ev.title || "";
  const venue = ev.venue || "";
  const summary = ev.summary || "";
  const organizer = ev.organizer || "";

  if (ev.mode === "线上" || ev.district === "线上") {
    return { pass: false, reason: "纯线上活动" };
  }
  if (isNonHangzhouVenue(title, venue, summary)) {
    return { pass: false, reason: "非杭州城市" };
  }
  if (isMarketingBait(title, summary, organizer)) {
    return { pass: false, reason: "营销引流/卖课" };
  }
  if (isSocialChatterNoise(title, summary)) {
    return { pass: false, reason: "社媒闲聊/打卡" };
  }
  if (PAST_RECAP_RE.test(title) && !isValidIsoDate(ev.date)) {
    return { pass: false, reason: "已结束回顾" };
  }
  if (isOnlineOrNoiseEvent(title, venue, summary)) {
    return { pass: false, reason: "线上或低质噪声" };
  }
  if (ev.date && Number.isFinite(minMs) && Number.isFinite(maxMs)) {
    const startMs = new Date(`${ev.date}T00:00:00+08:00`).getTime();
    const endMs = new Date(`${ev.endDate || ev.date}T00:00:00+08:00`).getTime();
    if ((!Number.isNaN(endMs) && endMs < minMs) || (!Number.isNaN(startMs) && startMs > maxMs)) {
      return { pass: false, reason: "超出时间窗口" };
    }
  } else if (!ev.date && ev.publishedAt && Number.isFinite(minLeadMs) && Number.isFinite(todayMs)) {
    const pMs = new Date(`${ev.publishedAt}T00:00:00+08:00`).getTime();
    if (!Number.isNaN(pMs) && (pMs < minLeadMs || pMs > todayMs + 2 * 86400000)) {
      return { pass: false, reason: "线索发布时间过久" };
    }
  }
  if (isConcludedNewsLead(ev)) {
    return { pass: false, reason: "已落幕新闻/回顾" };
  }
  if (ev.recordType === "lead" && isNonActionableLead(ev, todayStr)) {
    return { pass: false, reason: "纯行业新闻或非活动线索" };
  }
  if (
    ev.sourceId !== "manual" &&
    ev.sourceId !== "hangzhou-hubs" &&
    !isTargetEvent(title, summary, ev.tags)
  ) {
    return { pass: false, reason: "非科技/创业/产业主题" };
  }
  return { pass: true, reason: null };
}

/**
 * L4: Calibrate scores with tier & completeness anti-inflation caps.
 */
export function calibrateWithTier(ev = {}, sourceTierMap = {}) {
  const tier = resolveSourceTier(ev, sourceTierMap);
  const tierLabel = TIER_LABELS[tier] || "社区";
  const completeness = computeCompleteness(ev);
  const base = calibrateEventScores({ ...ev, _scoreCalibrated: Boolean(ev._scoreCalibrated) });

  let overallScore = base.overallScore;
  let knowledgeScore = base.knowledgeScore;
  let collabScore = base.collabScore;
  let scoreCap = PIPELINE_RULES.maxScore;
  const scoreCapReasons = [];

  if (!completeness.fields.venue) {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.missingVenueCap);
    scoreCapReasons.push("缺具体场地（≤78）");
  }
  if (tier === "C") {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.missingVenueCap);
    scoreCapReasons.push("媒体报道源（≤78）");
  }
  if (tier === "D" && completeness.score < PIPELINE_RULES.tierDLowCompletenessThreshold) {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.tierDLowCompletenessCap);
    scoreCapReasons.push(`社媒源且完整度 ${completeness.score}/5（≤70）`);
  }
  if (!(tier === "A" && completeness.score === 5)) {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.tierAMaxBeforeComplete);
    if (overallScore > PIPELINE_RULES.tierAMaxBeforeComplete) {
      scoreCapReasons.push("仅官方源且信息完整 5/5 可超 90");
    }
  }

  const hay = `${ev.title || ""} ${ev.summary || ""} ${ev.organizer || ""}`;
  if (TRADITIONAL_OLD_GUARD_RE.test(hay)) {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.traditionalForumCap);
    scoreCapReasons.push("传统政企/老牌商会/表彰大会（≤66）");
  }
  if (isPureLiteraryClub(ev.title, ev.summary)) {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.literaryClubCap);
    scoreCapReasons.push("纯文艺读书/新书分享会（≤66，留全部日程）");
  }

  const wasCapped = overallScore > scoreCap;
  if (overallScore > scoreCap) overallScore = scoreCap;
  if (knowledgeScore > scoreCap) knowledgeScore = scoreCap;
  if (collabScore > scoreCap) collabScore = scoreCap;

  return {
    ...base,
    tier,
    tierLabel,
    completeness: completeness.score,
    completenessMax: completeness.max,
    completenessMissing: completeness.missing,
    completenessFields: completeness.fields,
    knowledgeScore,
    collabScore,
    overallScore,
    qualityScore: overallScore,
    scoreCap,
    scoreCapped: wasCapped,
    scoreCapReasons
  };
}

/**
 * Check whether an event is cross-verified by any Tier A or B source.
 */
function isCrossVerifiedAB(ev = {}, sourceTierMap = {}) {
  if (ev.tier === "A" || ev.tier === "B") return true;
  const alts = Array.isArray(ev.altSources) ? ev.altSources : [];
  return alts.some((a) => {
    const t = resolveSourceTier({ sourceName: a.sourceName, url: a.url }, sourceTierMap);
    return t === "A" || t === "B";
  });
}

/**
 * L5: Publish bucket classification.
 * Returns "featured" | "all" | "lead" | "drop"
 */
export function classifyPublishBucket(ev = {}, todayStr, sourceTierMap = {}) {
  const tier = ev.tier || resolveSourceTier(ev, sourceTierMap);
  const compObj = computeCompleteness(ev);
  const comp = typeof ev.completeness === "number" ? ev.completeness : compObj.score;
  const fields =
    ev.completenessFields && typeof ev.completenessFields === "object"
      ? {
          date: Boolean(ev.completenessFields.date && compObj.fields.date),
          venue: Boolean(ev.completenessFields.venue && compObj.fields.venue),
          url: Boolean(ev.completenessFields.url && compObj.fields.url)
        }
      : compObj.fields;
  const hasCoreFields = Boolean(fields.date && fields.venue && fields.url);
  const hasDate = isValidIsoDate(ev.date);
  const endStr = isValidIsoDate(ev.endDate) ? ev.endDate : hasDate ? ev.date : null;
  const isUpcoming = hasDate && endStr >= todayStr;
  const overall = ev.overallScore ?? 0;
  const isSoldOut = String(ev.registrationStatus || "").trim() === "报名已满";
  const hay = `${ev.title || ""} ${ev.summary || ""} ${ev.organizer || ""}`;
  const isOldGuard = TRADITIONAL_OLD_GUARD_RE.test(hay);
  const isLiteraryClub = isPureLiteraryClub(ev.title, ev.summary);
  const isLeadGenNoise = FEATURED_LEAD_GEN_NOISE_RE.test(ev.title || "");

  const horizonOk =
    !hasDate ||
    !isValidIsoDate(todayStr) ||
    dayDiffInclusive(todayStr, ev.date) <= PIPELINE_RULES.featuredMaxHorizonDays;
  const spanOk =
    !hasDate ||
    (dayDiffInclusive(ev.date, endStr) <= PIPELINE_RULES.featuredMaxSpanDays &&
      (!isValidIsoDate(todayStr) || dayDiffInclusive(todayStr, ev.date) >= -14));

  const scoreOk =
    comp >= 4
      ? overall >= PIPELINE_RULES.featuredMinScore
      : comp === 3
      ? overall >= PIPELINE_RULES.featuredMinScoreIncomplete && isVerifiedOrganizer(ev.organizer)
      : false;

  if (
    isUpcoming &&
    horizonOk &&
    spanOk &&
    hasCoreFields &&
    comp >= PIPELINE_RULES.featuredMinCompleteness &&
    scoreOk &&
    !isSoldOut &&
    !isOldGuard &&
    !isLiteraryClub &&
    !isLeadGenNoise &&
    isCrossVerifiedAB({ ...ev, tier }, sourceTierMap)
  ) {
    return "featured";
  }

  if (comp >= PIPELINE_RULES.allMinCompleteness) {
    return "all";
  }

  if (!hasDate && (tier === "D" || isSocialChannelItem(ev))) {
    return "lead";
  }

  return "drop";
}

/**
 * Collection-level curation for "featured":
 * - Deduplicates repeated series installments (keeps earliest upcoming 1 per series)
 * - Limits each organizer to PIPELINE_RULES.featuredMaxPerOrganizer slots
 * - Caps total featured items at PIPELINE_RULES.featuredMaxCount
 * Demoted items stay in "all" (never dropped).
 */
export function applyFeaturedCuration(items = [], todayStr = null, _sourceTierMap = {}) {
  const candidates = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item && item.publishBucket === "featured");

  candidates.sort((a, b) => {
    const sc = (b.item.overallScore ?? 0) - (a.item.overallScore ?? 0);
    if (sc !== 0) return sc;
    const cc = (b.item.completeness ?? 0) - (a.item.completeness ?? 0);
    if (cc !== 0) return cc;
    const da = a.item.date || "9999-99-99";
    const db = b.item.date || "9999-99-99";
    return da.localeCompare(db);
  });

  const keepIdx = new Set();
  const seenSeries = new Set();
  const orgCounts = new Map();

  for (const { item, idx } of candidates) {
    if (keepIdx.size >= PIPELINE_RULES.featuredMaxCount) break;

    const seriesKey = buildFeaturedSeriesKey(item.title);
    if (seriesKey && seenSeries.has(seriesKey)) continue;

    const orgKey = isVerifiedOrganizer(item.organizer) ? normalizeOrganizerKey(item.organizer) : "";
    if (orgKey && (orgCounts.get(orgKey) || 0) >= PIPELINE_RULES.featuredMaxPerOrganizer) continue;

    keepIdx.add(idx);
    if (seriesKey) seenSeries.add(seriesKey);
    if (orgKey) orgCounts.set(orgKey, (orgCounts.get(orgKey) || 0) + 1);
  }

  return items.map((item, idx) => {
    if (item && item.publishBucket === "featured" && !keepIdx.has(idx)) {
      return { ...item, publishBucket: "all" };
    }
    return item;
  });
}


export const PLATFORM_ORGANIZER_RE =
  /^(?:douban|豆瓣|豆瓣同城|活动行|活动行主办方|联谱|联谱收录主办方|luma|luma\s*主理人|eventbrite|x|twitter|小红书|公众号|全网情报|杭见采集|未知来源|主办方见原文|详见原文)$/i;

export const SPECULATIVE_REASON_RE =
  /适合带项目|主理人闭门|直连一线|高密度社交|深度合作对接/;

/**
 * Detect whether timeText is actually a stray crawl-moment timestamp:
 * - within ±30 min of refMs, OR
 * - a full `YYYY-MM-DD HH:MM` timestamp with an unrounded minute (not a multiple of 5, e.g. :43, :57)
 */
export function isLikelyCrawlTimestamp(timeText = "", refMs = Date.now()) {
  const s = String(timeText || "").trim();
  const m = s.match(/^(202\d)[-/.](\d{1,2})[-/.](\d{1,2})\s+(\d{1,2}):(\d{2})$/);
  if (!m) return false;
  const minute = Number(m[5]);
  if (minute % 5 !== 0) return true;
  const iso = `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}T${String(m[4]).padStart(2, "0")}:${m[5]}:00+08:00`;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && Math.abs(refMs - ts) <= 30 * 60 * 1000;
}

/**
 * Validate event data trustworthiness (used in tests and post-crawl audits).
 * Fails if:
 * - completeness < 3 or tier === "D" contains speculative inference in recommendReason
 * - organizer is a bare platform name (e.g. "Douban", "活动行")
 * - explicit date inside timeText contradicts ev.date
 */
export function validateEventTrustworthiness(ev = {}, { nowMs = Date.now() } = {}) {
  const errors = [];
  const tier = ev.tier || resolveSourceTier(ev);
  const comp = typeof ev.completeness === "number" ? ev.completeness : computeCompleteness(ev).score;

  if ((comp < 3 || tier === "D") && SPECULATIVE_REASON_RE.test(String(ev.recommendReason || ""))) {
    errors.push(`speculative_reason_on_low_trust: tier=${tier} completeness=${comp}`);
  }

  const org = String(ev.organizer || "").trim();
  if (PLATFORM_ORGANIZER_RE.test(org)) {
    errors.push(`platform_as_organizer: "${org}"`);
  }

  if (isLikelyCrawlTimestamp(ev.timeText, nowMs)) {
    errors.push(`crawl_timestamp_in_timeText: "${ev.timeText}"`);
  }

  if (ev.date && ev.timeText) {
    const parsed = parseDateRangeFromTimeText(ev.timeText, ev.date);
    if (parsed.date && parsed.date !== ev.date) {
      errors.push(`date_timeText_mismatch: date=${ev.date} vs timeText=${parsed.date}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Sanitize & reconcile date/timeText consistency and guard recommendReason / organizer.
 */
export function sanitizeEventTrustworthiness(ev = {}, { todayStr = null, nowMs = Date.now() } = {}) {
  const next = { ...ev };

  // 1. Strip stray crawl-moment timestamps from timeText (and clear tainted date if date came from that crawl timestamp)
  if (isLikelyCrawlTimestamp(next.timeText, nowMs)) {
    const taintedDate = parseDateRangeFromTimeText(next.timeText, next.date || todayStr).date;
    const oldTimeText = next.timeText;
    next.timeText = "";
    next.timeKnown = false;
    next.startAt = null;
    if (next.sourceId === "huodongxing" && taintedDate && next.date === taintedDate) {
      next.dateUnverifiedReason = `原时间(${oldTimeText})疑似抓取时刻，日期已置为待核实`;
      next.date = null;
      next.endDate = null;
    }
  }

  // 2. Reconcile date & endDate with explicit date inside timeText
  if (next.timeText) {
    const parsed = parseDateRangeFromTimeText(next.timeText, next.date || todayStr);
    if (parsed.date) {
      if (!next.date || next.sourceId === "lianpu") {
        next.date = parsed.date;
        next.endDate = parsed.endDate || parsed.date;
      } else if (next.date !== parsed.date) {
        // Unresolvable contradiction: do NOT publish a wrong date; mark as unverified
        next.dateUnverifiedReason = `日期(${next.date})与时间文本(${next.timeText})不一致`;
        next.date = null;
        next.endDate = null;
        next.timeText = "";
        next.timeKnown = false;
        next.startAt = null;
      } else if (parsed.endDate && (!next.endDate || next.endDate < parsed.endDate)) {
        next.endDate = parsed.endDate;
      }
    }
  }

  // 3. Guard platform name masquerading as organizer
  const org = String(next.organizer || "").trim();
  if (!org || PLATFORM_ORGANIZER_RE.test(org)) {
    next.organizer = "主办方待核实";
  }

  // 4. Guard speculative recommendReason when completeness < 3 or tier === "D"
  const tier = next.tier || resolveSourceTier(next);
  const comp = typeof next.completeness === "number" ? next.completeness : computeCompleteness(next).score;
  if ((comp < 3 || tier === "D") && SPECULATIVE_REASON_RE.test(String(next.recommendReason || ""))) {
    next.recommendReason = `${next.sourceName || "活动来源"}发布的线下活动信息，具体议程与参与方式请以原文为准。`;
  }

  return next;
}
