import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson, fetchText, fetchGoogleNewsRss, mapPool } from "../lib/http.mjs";
import {
  decodeHtml,
  normalizeEvent,
  isHangzhouRelated,
  toIsoDate,
  extractEventDate,
  extractRealArticleUrl
} from "../lib/normalize.mjs";
import { isBroadTargetEvent } from "./_filters.mjs";

/**
 * X (Twitter) 信息源采集器（三层架构）
 * 1) 免登录实时发现：通过 Google News RSS 索引的 `site:x.com` 近期贴文，筛选杭州 AI 线下活动/报名线索。
 * 2) 登录态实时搜索：若配置环境变量 X_AUTH_TOKEN + X_CT0，自动调用 X GraphQL SearchTimeline。
 * 3) 精选推文直链解析：通过 api.fxtwitter.com 解析 seedTweetUrls，并提取内嵌 lu.ma 报名链交给 Luma 补全。
 */

const X_PUBLIC_BEARER =
  "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

const EVENT_SIGNAL_RE =
  /报名|活动|沙龙|聚会|线下|黑客松|hackathon|meetup|demo\s*day|共创|开放日|工作坊|workshop|build\s*night|coffee\s*chat|路演|峰会|大会|专场|招募|lu\.ma|luma\.com|主理人|小聚|夜话|见面会|对接会|闭门会|圆桌|论坛|创投/i;

const CHATTER_NOISE_RE =
  /很好奇问一下|感觉有一点怪怪|牛逼，杭州氛围|直接把马斯克|堆了多少屎山|吓晕了|时间线全部都交给了|看着.*一步步走过来|入职|离职|裁员|股价|财报|校招|内推|招聘/;

const LUMA_NON_EVENT_SLUGS = new Set(["home", "discover", "pricing", "signin", "signup", "create", "about", "help", "ios", "android"]);

export function extractLumaSlugs(text = "") {
  const matches = [
    ...String(text).matchAll(/(?:https?:\/\/)?(?:www\.)?(?:lu\.ma|luma\.com)\/([a-zA-Z0-9_-]{4,40})/gi)
  ];
  return [...new Set(matches.map((m) => m[1]).filter((slug) => !LUMA_NON_EVENT_SLUGS.has(slug.toLowerCase())))];
}

export async function fetchTweetViaFxTwitter(tweetUrl) {
  const m = String(tweetUrl).match(/(?:x\.com|twitter\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i);
  if (!m) return null;
  const [, user, id] = m;
  const res = await fetchJson(`https://api.fxtwitter.com/${user}/status/${id}`, { timeoutMs: 10000 });
  if (!res.ok || !res.data?.tweet) return null;
  const t = res.data.tweet;
  return {
    id: `x-${id}`,
    author: t.author?.name || user,
    handle: t.author?.screen_name || user,
    text: t.text || "",
    createdAt: t.created_at,
    coverUrl: t.media?.photos?.[0]?.url || "",
    url: `https://x.com/${user}/status/${id}`,
    lumaSlugs: extractLumaSlugs(t.text || ""),
    fromSeed: true
  };
}

async function searchXViaGoogleRss(queries = []) {
  const found = [];
  const errors = [];
  for (const q of queries) {
    const res = await fetchGoogleNewsRss(q, 18000);
    if (!res.ok) {
      errors.push(`X RSS "${q}": HTTP ${res.status}`);
      continue;
    }
    const blocks = [...res.text.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
    for (const m of blocks) {
      const block = m[1];
      const pick = (tag) => {
        const hit = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
        return hit ? hit[1] : "";
      };
      const rawTitle = decodeHtml(pick("title").replace(/<!\[CDATA\[|\]\]>/g, ""));
      const text = rawTitle.replace(/\s*-\s*X\s*$/i, "").replace(/\s*-\s*Twitter\s*$/i, "").trim();
      const rawDesc = pick("description");
      const link = extractRealArticleUrl(pick("link").replace(/<!\[CDATA\[|\]\]>/g, ""), rawDesc, block);
      const pubDate = toIsoDate(pick("pubDate").replace(/<!\[CDATA\[|\]\]>/g, ""));
      if (!text || text.length < 14) continue;
      if (CHATTER_NOISE_RE.test(text)) continue;
      if (!isHangzhouRelated(text) || !isBroadTargetEvent(text) || !EVENT_SIGNAL_RE.test(text)) continue;

      // Only keep posts published within recent 35 days
      if (pubDate) {
        const diffDays = (Date.now() - new Date(pubDate).getTime()) / 86400000;
        if (diffDays > 35 || diffDays < -2) continue;
      }

      found.push({
        id: null,
        author: "X 社区动态",
        handle: "x.com",
        text,
        createdAt: pubDate,
        coverUrl: "",
        url: link,
        lumaSlugs: extractLumaSlugs(text),
        fromRss: true
      });
    }
  }
  return { tweets: found, errors };
}

async function searchXWithCookie(query, authToken, ct0) {
  const variables = {
    rawQuery: query,
    count: 20,
    querySource: "typed_query",
    product: "Latest"
  };
  const features = {
    rweb_tipjar_consumption_enabled: true,
    responsive_web_graphql_exclude_directive_enabled: true,
    verified_phone_label_enabled: false,
    creator_subscriptions_tweet_preview_api_enabled: true,
    responsive_web_graphql_timeline_navigation_enabled: true,
    responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
    communities_web_enable_tweet_community_results_fetch: true,
    c9s_tweet_anatomy_moderator_badge_enabled: true,
    articles_preview_enabled: true,
    responsive_web_edit_tweet_api_enabled: true,
    graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
    view_counts_everywhere_api_enabled: true,
    longform_notetweets_consumption_enabled: true,
    responsive_web_twitter_article_tweet_consumption_enabled: true,
    tweet_awards_web_tipping_enabled: false,
    freedom_of_speech_not_reach_fetch_enabled: true,
    standardized_nudges_misinfo: true,
    tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
    longform_notetweets_rich_text_read_enabled: true,
    longform_notetweets_inline_media_enabled: true,
    responsive_web_enhance_cards_enabled: false
  };

  const url =
    `https://x.com/i/api/graphql/nK1dw4oV3k4w5TdtcAdSww/SearchTimeline` +
    `?variables=${encodeURIComponent(JSON.stringify(variables))}` +
    `&features=${encodeURIComponent(JSON.stringify(features))}`;

  const res = await fetchJson(url, {
    timeoutMs: 12000,
    headers: {
      authorization: X_PUBLIC_BEARER,
      "x-csrf-token": ct0,
      "x-twitter-auth-type": "OAuth2Session",
      "x-twitter-active-user": "yes",
      cookie: `auth_token=${authToken}; ct0=${ct0}`
    }
  });
  if (!res.ok || !res.data) return { ok: false, status: res.status, tweets: [] };

  const instructions = res.data?.data?.search_by_raw_query?.search_timeline?.timeline?.instructions || [];
  const tweets = [];
  for (const ins of instructions) {
    for (const entry of ins.entries || []) {
      const r = entry?.content?.itemContent?.tweet_results?.result;
      const legacy = r?.legacy || r?.tweet?.legacy;
      const userLegacy = r?.core?.user_results?.result?.legacy || r?.tweet?.core?.user_results?.result?.legacy;
      if (!legacy?.full_text) continue;
      const handle = userLegacy?.screen_name || "unknown";
      const id = legacy.id_str || r?.rest_id;
      const urls = (legacy.entities?.urls || []).map((u) => u.expanded_url).filter(Boolean).join(" ");
      const fullText = `${legacy.full_text} ${urls}`;
      tweets.push({
        id: `x-${id}`,
        author: userLegacy?.name || handle,
        handle,
        text: legacy.full_text,
        createdAt: legacy.created_at,
        coverUrl: legacy.extended_entities?.media?.[0]?.media_url_https || "",
        url: `https://x.com/${handle}/status/${id}`,
        lumaSlugs: extractLumaSlugs(fullText)
      });
    }
  }
  return { ok: true, status: 200, tweets };
}

// Zero-auth official X Syndication timeline (best-effort; succeeds on clean cloud IPs, silently skips on 429)
async function fetchSyndicationTimeline(handle) {
  const res = await fetchText(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(handle)}`, {
    timeoutMs: 9000,
    retries: 0
  });
  if (!res.ok) return [];
  const nm = res.text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!nm) return [];
  try {
    const data = JSON.parse(nm[1]);
    const entries = data?.props?.pageProps?.timeline?.entries || [];
    const out = [];
    for (const e of entries) {
      const tw = e?.content?.tweet;
      if (!tw || !tw.full_text) continue;
      const text = tw.full_text;
      if (CHATTER_NOISE_RE.test(text)) continue;
      if (!isHangzhouRelated(text) || !isBroadTargetEvent(text) || !EVENT_SIGNAL_RE.test(text)) continue;
      const expandedUrls = (tw.entities?.urls || []).map((u) => u.expanded_url || u.url).join(" ");
      out.push({
        id: `x-${tw.id_str}`,
        author: tw.user?.name || handle,
        handle: tw.user?.screen_name || handle,
        text,
        createdAt: tw.created_at,
        coverUrl: tw.entities?.media?.[0]?.media_url_https || "",
        url: `https://x.com/${tw.user?.screen_name || handle}/status/${tw.id_str}`,
        lumaSlugs: extractLumaSlugs(`${text} ${expandedUrls}`)
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function crawlXTwitter(cfg) {
  if (!cfg?.enabled) {
    return { source: "x", events: [], discoveredLumaSlugs: [], stats: { skipped: true } };
  }

  const authToken = process.env.X_AUTH_TOKEN || "";
  const ct0 = process.env.X_CT0 || "";
  const tweets = [];
  const discoveredLumaSlugs = new Set();
  const errors = [];
  const modes = [];

  // Layer 0: Local 0-token browser-synced X tweets (data/x-events.json)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const xLocalPath = path.resolve(__dirname, "../../data/x-events.json");
  if (fs.existsSync(xLocalPath)) {
    try {
      const localArr = JSON.parse(fs.readFileSync(xLocalPath, "utf8"));
      if (Array.isArray(localArr) && localArr.length > 0) {
        modes.push(`本地实采(${localArr.length})`);
        for (const item of localArr) {
          tweets.push({
            id: item.id || null,
            author: item.author || item.organizer || "X 主理人",
            handle: item.handle || "x.com",
            text: item.text || `${item.title || ""}\n${item.summary || ""}`,
            createdAt: item.publishedAt || item.createdAt || null,
            coverUrl: item.coverUrl || "",
            url: item.url,
            lumaSlugs: extractLumaSlugs(`${item.text || ""} ${item.summary || ""} ${item.url || ""}`),
            fromSeed: true
          });
        }
      }
    } catch (err) {
      errors.push(`x-events.json: ${err.message}`);
    }
  }

  // Layer 1: Zero-login Google News site:x.com RSS discovery (via anti-429 queue)
  const rssQueries = cfg.rssQueries || [
    "site:x.com 杭州 AI 活动 OR 沙龙 OR Meetup OR 黑客松 OR Demo OR lu.ma OR luma.com when:45d",
    "site:x.com Hangzhou AI Hackathon OR Meetup OR Demo OR lu.ma OR luma.com when:45d"
  ];
  const rssRes = await searchXViaGoogleRss(rssQueries);
  tweets.push(...rssRes.tweets);
  errors.push(...rssRes.errors);
  modes.push("公开检索(0 Token)");

  // Layer 1.5: Zero-auth X Syndication Timeline for watched handles (best-effort on clean IPs)
  if (Array.isArray(cfg.watchHandles) && cfg.watchHandles.length > 0) {
    const synLists = await mapPool(cfg.watchHandles.slice(0, 12), 2, fetchSyndicationTimeline);
    const synTweets = synLists.flat();
    if (synTweets.length > 0) {
      tweets.push(...synTweets);
      modes.push(`官方时间线(${synTweets.length})`);
    }
  }

  // Layer 2: Authenticated live search (optional upgrade)
  if (authToken && ct0) {
    modes.push("X Cookie 实时搜索");
    for (const q of cfg.searchQueries || []) {
      const r = await searchXWithCookie(q, authToken, ct0);
      if (r.ok) tweets.push(...r.tweets);
      else errors.push(`X search "${q}": HTTP ${r.status}`);
    }
  }

  // Layer 3: Seed tweet URLs via FxTwitter
  if (Array.isArray(cfg.seedTweetUrls) && cfg.seedTweetUrls.length > 0) {
    modes.push(`直链解析(${cfg.seedTweetUrls.length})`);
    const parsed = await mapPool(cfg.seedTweetUrls, 4, fetchTweetViaFxTwitter);
    for (const t of parsed) {
      if (t) tweets.push(t);
    }
  }

  const events = [];
  const seenKey = new Set();
  for (const t of tweets) {
    for (const s of t.lumaSlugs || []) discoveredLumaSlugs.add(s);
    const dedupKey = t.id || t.text.slice(0, 36);
    if (seenKey.has(dedupKey)) continue;
    seenKey.add(dedupKey);

    if (!t.fromSeed && (!isHangzhouRelated(t.text) || !isBroadTargetEvent(t.text))) continue;
    const firstLine = t.text.split(/\n/)[0].replace(/https?:\/\/\S+/g, "").trim();
    const publishedAt = toIsoDate(t.createdAt);
    const eventDate = extractEventDate(t.text, publishedAt);

    events.push(
      normalizeEvent({
        id: t.id || undefined,
        title: firstLine.slice(0, 76) || `X 杭州 AI 活动动态 · @${t.handle}`,
        summary: t.text.slice(0, 240),
        date: eventDate,
        dateConfirmed: Boolean(eventDate),
        publishedAt,
        venue: "杭州（详见 X 原帖）",
        organizer: t.handle === "x.com" ? "X 杭州 AI 社区" : `${t.author} (@${t.handle})`,
        feeText: "待确认",
        registrationStatus: eventDate ? "X 活动线索" : "X 社区动态",
        coverUrl: t.coverUrl,
        url: t.url,
        sourceId: "x",
        sourceName: t.handle === "x.com" ? "X · 杭州 AI 情报" : `X · @${t.handle}`,
        channel: "x",
        contentType: eventDate ? "event" : "lead",
        trustLevel: "lead",
        tags: ["X", "社媒情报", "AI"]
      })
    );
  }

  return {
    source: "x",
    events: events.slice(0, 35),
    discoveredLumaSlugs: [...discoveredLumaSlugs],
    stats: {
      mode: modes.join(" + "),
      fetched: Math.min(events.length, 35),
      discoveredLumaSlugs: discoveredLumaSlugs.size,
      errors
    }
  };
}
