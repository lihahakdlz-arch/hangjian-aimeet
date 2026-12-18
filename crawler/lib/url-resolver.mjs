import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText, mapPool } from "./http.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_URL_CACHE_PATH = path.resolve(__dirname, "../../data/url-cache.json");
const CACHE_MAX_AGE_MS = 60 * 86400 * 1000; // 60 days

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function isDirectNonGoogleUrl(candidate = "") {
  try {
    const u = new URL(String(candidate || "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "news.google.com" ||
      host === "google.com" ||
      host.endsWith(".google.com") ||
      host.endsWith(".gstatic.com")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractGoogleNewsArticleId(rawUrl = "") {
  try {
    const u = new URL(String(rawUrl || "").trim());
    if (u.hostname.toLowerCase() !== "news.google.com") return null;
    const m = u.pathname.match(/^\/(?:rss\/)?(?:articles|read)\/([A-Za-z0-9_-]{16,})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function isGoogleNewsUrl(rawUrl = "") {
  return Boolean(extractGoogleNewsArticleId(rawUrl));
}

/**
 * Path A: Fast offline base64/protobuf extraction for legacy CBMi... tokens.
 * Returns null for modern AU_yqL... encrypted tokens (which need batchexecute).
 */
export function tryOfflineBase64Decode(articleId = "") {
  if (!articleId || typeof articleId !== "string") return null;
  try {
    let b64 = articleId.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    const raw = Buffer.from(b64, "base64").toString("latin1");
    if (!raw || raw.includes("AU_yqL")) return null;

    // Extract first printable http(s) URL inside protobuf payload
    const hit = raw.match(/https?:\/\/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]{8,}/);
    if (!hit) return null;

    // Clean any trailing non-URL protobuf sentinel chars
    const cleaned = hit[0].replace(/[\x00-\x1f\x7f]+.*$/, "").trim();
    return isDirectNonGoogleUrl(cleaned) ? cleaned : null;
  } catch {
    return null;
  }
}

export function extractSgTsFromHtml(html = "") {
  const s = String(html || "");
  if (!s) return null;
  const sgMatch = s.match(/data-n-a-sg=["']([^"']+)["']/i);
  const tsMatch = s.match(/data-n-a-ts=["'](\d+)["']/i);
  if (sgMatch && tsMatch) {
    return { sg: sgMatch[1], ts: tsMatch[1] };
  }
  return null;
}

export function buildBatchExecutePayload(articleId, ts, sg) {
  const inner = JSON.stringify([
    "garturlreq",
    [
      [
        "zh-CN",
        "CN",
        ["FINANCE_TOP_INDICES", "WEB_TEST_1_0_0"],
        null,
        null,
        1,
        1,
        "CN:zh-Hans",
        null,
        180,
        null,
        null,
        null,
        null,
        null,
        0,
        null,
        null,
        [1608992183, 723341000]
      ],
      "zh-CN",
      "CN",
      1,
      [2, 3, 4, 8],
      1,
      0,
      "655000234",
      0,
      0,
      null,
      0
    ],
    articleId,
    Number(ts),
    sg
  ]);
  const outer = JSON.stringify([[["Fbv4je", inner, null, "generic"]]]);
  return new URLSearchParams({ "f.req": outer }).toString();
}

export function parseBatchExecuteResponse(text = "") {
  const raw = String(text || "");
  if (!raw) return null;

  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("[")) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) continue;
      for (const entry of parsed) {
        if (Array.isArray(entry) && entry[0] === "wrb.fr" && entry[1] === "Fbv4je" && typeof entry[2] === "string") {
          const inner = JSON.parse(entry[2]);
          if (Array.isArray(inner) && inner[0] === "garturlres" && typeof inner[1] === "string") {
            if (isDirectNonGoogleUrl(inner[1])) return inner[1];
          }
        }
      }
    } catch {
      // continue scanning lines
    }
  }

  // Fallback regex extraction if response framing varies
  const fallback = raw.match(/\\"garturlres\\",\\"(https?:[^"\\]+)\\"/);
  if (fallback) {
    const unescaped = fallback[1]
      .replace(/\\\//g, "/")
      .replace(/\\u003d/gi, "=")
      .replace(/\\u0026/gi, "&");
    if (isDirectNonGoogleUrl(unescaped)) return unescaped;
  }

  return null;
}

/**
 * Path B: Network decode for modern AU_yqL... Google News URLs via batchexecute.
 */
async function resolveViaNetwork(articleId, { timeoutMs = 8000 } = {}) {
  const articleUrl = `https://news.google.com/articles/${articleId}`;
  try {
    const pageRes = await fetchText(articleUrl, {
      timeoutMs,
      retries: 1,
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
      }
    });

    if (pageRes.url && isDirectNonGoogleUrl(pageRes.url)) {
      return pageRes.url;
    }

    let params = pageRes.ok ? extractSgTsFromHtml(pageRes.text) : null;

    if (!params) {
      const rssRes = await fetchText(`https://news.google.com/rss/articles/${articleId}`, {
        timeoutMs,
        retries: 0,
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });
      if (rssRes.url && isDirectNonGoogleUrl(rssRes.url)) {
        return rssRes.url;
      }
      if (rssRes.ok) {
        params = extractSgTsFromHtml(rssRes.text);
      }
    }

    if (!params) return null;

    const body = buildBatchExecutePayload(articleId, params.ts, params.sg);
    const postRes = await fetchText("https://news.google.com/_/DotsSplashUi/data/batchexecute", {
      method: "POST",
      timeoutMs,
      retries: 1,
      headers: {
        "User-Agent": BROWSER_UA,
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        Referer: "https://news.google.com/",
        Origin: "https://news.google.com"
      },
      body
    });

    if (!postRes.ok || !postRes.text) return null;
    return parseBatchExecuteResponse(postRes.text);
  } catch {
    return null;
  }
}

export function loadUrlCache(cachePath = DEFAULT_URL_CACHE_PATH) {
  if (!fs.existsSync(cachePath)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function pruneUrlCache(cache = {}, nowMs = Date.now()) {
  const cleaned = {};
  let pruned = 0;
  for (const [k, v] of Object.entries(cache || {})) {
    if (!v || typeof v.url !== "string" || !isDirectNonGoogleUrl(v.url)) {
      pruned++;
      continue;
    }
    const ts = v.resolvedAt ? Date.parse(v.resolvedAt) : NaN;
    if (Number.isFinite(ts) && nowMs - ts > CACHE_MAX_AGE_MS) {
      pruned++;
      continue;
    }
    cleaned[k] = { url: v.url, resolvedAt: v.resolvedAt || new Date(nowMs).toISOString() };
  }
  return { cache: cleaned, pruned };
}

export function saveUrlCache(cache = {}, cachePath = DEFAULT_URL_CACHE_PATH) {
  const { cache: prunedCache } = pruneUrlCache(cache);
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(prunedCache, null, 2) + "\n", "utf8");
  return prunedCache;
}

/**
 * Resolve all news.google.com URLs across an array of event/lead items.
 * - Uses persistent cache (data/url-cache.json)
 * - Tries fast offline base64/protobuf decode first
 * - Falls back to bounded-concurrency network decode when enableNetwork === true
 * - Gracefully preserves original URL on failure (never throws)
 */
export async function resolveGoogleNewsUrls(items = [], options = {}) {
  const {
    enableNetwork = true,
    concurrency = 5,
    timeoutMs = 8000,
    cachePath = DEFAULT_URL_CACHE_PATH
  } = options;

  const list = Array.isArray(items) ? items : [];
  const rawCache = loadUrlCache(cachePath);
  const { cache, pruned } = pruneUrlCache(rawCache);
  let cacheDirty = pruned > 0;

  const stats = {
    totalItems: list.length,
    googleNewsUrls: 0,
    cacheHits: 0,
    decodedOffline: 0,
    decodedNetwork: 0,
    failed: 0
  };

  // Collect unique Google News articleIds across item.url and item.altSources[].url
  const pendingIds = new Map(); // articleId -> rawUrl
  const resolvedMap = new Map(); // articleId -> directUrl

  const registerUrl = (rawUrl) => {
    const id = extractGoogleNewsArticleId(rawUrl);
    if (!id) return;
    stats.googleNewsUrls++;
    if (resolvedMap.has(id) || pendingIds.has(id)) return;

    const cached = cache[id] || cache[rawUrl];
    if (cached && isDirectNonGoogleUrl(cached.url)) {
      resolvedMap.set(id, cached.url);
      stats.cacheHits++;
      return;
    }

    const offline = tryOfflineBase64Decode(id);
    if (offline) {
      resolvedMap.set(id, offline);
      cache[id] = { url: offline, resolvedAt: new Date().toISOString() };
      cacheDirty = true;
      stats.decodedOffline++;
      return;
    }

    pendingIds.set(id, rawUrl);
  };

  for (const item of list) {
    if (!item) continue;
    if (item.url) registerUrl(item.url);
    if (Array.isArray(item.altSources)) {
      for (const alt of item.altSources) {
        if (alt?.url) registerUrl(alt.url);
      }
    }
  }

  if (enableNetwork && pendingIds.size > 0) {
    const entries = [...pendingIds.entries()];
    await mapPool(entries, Math.max(1, concurrency), async ([id]) => {
      const direct = await resolveViaNetwork(id, { timeoutMs });
      if (direct && isDirectNonGoogleUrl(direct)) {
        resolvedMap.set(id, direct);
        cache[id] = { url: direct, resolvedAt: new Date().toISOString() };
        cacheDirty = true;
        stats.decodedNetwork++;
      } else {
        stats.failed++;
      }
    });
  } else if (!enableNetwork && pendingIds.size > 0) {
    stats.failed += pendingIds.size;
  }

  if (cacheDirty) {
    saveUrlCache(cache, cachePath);
  }

  const swapUrl = (rawUrl) => {
    const id = extractGoogleNewsArticleId(rawUrl);
    if (!id) return rawUrl;
    return resolvedMap.get(id) || rawUrl;
  };

  const updatedItems = list.map((item) => {
    if (!item) return item;
    const nextUrl = item.url ? swapUrl(item.url) : item.url;
    let nextAlts = item.altSources;
    let altsChanged = false;
    if (Array.isArray(item.altSources)) {
      nextAlts = item.altSources.map((alt) => {
        if (!alt?.url) return alt;
        const resolvedAltUrl = swapUrl(alt.url);
        if (resolvedAltUrl !== alt.url) {
          altsChanged = true;
          return { ...alt, url: resolvedAltUrl };
        }
        return alt;
      });
    }
    if (nextUrl === item.url && !altsChanged) return item;
    return {
      ...item,
      url: nextUrl,
      ...(altsChanged ? { altSources: nextAlts } : {})
    };
  });

  return { items: updatedItems, stats };
}
