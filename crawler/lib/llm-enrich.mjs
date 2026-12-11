import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HUB_ZONES, toIsoDate } from "./normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
const DEFAULT_MODEL = "deepseek-chat";
const DEFAULT_CACHE_PATH = path.resolve(__dirname, "../../data/llm-cache.json");

function eventCacheHash(ev) {
  const payload = [
    ev.title || "",
    ev.date || "",
    ev.venue || "",
    (ev.summary || "").slice(0, 180),
    ev.organizer || ""
  ].join("|");
  return crypto.createHash("sha1").update(payload).digest("hex").slice(0, 16);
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

  if (item.isSpam === true) {
    next.llmSpam = true;
    next.llmSpamReason = String(item.spamReason || "LLM识别为营销/水会/非线下目标活动").slice(0, 80);
  }

  // Fill missing date if LLM extracted a valid ISO date
  if (!next.date && item.date && typeof item.date === "string") {
    const iso = toIsoDate(item.date);
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      next.date = iso;
      next.endDate = next.endDate || iso;
      next.startAt = `${iso}T09:00:00+08:00`;
      next.recordType = "event";
      next.contentType = "event";
    }
  }

  // Refine hubZone if valid
  if (item.hubZone && HUB_ZONES.includes(item.hubZone)) {
    if (next.hubZone === "其他片区" || item.hubZone !== "其他片区") {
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
  next.overallScore = Math.max(0, Math.min(100, Math.round(hi * 0.65 + lo * 0.35)));
  next.qualityScore = next.overallScore;
  next.primaryIntent =
    next.knowledgeScore - next.collabScore >= 10
      ? "knowledge"
      : next.collabScore - next.knowledgeScore >= 10
      ? "collab"
      : "both";
  next.qualityTier = next.overallScore >= 76 ? "精选" : next.overallScore >= 60 ? "优质" : "常规";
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
  const compactItems = batch.map((ev) => ({
    id: ev.id,
    title: ev.title,
    date: ev.date || null,
    venue: ev.venue || "",
    district: ev.district || "",
    hubZone: ev.hubZone || "",
    organizer: ev.organizer || "",
    category: ev.category || "",
    summary: (ev.summary || "").slice(0, 220),
    tags: (ev.tags || []).slice(0, 6)
  }));

  const systemPrompt = [
    "你是「杭见」——杭州科技、创业与产业活动策展编辑部的资深编辑。",
    "请严格分析输入的杭州线下活动列表，输出纯 JSON 对象：{\"results\":[...]}，不要输出任何额外文字或注释。",
    "每个结果对象必须包含以下字段：",
    "- id: 原样返回输入中的 id",
    "- isSpam: boolean。若为招商加盟、代理分销、财税卖课、私域割韭菜、副业变现引流、纯线上直播/Webinar，则 true；正常创业/路演/主理人/产业对接/技术/学术线下活动一律 false",
    "- spamReason: string（非垃圾填空字符串）",
    "- date: string 或 null。若原 date 为空但标题/摘要明确包含具体活动日期，补全为 YYYY-MM-DD，否则 null",
    `- hubZone: 必须是以下 6 个之一：${HUB_ZONES.join("、")}`,
    "- organizer: string（若原主办方模糊且文本能看出真实主办方则补全，否则保持原值）",
    "- knowledgeScore: 0-100 整数（衡量「拓视野/学干货」：实操工作坊、技术深度、硬件/具身、学术前沿、行业洞察）",
    "- collabScore: 0-100 整数（衡量「找合作/见人脉」：创始人/决策者、路演/投融资、产业对接、主理人闭门、生态合作）",
    "- knowledgeTags: 最多 3 个简短中文标签（如 实操工作坊、技术深度、行业洞察、硬件/具身、学术前沿）",
    "- collabTags: 最多 3 个简短中文标签（如 创始人/决策者、路演/投融资、产业对接、主理人闭门、生态合作）",
    "- audienceHint: 1 句简短中文（适合谁去，18字以内）",
    "- recommendReason: 1 句凝练的编辑推荐语（解释为何值得去，45字以内，避免空洞套话）"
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

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || "";
  const parsed = extractJsonObject(content);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.results) ? parsed.results : [];
  return new Map(list.filter((x) => x && x.id).map((x) => [x.id, x]));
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
  const batchSize = Math.max(1, Math.min(15, Number(options.batchSize || 8)));
  const timeoutMs = Math.max(5000, Number(options.timeoutMs || 30000));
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

  if (newlyEnriched > 0) {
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
      filteredSpam,
      errors
    }
  };
}
