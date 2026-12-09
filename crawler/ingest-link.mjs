import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchLumaBySlug } from "./sources/luma.mjs";
import { fetchTweetViaFxTwitter } from "./sources/x-twitter.mjs";
import { parseXhsNoteUrl } from "./sources/xiaohongshu.mjs";
import { parseWechatArticleUrl } from "./sources/wechat-mp.mjs";
import { normalizeEvent, toIsoDate, extractEventDate } from "./lib/normalize.mjs";

/**
 * 全平台一键投喂脚本：把微信群 / 公众号 / 小红书 / X / Luma 看到的活动链接快速收录到 data/manual-events.json
 * 用法：
 *   node --use-env-proxy ingest-link.mjs https://mp.weixin.qq.com/s/xxxx
 *   node --use-env-proxy ingest-link.mjs https://www.xiaohongshu.com/explore/xxxx
 *   node --use-env-proxy ingest-link.mjs https://x.com/user/status/123456
 *   node --use-env-proxy ingest-link.mjs https://lu.ma/xxxx
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manualPath = path.resolve(__dirname, "../data/manual-events.json");
const inputUrl = process.argv[2];

if (!inputUrl) {
  console.log("用法: node --use-env-proxy ingest-link.mjs <公众号 / 小红书 / X / Luma 活动链接>");
  process.exit(1);
}

let existing = [];
if (fs.existsSync(manualPath)) {
  try {
    existing = JSON.parse(fs.readFileSync(manualPath, "utf8"));
  } catch {
    existing = [];
  }
}

let item = null;

if (/lu\.ma\/|luma\.com\//i.test(inputUrl)) {
  item = await fetchLumaBySlug(inputUrl, "手动投喂 · Luma");
} else if (/mp\.weixin\.qq\.com/i.test(inputUrl)) {
  item = await parseWechatArticleUrl(inputUrl);
} else if (/xiaohongshu\.com|xhslink\.com/i.test(inputUrl)) {
  item = await parseXhsNoteUrl(inputUrl);
} else if (/(?:x\.com|twitter\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i.test(inputUrl)) {
  const t = await fetchTweetViaFxTwitter(inputUrl);
  if (t) {
    if (t.lumaSlugs?.length > 0) {
      item = await fetchLumaBySlug(`https://lu.ma/${t.lumaSlugs[0]}`, `X (@${t.handle}) → Luma`);
    }
    if (!item) {
      const publishedAt = toIsoDate(t.createdAt);
      const eventDate = extractEventDate(t.text, publishedAt);
      item = normalizeEvent({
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
        sourceId: "x",
        sourceName: `X · @${t.handle}`,
        channel: "x",
        contentType: eventDate ? "event" : "lead",
        trustLevel: "official",
        tags: ["X", "主理人", "AI"]
      });
    }
  }
}

if (!item) {
  console.error("未能从该链接自动解析活动信息，请检查链接是否可公开访问或代理设置。");
  process.exit(1);
}

const filtered = existing.filter((e) => e.id !== item.id && e.url !== item.url);
filtered.unshift(item);
fs.mkdirSync(path.dirname(manualPath), { recursive: true });
fs.writeFileSync(manualPath, JSON.stringify(filtered, null, 2), "utf8");
console.log("✅ 已收录到 manual-events.json：", item.title, "|", item.channel, "|", item.date || `线索:${item.publishedAt}`, "|", item.url);
