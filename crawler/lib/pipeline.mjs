import {
  calibrateEventScores,
  isNonHangzhouVenue,
  isOnlineOrNoiseEvent,
  isTargetEvent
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
  PAST_RECAP_RE
} from "../sources/_filters.mjs";

/**
 * Single source of truth for L0–L5 thresholds (synced to frontend via build-bundle.mjs).
 */
export const PIPELINE_RULES = {
  featuredMinScore: 75,
  featuredMinCompleteness: 4,
  featuredAllowedTiers: ["A", "B"],
  allMinCompleteness: 2,
  tierDLowCompletenessCap: 70,
  tierDLowCompletenessThreshold: 3,
  tierAMaxBeforeComplete: 90,
  missingVenueCap: 78,
  traditionalForumCap: 74,
  maxScore: 96,
  staleZeroRunAlertThreshold: 6,
  syncHoursBj: ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"]
};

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
  if (/^(?:manual|luma|lianpu|huodongxing|official|modelscope)$/i.test(sid)) return "A";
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

  const hay = `${ev.title || ""} ${ev.summary || ""}`;
  if (
    /华商创新论坛|年度颁奖盛典|行业协会年会|商会年会|企业家年会|颁奖典礼|表彰大会/.test(hay)
  ) {
    scoreCap = Math.min(scoreCap, PIPELINE_RULES.traditionalForumCap);
    scoreCapReasons.push("传统商业泛论坛（≤74）");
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
  const comp = typeof ev.completeness === "number" ? ev.completeness : computeCompleteness(ev).score;
  const hasDate = isValidIsoDate(ev.date);
  const endStr = isValidIsoDate(ev.endDate) ? ev.endDate : hasDate ? ev.date : null;
  const isUpcoming = hasDate && endStr >= todayStr;
  const overall = ev.overallScore ?? 0;

  if (
    isUpcoming &&
    comp >= PIPELINE_RULES.featuredMinCompleteness &&
    overall >= PIPELINE_RULES.featuredMinScore &&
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
