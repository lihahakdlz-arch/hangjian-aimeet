import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { isHangzhouRelated, isAiRelated, extractEventDate, toIsoDate } from "./lib/normalize.mjs";

/**
 * 杭见 AIMEET · 小红书 + X (Twitter) 本机 0 Token 定时实采脚本
 *
 * 特点：
 * - 完全不消耗大模型 Token，也不依赖任何付费 API Token
 * - 复用本机持久化浏览器配置目录（~/.hangjian-browser-profile），只需扫码/登录一次即可长期静默定时抓取
 * - 自动写入 data/xhs-events.json 与 data/x-events.json，供 crawler/run.mjs 合并并发布到 Netlify
 *
 * 用法：
 *   首次登录：node crawler/social-local-sync.mjs --login
 *   静默实采：node crawler/social-local-sync.mjs
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");
const XHS_FILE = path.join(DATA_DIR, "xhs-events.json");
const X_FILE = path.join(DATA_DIR, "x-events.json");
const PROFILE_DIR = path.join(os.homedir(), ".hangjian-browser-profile");
const LOGIN_MODE = process.argv.includes("--login");
const PROXY_URL = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || "http://127.0.0.1:7897";

const XHS_QUERIES = ["杭州 AI 活动", "杭州 AI 沙龙", "杭州 OPC AI", "杭州 VibeCoding"];
const X_QUERIES = [
  "杭州 (AI OR Agent OR Meetup OR 沙龙 OR 黑客松 OR OPC OR VibeCoding OR lu.ma) -is:retweet",
  "Hangzhou (AI OR Agent OR Hackathon OR Meetup OR lu.ma) -is:retweet"
];

const EVENT_SIGNAL_RE =
  /报名|活动|沙龙|聚会|线下|黑客松|hackathon|meetup|demo\s*day|共创|开放日|工作坊|workshop|build\s*night|coffee\s*chat|路演|峰会|大会|专场|招募|lu\.ma|luma\.com|主理人|小聚|夜话|见面会|排期|月历|沙龙会|市集|训练营/i;
const NOISE_RE = /校招|内推|招聘|相亲|文旅|旅游攻略|探店|美食|穿搭|护肤|美妆|股价|财报|落幕|圆满|收官|已结束|成功举办/;

function readJsonArray(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const arr = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function parseRelativeDate(text = "") {
  const s = String(text).trim();
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  if (!s) return now.toISOString().slice(0, 10);
  if (/刚刚|分钟前|小时前|今天/.test(s)) return now.toISOString().slice(0, 10);
  if (/昨天/.test(s)) return new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const dm = s.match(/(\d+)\s*天前/);
  if (dm) return new Date(now.getTime() - Number(dm[1]) * 86400000).toISOString().slice(0, 10);
  const md = s.match(/^(\d{1,2})-(\d{1,2})$/);
  if (md) {
    const y = now.getUTCFullYear();
    return `${y}-${md[1].padStart(2, "0")}-${md[2].padStart(2, "0")}`;
  }
  return toIsoDate(s) || now.toISOString().slice(0, 10);
}

function detectBrowserExecutable() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function launchBrowser(headless) {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const executablePath = detectBrowserExecutable();
  const args = ["--disable-blink-features=AutomationControlled", "--no-sandbox"];
  if (headless) {
    args.push("--headless=new");
  }
  const opts = {
    headless: false, // use --headless=new when headless=true so native UA is preserved without HeadlessChrome
    viewport: { width: 1360, height: 900 },
    locale: "zh-CN",
    ignoreDefaultArgs: ["--enable-automation"],
    args,
    ...(executablePath ? { executablePath } : { channel: "msedge" })
  };
  if (PROXY_URL) {
    opts.proxy = { server: PROXY_URL };
  }
  return chromium.launchPersistentContext(PROFILE_DIR, opts);
}

async function syncXiaohongshu(context) {
  const cookies = await context.cookies("https://www.xiaohongshu.com");
  if (!cookies.some((c) => c.name === "web_session")) {
    console.log("⚠️ 小红书尚未登录（缺少 web_session），保留现有 data/xhs-events.json（请运行 一键登录小红书和X.ps1 扫码登录）。");
    return { ok: false, count: 0 };
  }

  const page = await context.newPage();
  const collected = new Map();
  let authBlocked = false;

  try {
    for (const kw of XHS_QUERIES) {
      const url = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(kw)}&source=web_search_result_notes&type=51`;
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForSelector("section.note-item", { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const needLogin = await page.evaluate(() => {
        const txt = document.body?.innerText || "";
        return /登录后查看搜索结果/.test(txt) && document.querySelectorAll("section.note-item").length === 0;
      });
      if (needLogin) {
        authBlocked = true;
        break;
      }

      // Click "最新" filter if present
      try {
        const latestBtn = page.locator("text=最新").first();
        if (await latestBtn.isVisible({ timeout: 1500 })) {
          await latestBtn.click();
          await page.waitForTimeout(1800);
        }
      } catch {
        // ignore if sort button not visible
      }

      // Scroll once to load more cards
      await page.evaluate(() => window.scrollBy(0, 900));
      await page.waitForTimeout(1200);

      const cards = await page.evaluate(() => {
        const items = [];
        for (const sec of document.querySelectorAll("section.note-item")) {
          const linkEl = sec.querySelector('a.cover, a[href*="/search_result/"], a[href*="/explore/"]');
          const titleEl = sec.querySelector(".title span, .title, a.title");
          const authorEl = sec.querySelector(".author .name, .name");
          const timeEl = sec.querySelector(".time");
          const href = linkEl?.getAttribute("href") || "";
          const title = (titleEl?.textContent || "").trim();
          const author = (authorEl?.textContent || "").trim();
          const timeText = (timeEl?.textContent || "").trim();
          if (title && href) items.push({ title, author, href, timeText });
        }
        return items;
      });

      for (const c of cards) {
        const hay = `${c.title} ${c.author}`;
        if (NOISE_RE.test(hay)) continue;
        if (!isHangzhouRelated(hay) && !/杭州/.test(kw)) continue;
        if (!isAiRelated(hay) && !/OPC|VibeCoding|黑客松|Demo/i.test(hay)) continue;
        if (!EVENT_SIGNAL_RE.test(hay) && !/OPC|局|沙龙|大会|活动|聚会|见面会|约|搭子|合伙人/i.test(hay)) continue;

        const idMatch = c.href.match(/\/(?:search_result|explore)\/([a-f0-9]{16,32})/i);
        if (!idMatch) continue;
        const noteId = idMatch[1];
        if (collected.has(noteId)) continue;

        const qs = c.href.includes("?") ? c.href.slice(c.href.indexOf("?")) : "";
        const fullUrl = `https://www.xiaohongshu.com/explore/${noteId}${qs}`;
        const publishedAt = parseRelativeDate(c.timeText);
        const eventDate = extractEventDate(c.title, publishedAt);

        collected.set(noteId, {
          id: `xhs-${noteId}`,
          title: c.title.slice(0, 90),
          summary: `小红书主理人「${c.author || "杭州 AI 主理人"}」发布的最新杭州线下活动/约局线索（${c.timeText || publishedAt}），点击直达小红书原帖查看详情与报名。`,
          date: eventDate || undefined,
          publishedAt,
          venue: "杭州（详见小红书原帖）",
          organizer: `${c.author || "小红书主理人"}（小红书）`,
          feeText: /免费/.test(c.title) ? "免费" : /AA|咖啡|饮品/i.test(c.title) ? "AA/饮品" : "待确认",
          registrationStatus: eventDate ? "小红书报名" : "小红书线索",
          url: fullUrl,
          tags: ["小红书", /OPC/i.test(hay) ? "OPC" : /Vibe/i.test(hay) ? "VibeCoding" : "AI"]
        });
      }
    }
  } finally {
    await page.close();
  }

  if (authBlocked) {
    console.log("⚠️ 小红书未登录或登录态已过期，保留现有 data/xhs-events.json（请运行 一键登录小红书和X.ps1 重新扫码）。");
    return { ok: false, count: 0 };
  }

  // Merge new items with existing xhs-events.json (keep rich manual details, prune >45d old)
  const existing = readJsonArray(XHS_FILE);
  const merged = new Map();
  for (const item of existing) {
    if (item.id) merged.set(item.id, item);
  }
  for (const item of collected.values()) {
    if (!merged.has(item.id)) {
      merged.set(item.id, item);
    }
  }

  const cutoffMs = Date.now() - 45 * 86400000;
  const finalList = [...merged.values()]
    .filter((item) => {
      const refDate = item.endDate || item.date || item.publishedAt;
      if (!refDate) return true;
      const ms = new Date(`${refDate}T00:00:00+08:00`).getTime();
      return Number.isNaN(ms) || ms >= cutoffMs;
    })
    .slice(0, 40);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(XHS_FILE, JSON.stringify(finalList, null, 2), "utf8");
  console.log(`✅ 小红书 0 Token 同步完成：本次新抓 ${collected.size} 条，合并入库 ${finalList.length} 条 -> data/xhs-events.json`);
  return { ok: true, count: finalList.length };
}

async function syncXTwitter(context) {
  if (process.env.X_AUTH_TOKEN && process.env.X_CT0) {
    console.log("ℹ️ 检测到已配置 X_AUTH_TOKEN + X_CT0，X 将在下一步直接走极速实时接口抓取。");
    return { ok: true, count: 0 };
  }
  const cookies = await context.cookies("https://x.com");
  if (!cookies.some((c) => c.name === "auth_token")) {
    console.log("⚠️ X (Twitter) 尚未登录（缺少 auth_token），保留现有 data/x-events.json（请运行 一键登录小红书和X.ps1 登录 X）。");
    return { ok: false, count: 0 };
  }

  const page = await context.newPage();
  const collected = new Map();
  let authBlocked = false;

  try {
    for (const q of X_QUERIES) {
      const url = `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.waitForSelector('article[data-testid="tweet"]', { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(2000);
      } catch (e) {
        console.log(`⚠️ X 检索跳过 (${q.slice(0, 20)}...): ${e.message.split("\n")[0]}`);
        continue;
      }

      const curUrl = page.url();
      if (/\/i\/flow\/login|\/login/.test(curUrl)) {
        authBlocked = true;
        break;
      }

      // Scroll twice to load recent tweets
      for (let i = 0; i < 2; i++) {
        await page.evaluate(() => window.scrollBy(0, 1100));
        await page.waitForTimeout(1300);
      }

      const tweets = await page.evaluate(() => {
        const out = [];
        for (const art of document.querySelectorAll('article[data-testid="tweet"]')) {
          const textEl = art.querySelector('[data-testid="tweetText"]');
          const timeEl = art.querySelector("time");
          const statusLink = timeEl?.closest("a") || art.querySelector('a[href*="/status/"]');
          const userEl = art.querySelector('[data-testid="User-Name"]');
          const imgEl = art.querySelector('[data-testid="tweetPhoto"] img');

          const text = (textEl?.innerText || "").trim();
          const href = statusLink?.getAttribute("href") || "";
          const datetime = timeEl?.getAttribute("datetime") || "";
          const userLines = (userEl?.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
          const author = userLines[0] || "X 主理人";
          const handle = (userLines.find((s) => s.startsWith("@")) || "").replace(/^@/, "");
          const coverUrl = imgEl?.getAttribute("src") || "";

          if (text && href.includes("/status/")) {
            out.push({ text, href, datetime, author, handle, coverUrl });
          }
        }
        return out;
      });

      for (const tw of tweets) {
        if (NOISE_RE.test(tw.text)) continue;
        if (!isHangzhouRelated(tw.text) || !isAiRelated(tw.text)) continue;
        if (!EVENT_SIGNAL_RE.test(tw.text) && !/OPC|VibeCoding|杭州.*局|杭州.*聚/i.test(tw.text)) continue;

        const m = tw.href.match(/\/([^/]+)\/status\/(\d+)/);
        if (!m) continue;
        const handle = tw.handle || m[1];
        const statusId = m[2];
        if (collected.has(statusId)) continue;

        const publishedAt = toIsoDate(tw.datetime) || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
        collected.set(statusId, {
          id: `x-${statusId}`,
          author: tw.author,
          handle,
          text: tw.text,
          publishedAt,
          coverUrl: tw.coverUrl,
          url: `https://x.com/${handle}/status/${statusId}`
        });
      }
    }
  } finally {
    await page.close();
  }

  if (authBlocked) {
    console.log("⚠️ X (Twitter) 未登录或登录态已过期，保留现有 data/x-events.json（请运行 一键登录小红书和X.ps1 重新登录）。");
    return { ok: false, count: 0 };
  }

  const existing = readJsonArray(X_FILE);
  const merged = new Map();
  for (const item of existing) {
    if (item.id) merged.set(item.id, item);
  }
  for (const item of collected.values()) {
    merged.set(item.id, item);
  }

  const cutoffMs = Date.now() - 45 * 86400000;
  const finalList = [...merged.values()]
    .filter((item) => {
      if (!item.publishedAt) return true;
      const ms = new Date(`${item.publishedAt}T00:00:00+08:00`).getTime();
      return Number.isNaN(ms) || ms >= cutoffMs;
    })
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""))
    .slice(0, 35);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(X_FILE, JSON.stringify(finalList, null, 2), "utf8");
  console.log(`✅ X (Twitter) 0 Token 同步完成：本次新抓 ${collected.size} 条，合并入库 ${finalList.length} 条 -> data/x-events.json`);
  return { ok: true, count: finalList.length };
}

async function main() {
  if (LOGIN_MODE) {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    const exe = detectBrowserExecutable();
    if (!exe) {
      console.error("❌ 未找到本地 Edge 或 Chrome 浏览器。");
      process.exit(1);
    }
    console.log("🔐 正在启动【原生无自动化标记】浏览器，请在打开的两个标签页里分别登录【小红书】和【X (Twitter)】...");
    console.log("   （直接用原生浏览器启动，解决 X 登录被风控拦截 / Google 登录提示不安全的问题）");
    const spawnArgs = [
      `--user-data-dir=${PROFILE_DIR}`,
      "--no-first-run",
      "--no-default-browser-check",
      ...(PROXY_URL ? [`--proxy-server=${PROXY_URL}`] : []),
      "https://www.xiaohongshu.com/explore",
      "https://x.com/i/flow/login"
    ];
    const child = spawn(exe, spawnArgs, { stdio: "ignore", detached: false });

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise((resolve) =>
      rl.question("\n✅ 两个网站都登录成功后，请先【关闭这个浏览器窗口】，再回到这里按【回车键】开始测试采集...", () => {
        rl.close();
        resolve();
      })
    );
    try {
      child.kill();
    } catch {
      // already closed by user
    }
    console.log("💾 登录态已保存到:", PROFILE_DIR);
    return;
  }

  console.log("🤖 启动小红书 + X (Twitter) 本机 0 Token 定时静默采集...");
  const context = await launchBrowser(true);
  try {
    await syncXiaohongshu(context);
    await syncXTwitter(context);
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error("社媒本地同步异常:", err.message);
  process.exit(0); // 不阻断后续全量 9 源采集
});
