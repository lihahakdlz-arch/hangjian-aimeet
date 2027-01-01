const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function parseRetryAfterMs(retryAfter) {
  if (!retryAfter) return null;
  const sec = Number(retryAfter);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.min(30000, Math.round(sec * 1000));
  }
  const ts = Date.parse(retryAfter);
  if (Number.isFinite(ts)) {
    const delta = ts - Date.now();
    if (delta > 0) return Math.min(30000, Math.round(delta));
  }
  return null;
}

function getSetCookiesFromHeaders(headers) {
  if (!headers) return [];
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie().filter(Boolean);
  }
  const raw = headers.get("set-cookie");
  return raw ? [raw] : [];
}

function withJitter(baseMs, maxJitterMs = 450) {
  return baseMs + Math.floor(Math.random() * maxJitterMs);
}

export async function fetchText(url, options = {}) {
  const {
    timeoutMs = 15000,
    headers = {},
    method = "GET",
    body,
    retries = 2,
    returnHeaders = false,
    retryOn429 = true,
    retryOn5xx = true
  } = options;
  let lastErr;
  let lastResult = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        body,
        headers: {
          "User-Agent": DEFAULT_UA,
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
          ...headers
        },
        signal: ctrl.signal
      });
      const text = await res.text();
      const retryAfter = res.headers.get("retry-after") || null;
      const result = {
        ok: res.ok,
        status: res.status,
        text,
        url: res.url,
        retryAfter
      };
      if (returnHeaders) {
        result.headers = Object.fromEntries(res.headers.entries());
        result.setCookies = getSetCookiesFromHeaders(res.headers);
      }

      const shouldRetryStatus =
        attempt < retries &&
        ((retryOn429 && res.status === 429) || (retryOn5xx && res.status >= 500 && res.status <= 599));
      if (shouldRetryStatus) {
        lastResult = result;
        const retryAfterMs = parseRetryAfterMs(retryAfter);
        const backoffMs =
          retryAfterMs !== null
            ? withJitter(retryAfterMs, 500)
            : withJitter(800 * 2 ** attempt, 450);
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }

      return result;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, withJitter(600 * (attempt + 1), 350)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastResult) return lastResult;
  const causeCode = lastErr?.cause?.code ? ` (${lastErr.cause.code})` : "";
  const failResult = {
    ok: false,
    status: 0,
    text: "",
    error: `${lastErr?.message || "fetch failed"}${causeCode}`,
    url
  };
  if (returnHeaders) {
    failResult.headers = {};
    failResult.setCookies = [];
  }
  return failResult;
}

export function fetchWithMeta(url, options = {}) {
  return fetchText(url, { ...options, returnHeaders: true });
}

export async function fetchJson(url, options = {}) {
  const res = await fetchText(url, {
    ...options,
    headers: { Accept: "application/json, text/plain, */*", ...(options.headers || {}) }
  });
  if (!res.ok) return { ...res, data: null };
  try {
    return { ...res, data: JSON.parse(res.text) };
  } catch (err) {
    return { ...res, ok: false, data: null, error: `JSON parse failed: ${err.message}` };
  }
}

export async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// Shared sequential queue for Google News RSS to prevent concurrent HTTP 429 rate-limits
const GN_INTERVAL_MS = 2200;
const GN_MAX_429_RETRIES = 3;
let gnChain = Promise.resolve();
let lastGnAt = 0;

export function fetchGoogleNewsRss(query, timeoutMs = 18000) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
  const task = gnChain.then(async () => {
    let res;
    for (let attempt = 0; attempt <= GN_MAX_429_RETRIES; attempt++) {
      const wait = Math.max(0, GN_INTERVAL_MS - (Date.now() - lastGnAt));
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastGnAt = Date.now();
      res = await fetchText(url, { timeoutMs, retries: 1, retryOn429: false });
      if (res.status !== 429 || attempt === GN_MAX_429_RETRIES) {
        return res;
      }
      const retryAfterMs = parseRetryAfterMs(res.retryAfter);
      const backoffMs =
        retryAfterMs !== null ? withJitter(retryAfterMs, 600) : withJitter(3000 * 2 ** attempt, 800);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
    return res;
  });
  gnChain = task.catch(() => {});
  return task;
}
