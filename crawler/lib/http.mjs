const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export async function fetchText(url, options = {}) {
  const { timeoutMs = 15000, headers = {}, method = "GET", body, retries = 2 } = options;
  let lastErr;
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
      return {
        ok: res.ok,
        status: res.status,
        text,
        url: res.url,
        retryAfter: res.headers.get("retry-after") || null
      };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  const causeCode = lastErr?.cause?.code ? ` (${lastErr.cause.code})` : "";
  return { ok: false, status: 0, text: "", error: `${lastErr?.message || "fetch failed"}${causeCode}`, url };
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
      res = await fetchText(url, { timeoutMs, retries: 1 });
      if (res.status !== 429 || attempt === GN_MAX_429_RETRIES) {
        return res;
      }
      const retryAfterSec = Number(res.retryAfter);
      const backoffMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(30000, retryAfterSec * 1000)
          : 3000 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, backoffMs));
    }
    return res;
  });
  gnChain = task.catch(() => {});
  return task;
}
