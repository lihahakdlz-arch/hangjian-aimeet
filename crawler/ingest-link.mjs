import fs from "node:fs";
import path from "node:path";
import { isLikelyImageUrl, isLocalImagePath, runIngest } from "./ingest-issue.mjs";

/**
 * 全平台零摩擦活动投喂 CLI（支持 3 种模式）：
 *   1) 任意活动链接：
 *      node crawler/ingest-link.mjs https://mp.weixin.qq.com/s/xxxx
 *      node crawler/ingest-link.mjs https://www.huodongxing.com/event/xxxx
 *   2) 微信群公告 / 朋友圈纯文本（无链接也可）：
 *      node crawler/ingest-link.mjs --text "【杭州AI出海小聚】1月9日 14:00-17:00 未来科技城EFC 免费"
 *      Get-Clipboard | node crawler/ingest-link.mjs --stdin
 *   3) 活动海报图片（本地路径或远程 URL）：
 *      node crawler/ingest-link.mjs ./poster.png
 *      node crawler/ingest-link.mjs --image ./poster.jpg --dry-run
 *
 * 可选参数：
 *   --dry-run                仅输出解析结果 JSON，不写入 data/manual-events.json
 *   --text / -t <text>       传入公告纯文本
 *   --image / -i <path|url>  传入海报图片路径或 URL（可重复）
 *   --url <url>              显式指定报名链接
 *   --title / --date / --time / --venue / --fee / --organizer / --category / --summary
 */

function printUsage() {
  console.log([
    "用法:",
    "  node crawler/ingest-link.mjs <活动链接 | 海报图片路径 | 纯文本>",
    "  node crawler/ingest-link.mjs --text \"<微信群公告>\" [--dry-run]",
    "  node crawler/ingest-link.mjs --image <poster.png|https://...> [--text \"补充\"] [--dry-run]",
    "  echo \"<群公告>\" | node crawler/ingest-link.mjs --stdin [--dry-run]"
  ].join("\n"));
}

async function readStdinText() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8").trim();
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  printUsage();
  process.exit(0);
}

let dryRun = process.env.INGEST_DRY_RUN === "1";
let readStdin = false;
let explicitUrl = "";
const imageInputs = [];
const textParts = [];
const overrides = {};

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--dry-run") {
    dryRun = true;
  } else if (arg === "--stdin") {
    readStdin = true;
  } else if ((arg === "--image" || arg === "-i") && i + 1 < args.length) {
    imageInputs.push(args[++i]);
  } else if ((arg === "--text" || arg === "-t") && i + 1 < args.length) {
    textParts.push(args[++i]);
  } else if (arg === "--url" && i + 1 < args.length) {
    explicitUrl = args[++i];
  } else if (arg === "--title" && i + 1 < args.length) {
    overrides.title = args[++i];
  } else if (arg === "--date" && i + 1 < args.length) {
    overrides.date = args[++i];
  } else if (arg === "--time" && i + 1 < args.length) {
    overrides.timeText = args[++i];
  } else if (arg === "--venue" && i + 1 < args.length) {
    overrides.venue = args[++i];
  } else if (arg === "--fee" && i + 1 < args.length) {
    overrides.feeText = args[++i];
  } else if (arg === "--organizer" && i + 1 < args.length) {
    overrides.organizer = args[++i];
  } else if (arg === "--category" && i + 1 < args.length) {
    overrides.category = args[++i];
  } else if (arg === "--summary" && i + 1 < args.length) {
    overrides.summary = args[++i];
  } else if (arg.startsWith("--")) {
    console.warn(`⚠️ 忽略未知参数: ${arg}`);
  } else if (isLocalImagePath(arg)) {
    imageInputs.push(path.resolve(arg));
  } else if (/^https?:\/\//i.test(arg)) {
    if (isLikelyImageUrl(arg)) {
      imageInputs.push(arg);
    } else if (!explicitUrl) {
      explicitUrl = arg;
    } else {
      textParts.push(arg);
    }
  } else if (/\.(?:png|jpe?g|webp|gif)$/i.test(arg) && !fs.existsSync(path.resolve(arg))) {
    console.error(`❌ 找不到本地图片文件: ${path.resolve(arg)}`);
    process.exit(1);
  } else {
    textParts.push(arg);
  }
}

if (readStdin || (!explicitUrl && imageInputs.length === 0 && textParts.length === 0 && !process.stdin.isTTY)) {
  const stdinText = await readStdinText();
  if (stdinText) textParts.push(stdinText);
}

const rawText = textParts.join("\n").trim();
if (!explicitUrl && imageInputs.length === 0 && !rawText) {
  printUsage();
  process.exit(1);
}

const result = await runIngest({
  rawText,
  explicitUrl,
  imageInputs,
  overrides,
  dryRun
});

if (!result.ok) {
  process.exit(1);
}
