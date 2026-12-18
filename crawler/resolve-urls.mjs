import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveGoogleNewsUrls } from "./lib/url-resolver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsPath = path.resolve(__dirname, "../data/events-live.json");
const enableNetwork = !process.argv.includes("--offline");

if (!fs.existsSync(eventsPath)) {
  console.error(`❌ 未找到 ${eventsPath}`);
  process.exit(1);
}

const live = JSON.parse(fs.readFileSync(eventsPath, "utf8"));
const rawItems = Array.isArray(live.events) ? live.events : [];

console.log(
  `🔗 开始解析 Google News 跳转链（共 ${rawItems.length} 条记录，模式：${enableNetwork ? "在线+缓存" : "纯离线缓存"}）...`
);

const { items: resolvedItems, stats } = await resolveGoogleNewsUrls(rawItems, {
  enableNetwork,
  concurrency: 5,
  timeoutMs: 8000
});

const updatedCount = resolvedItems.filter((item, i) => item?.url !== rawItems[i]?.url).length;

const nextLive = {
  ...live,
  meta: {
    ...(live.meta || {}),
    urlResolveStats: {
      ...stats,
      updatedUrls: updatedCount,
      resolvedAt: new Date().toISOString()
    }
  },
  events: resolvedItems
};

fs.writeFileSync(eventsPath, JSON.stringify(nextLive, null, 2), "utf8");

console.log(
  `✅ 解析完成：发现 Google News 链接 ${stats.googleNewsUrls} 条 → 缓存命中 ${stats.cacheHits} / 离线解码 ${stats.decodedOffline} / 实时解码 ${stats.decodedNetwork} / 未解析保留原链 ${stats.failed}（更新 ${updatedCount} 条记录）`
);
