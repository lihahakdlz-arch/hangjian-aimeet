import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsPath = path.resolve(__dirname, "../data/events-live.json");
const outDir = path.resolve(__dirname, "../preview-v3");
fs.mkdirSync(outDir, { recursive: true });

const live = JSON.parse(fs.readFileSync(eventsPath, "utf8"));

const circles = [
  {
    id: "circle-waytoagi",
    name: "WaytoAGI · 杭州同路人",
    platform: "X / 社区官网",
    platformKey: "x",
    district: "西湖区 · 云谷",
    type: "开源共学与黑客松",
    desc: "国内最活跃的 AI 知识库与线下实践社群，杭州常驻云谷与魔搭空间举办共创营与切磋会。",
    url: "https://events.waytoagi.com/",
    tags: ["AI工具", "黑客松", "新手友好"],
    keyword: "WaytoAGI"
  },
  {
    id: "circle-qishifu",
    name: "启师傅 · AI Demo Day",
    platform: "小红书 / 官网",
    platformKey: "xiaohongshu",
    district: "余杭区 · 未来科技城",
    type: "主理人小型局",
    desc: "杭州本地极受欢迎的 AI Builder 路演与产品交流主理人，高频在小红书发布线下 Demo Day 与实操复盘。",
    url: "https://qishifu.ai/demoday/",
    tags: ["Demo Day", "独立开发", "小红书"],
    keyword: "Demo"
  },
  {
    id: "circle-vibefriends",
    name: "VibeCafé / VibeFriends 杭州",
    platform: "公众号 / 线下周四局",
    platformKey: "wechat",
    district: "西湖区 / 良渚",
    type: "Coffee Chat",
    desc: "每周四杭州线下 Vibe Coding 与 AI 开发者轻松小聚，主要通过公众号与社群通知，无需正式演讲。",
    url: "https://vibecafe.ai/thursday",
    tags: ["VibeCoding", "周四小聚", "公众号"],
    keyword: "coffee"
  },
  {
    id: "circle-liangzhu",
    name: "自由良渚 · AI 创作者社区",
    platform: "小红书 / 即刻",
    platformKey: "xiaohongshu",
    district: "良渚",
    type: "主理人小型局",
    desc: "良渚文化村与大谷仓周边的独立开发者、AI 创作者与数字游民聚集地，高频产生小型沙龙与夜话。",
    url: "https://m.okjike.com/users/BCF44823-B2AF-4216-BD56-4B881554266B",
    tags: ["独立开发", "数字游民", "OPC"],
    keyword: "主理人"
  },
  {
    id: "circle-unihub",
    name: "UniHub 一人宇宙 · OPC 社区",
    platform: "公众号 / 官网",
    platformKey: "wechat",
    district: "上城区 · 钱江新城",
    type: "OPC 创业交流",
    desc: "杭州钱江新城 AI 超级个体与一人公司创业社区，定期在公众号发布 AI 商业化与获客闭门交流。",
    url: "https://unihubopc.com/",
    tags: ["OPC", "一人公司", "商业化"],
    keyword: "OPC"
  },
  {
    id: "circle-cursor-hz",
    name: "Cursor / TRAE 杭州组织者",
    platform: "X / 官方论坛 / Luma",
    platformKey: "x",
    district: "滨江区 / 余杭区",
    type: "AI 编程实操",
    desc: "聚焦 AI Coding（Cursor / TRAE / Claude Code）的杭州本地开发者聚会、Build Night 与工作坊。",
    url: "https://forum.trae.cn/c/6-category/6",
    tags: ["AI编程", "Build Night", "X"],
    keyword: "Agent"
  },
  {
    id: "circle-modelscope",
    name: "魔搭开发者中心 · 云谷空间",
    platform: "公众号 / 官网",
    platformKey: "wechat",
    district: "西湖区 · 云谷",
    type: "大模型与开源生态",
    desc: "阿里魔搭社区在杭州云谷落地的线下实体空间，高频承办高校训练营、Agent 实战营与开源峰会。",
    url: "https://modelscope.cn/events",
    tags: ["开源模型", "实体空间", "训练营"],
    keyword: "魔搭"
  },
  {
    id: "circle-peifengshe",
    name: "培风社 · SiLabs",
    platform: "公众号 / 官网",
    platformKey: "wechat",
    district: "上城区",
    type: "技术沙龙与路演",
    desc: "专注上城区 AI 技术沙龙、创业下午茶与项目闭门路演的本地硬核社区。",
    url: "https://si-labs.cn/peifengshe.html",
    tags: ["下午茶", "项目路演", "上城"],
    keyword: "AI"
  }
];

const bundleJs = `// Auto-generated from data/events-live.json\nwindow.HANGJIAN_DATA = ${JSON.stringify(live, null, 2)};\nwindow.HANGJIAN_CIRCLES = ${JSON.stringify(circles, null, 2)};\n`;
fs.writeFileSync(path.join(outDir, "data-bundle.js"), bundleJs, "utf8");
const siteDir = path.resolve(__dirname, "../site");
fs.mkdirSync(siteDir, { recursive: true });
fs.writeFileSync(path.join(siteDir, "data-live.js"), bundleJs, "utf8");
console.log("✅ 已同步生成 preview-v3/data-bundle.js 与 site/data-live.js，活动数:", live.events.length, "圈子数:", circles.length);
