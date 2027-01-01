import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HUB_ZONES, calibrateEventScores, toIsoDate } from "./normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
const DEFAULT_MODEL = "deepseek-chat";
const DEFAULT_CACHE_PATH = path.resolve(__dirname, "../../data/llm-cache.json");
const CACHE_TTL_MS = 60 * 86400000;
const BATCH_SIZE = 6;
const TIMEOUT_MS = 45000;
const RETRY_BACKOFF_MS = 2000;
const CN_WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function getBeijingDateContext() {
  const bjNow = new Date(Date.now() + 8 * 3600 * 1000);
  const beijingDate = bjNow.toISOString().slice(0, 10);
  const weekday = CN_WEEKDAYS[bjNow.getUTCDay()] || "";
  return { beijingDate, weekday };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err, status) {
  if (status === 429 || (status >= 500 && status < 600)) return true;
  const name = String(err?.name || "");
  const msg = String(err?.message || "");
  return (
    name === "AbortError" ||
    name === "TimeoutError" ||
    /timeout|aborted|ECONNRESET|ETIMEDOUT|fetch failed|HTTP 429|HTTP 5\d\d/i.test(msg)
  );
}

function eventCacheHash(ev) {
  const payload = [
    ev.url || "",
    ev.title || "",
    ev.date || "",
    ev.venue || "",
    (ev.summary || "").slice(0, 180),
    ev.organizer || ""
  ].join("|");
  return crypto.createHash("sha1").update(payload).digest("hex").slice(0, 16);
}

function pruneCache(cacheObj, nowMs = Date.now()) {
  let pruned = 0;
  for (const [k, v] of Object.entries(cacheObj)) {
    const ts = v && v._cachedAt ? Date.parse(v._cachedAt) : NaN;
    if (Number.isFinite(ts) && nowMs - ts > CACHE_TTL_MS) {
      delete cacheObj[k];
      pruned++;
    }
  }
  return pruned;
}

function loadCache(cachePath) {
  if (!fs.existsSync(cachePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveCache(cachePath, cacheObj) {
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(cacheObj, null, 2), "utf8");
  } catch {
    // Non-fatal cache write error
  }
}

function clampScore(val, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function sanitizeTags(arr, fallback = []) {
  if (!Array.isArray(arr)) return fallback;
  return [...new Set(arr.map((t) => String(t || "").trim()).filter((t) => t && t.length <= 16))].slice(0, 3);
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
    throw new Error("LLM response did not contain valid JSON");
  }
}

function applyEnrichment(ev, item) {
  if (!item || typeof item !== "object") {
    return { ...ev, enrichedBy: ev.enrichedBy || "rules" };
  }

  const next = { ...ev };

  if (item.isSpam === true || item.isMarketingBait === true) {
    next.llmSpam = true;
    next.llmSpamReason = String(
      item.spamReason ||
        (item.isMarketingBait ? "LLM识别为营销引流/卖课/招商活动" : "LLM识别为营销/水会/非线下目标活动")
    ).slice(0, 80);
  }

  // Fill missing date if LLM extracted a valid ISO date (do NOT fabricate 09:00 start time)
  if (!next.date && item.date && typeof item.date === "string") {
    const iso = toIsoDate(item.date);
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      next.date = iso;
      next.endDate = next.endDate || iso;
      const tm = String(next.timeText || "").match(/(\d{1,2}):(\d{2})/);
      if (tm) {
        next.startAt = `${iso}T${tm[1].padStart(2, "0")}:${tm[2]}:00+08:00`;
        next.timeKnown = true;
      } else {
        next.startAt = null;
        next.timeKnown = false;
      }
      next.recordType = "event";
      next.contentType = "event";
    }
  }

  // Prefer LLM's hubZone when current hubZone is "其他片区" (or missing)
  if (item.hubZone && HUB_ZONES.includes(item.hubZone) && item.hubZone !== "其他片区") {
    if (!next.hubZone || next.hubZone === "其他片区") {
      next.hubZone = item.hubZone;
    }
  }

  // Fill missing/generic organizer
  if (
    item.organizer &&
    typeof item.organizer === "string" &&
    item.organizer.trim().length >= 2 &&
    (!next.organizer || /见原文|主办方|未知/.test(next.organizer))
  ) {
    next.organizer = item.organizer.trim().slice(0, 60);
  }

  // Refine dual-dimension scores & tags
  next.knowledgeScore = clampScore(item.knowledgeScore, next.knowledgeScore ?? 55);
  next.collabScore = clampScore(item.collabScore, next.collabScore ?? 50);
  next.knowledgeTags = sanitizeTags(item.knowledgeTags, next.knowledgeTags || []);
  next.collabTags = sanitizeTags(item.collabTags, next.collabTags || []);

  const hi = Math.max(next.knowledgeScore, next.collabScore);
  const lo = Math.min(next.knowledgeScore, next.collabScore);
  const calibrated = calibrateEventScores({
    ...next,
    overallScore: Math.max(0, Math.min(100, Math.round(hi * 0.65 + lo * 0.35)))
  });
  next.knowledgeScore = calibrated.knowledgeScore;
  next.collabScore = calibrated.collabScore;
  next.overallScore = calibrated.overallScore;
  next.qualityScore = calibrated.qualityScore;
  next.primaryIntent = calibrated.primaryIntent;
  next.qualityTier = calibrated.qualityTier;
  next.qualityHighlights = [...new Set([...next.knowledgeTags, ...next.collabTags])].slice(0, 3);

  if (item.audienceHint && typeof item.audienceHint === "string" && item.audienceHint.trim().length >= 4) {
    next.audienceHint = item.audienceHint.trim().slice(0, 40);
  }
  if (item.recommendReason && typeof item.recommendReason === "string" && item.recommendReason.trim().length >= 8) {
    next.recommendReason = item.recommendReason.trim().slice(0, 120);
  }

  next.enrichedBy = "llm";
  return next;
}

async function callOpenAICompatibleBatch(batch, { baseUrl, apiKey, model, timeoutMs }) {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const { beijingDate, weekday } = getBeijingDateContext();
  const compactItems = batch.map((ev) => ({
    id: ev.id,
    title: ev.title,
    date: ev.date || null,
    publishedAt: ev.publishedAt || null,
    venue: ev.venue || "",
    district: ev.district || "",
    hubZone: ev.hubZone || "",
    organizer: ev.organizer || "",
    category: ev.category || "",
    summary: (ev.summary || "").slice(0, 220),
    tags: (ev.tags || []).slice(0, 6)
  }));

  const systemPrompt = [
    "你是「AIMEET / 杭见」编辑部的资深策展编辑，编辑视角聚焦「杭州 AI 前沿探索 + 35 岁以内年轻人的商务拓展与有趣线下活动」。",
    `当前北京时间：今天是 ${beijingDate}（${weekday}）。`,
    "请严格分析输入的杭州线下活动列表，输出纯 JSON 对象：{\"results\":[...]}，不要输出任何额外文字或注释。",
    "每个结果对象必须包含以下字段：",
    "- id: 原样返回输入中的 id",
    "- isSpam: boolean（独立质量与反营销质检）。若为以下任一情况必须判为 true：(1) 变相卖课/引流课/训练营试听（如「7天免费听」「免费试听」「领航就业」「零基础转行」「高薪就业」「AI漫剧/短视频带货」「9.9元/1元体验课」「扫码领资料」「免费领课」「保底接单」「引流卖课」）；(2) 招商加盟、代理商招募、经销商大会、招商项目、量化荐股、炒股、炒币、财富自由、财税筹划、保险/理财推介、私域变现引流、流量密码、起号变现、考证培训班、行业水榜评选；(3) 挂名线下实为纯线上直播/Webinar/卖课引流会（如地点仅写「杭州（详见活动行）」且无真实场馆与主办方）；(4) 已结束/已落幕/已揭牌且无后续参与入口的纯新闻通稿、往期活动回顾/纪念视频/复盘感想贴；(5) 非杭州举办的线下活动。注意：正规付费局一律判为 false（包括收费实操工作坊、付费峰会早鸟票、AA制 Coffee Chat/饭局/茶局、黑客松、Demo Day、跨境出海与增长沙龙、读书会/设计沙龙/播客线下等）",
    "- isMarketingBait: boolean（若属于上述(1)(2)(3)类营销引流/卖课/招商/荐股/水会，设为 true，否则 false）",
    "- spamReason: string（非垃圾填空字符串）",
    `- date: string 或 null。当原 date 为 null（未定日期的社媒线索）时，请结合今天 ${beijingDate}（${weekday}）与该条目的 publishedAt（若有），积极将标题/摘要中的相对日期或简写日期（如「今天」「明天」「后天」「本周六」「周日」「下周三」「12月18日」「12.19」）准确换算为精确的 YYYY-MM-DD（以便将真实近期活动升级到正式日程）；若完全无法推断则返回 null`,
    `- hubZone: 必须是以下 6 个之一：${HUB_ZONES.join("、")}`,
    "- organizer: string（若原主办方模糊且文本能看出真实主办方则补全，否则保持原值）",
    "- knowledgeScore: 0-100 整数（衡量「拓视野/学干货」：AI 前沿实战、实操工作坊、技术深度、硬件/具身、出海/DTC增长实战、学术前沿、有趣跨界洞察）",
    "- collabScore: 0-100 整数（衡量「找合作/见同频年轻人」：35岁内年轻创业者/AI 商业化/OPC/跨境出海/增长操盘手/年轻主理人小局、路演/投融资、破冰饭局/茶局/有趣跨界沙龙）",
    "  评分准则：(a) 对 35 岁以内年轻创业者、AI 商业化、OPC、跨境出海、增长操盘手、年轻主理人小局与有趣跨界沙龙（读书会、思想/设计/文创沙龙、播客线下、主题饭局/茶局）积极给高分（70-95）；(b) 对传统政企/老牌商会/45岁+领导念稿峰会/年度颁奖盛典/表彰大会/老字号年会/政务培训等传统局，必须将 knowledgeScore 和 collabScore 均压到 <= 65（若非纯招商水会可保留 isSpam: false）",
    "- knowledgeTags: 最多 3 个简短中文标签（如 实操工作坊、技术深度、出海增长、硬件/具身、学术前沿、行业洞察）",
    "- collabTags: 最多 3 个简短中文标签（如 青年商务、创始人/决策者、路演/投融资、主理人闭门、有趣小局、生态合作）",
    "- audienceHint: 1 句简短中文（写清适合哪类 35 岁内年轻从业者/创业者/商务拓圈人群，22字以内）",
    "- recommendReason: 1 句凝练的编辑推荐语（解释为何值得年轻人去、能学到什么或见到什么人，48字以内，避免空洞套话）"
  ].join("\n");

  const body = {
    model,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: JSON.stringify({ events: compactItems }) }
    ]
  };

  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let status = 0;
    try {
      let res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      });

      // Fallback without response_format for providers/models that reject json_object
      if (!res.ok && res.status === 400) {
        const fallbackBody = { ...body };
        delete fallbackBody.response_format;
        res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(fallbackBody),
          signal: AbortSignal.timeout(timeoutMs)
        });
      }

      status = res.status;
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 160)}`);
        if (attempt === 0 && isRetryableError(err, status)) {
          lastErr = err;
          await sleep(RETRY_BACKOFF_MS);
          continue;
        }
        throw err;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || "";
      const parsed = extractJsonObject(content);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.results) ? parsed.results : [];
      return new Map(list.filter((x) => x && x.id).map((x) => [x.id, x]));
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && isRetryableError(err, status)) {
        await sleep(RETRY_BACKOFF_MS);
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error("LLM batch request failed");
}

/**
 * Optional OpenAI-compatible LLM enrichment for Hangzhou events.
 * Supports DeepSeek, DashScope/Qwen, Moonshot/Kimi, Zhipu GLM, Volcengine/Doubao, SiliconFlow.
 * Gracefully degrades to rules-only with zero errors when LLM_API_KEY is unset.
 */
export async function enrichEventsWithLLM(events = [], options = {}) {
  const apiKey = String(options.apiKey ?? process.env.LLM_API_KEY ?? "").trim();
  const baseUrl = String(options.baseUrl ?? process.env.LLM_BASE_URL ?? DEFAULT_BASE_URL).trim() || DEFAULT_BASE_URL;
  const model = String(options.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const cachePath = options.cachePath || DEFAULT_CACHE_PATH;
  const batchSize = Math.max(1, Math.min(15, Number(options.batchSize || BATCH_SIZE)));
  const timeoutMs = Math.max(5000, Number(options.timeoutMs || TIMEOUT_MS));
  const maxNewEvents = Math.max(1, Number(options.maxNewEvents || 80));

  if (!apiKey) {
    return {
      events: events.map((ev) => ({ ...ev, enrichedBy: ev.enrichedBy || "rules" })),
      stats: {
        enabled: false,
        baseUrl: null,
        model: null,
        cached: 0,
        enriched: 0,
        filteredSpam: 0,
        errors: []
      }
    };
  }

  const cache = loadCache(cachePath);
  const prunedCount = pruneCache(cache);
  const hashById = new Map();
  const toFetch = [];
  let cachedCount = 0;

  for (const ev of events) {
    const h = eventCacheHash(ev);
    hashById.set(ev.id, h);
    if (cache[h]) {
      cachedCount++;
    } else if (toFetch.length < maxNewEvents) {
      toFetch.push(ev);
    }
  }

  const errors = [];
  let newlyEnriched = 0;

  for (let i = 0; i < toFetch.length; i += batchSize) {
    const batch = toFetch.slice(i, i + batchSize);
    try {
      const resultMap = await callOpenAICompatibleBatch(batch, {
        baseUrl,
        apiKey,
        model,
        timeoutMs
      });
      for (const ev of batch) {
        const resItem = resultMap.get(ev.id);
        if (resItem) {
          cache[hashById.get(ev.id)] = {
            ...resItem,
            _cachedAt: new Date().toISOString(),
            _model: model
          };
          newlyEnriched++;
        }
      }
    } catch (err) {
      errors.push(`Batch ${Math.floor(i / batchSize) + 1}: ${err.message}`);
    }
  }

  if (newlyEnriched > 0 || prunedCount > 0) {
    saveCache(cachePath, cache);
  }

  let filteredSpam = 0;
  const output = [];
  for (const ev of events) {
    const cachedItem = cache[hashById.get(ev.id)];
    const enriched = cachedItem ? applyEnrichment(ev, cachedItem) : { ...ev, enrichedBy: "rules" };
    if (enriched.llmSpam) {
      filteredSpam++;
      continue;
    }
    output.push(enriched);
  }

  return {
    events: output,
    stats: {
      enabled: true,
      baseUrl,
      model,
      cached: cachedCount,
      enriched: newlyEnriched,
      pruned: prunedCount,
      filteredSpam,
      errors
    }
  };
}
