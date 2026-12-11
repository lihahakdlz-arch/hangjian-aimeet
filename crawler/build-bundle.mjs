import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsPath = path.resolve(__dirname, "../data/events-live.json");
const live = JSON.parse(fs.readFileSync(eventsPath, "utf8"));

const circles = [
  {
    id: "circle-stack-anyway",
    name: "观点跃迁 · STACK ANYWAY",
    platform: "小红书 / 微信工作坊",
    platformKey: "xiaohongshu",
    district: "西湖区 · 云谷",
    type: "AI 硬件与实操工作坊",
    desc: "佳一 × 美式等一线 AI Builder 主理的硬核线下工作坊（如《一起玩硬件》），1小时讲解 + 2小时实操答疑，真动手出原型。",
    url: "https://www.xiaohongshu.com/search_result?keyword=Jiayi1AI",
    tags: ["AI硬件", "Workshop", "实操答疑"],
    keyword: "硬件"
  },
  {
    id: "circle-datawhale",
    name: "Datawhale · 杭州开源共学",
    platform: "开源社区 / 公众号",
    platformKey: "wechat",
    district: "西湖区 / 余杭区",
    type: "开源 AI 实战营",
    desc: "国内最具影响力的 AI 开源学习组织之一，在杭州高频举办 Agent、大模型应用与硬件共学工作坊。",
    url: "https://www.datawhale.cn/",
    tags: ["开源", "共学", "实战"],
    keyword: "Datawhale"
  },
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
  },
  {
    id: "circle-tencent-hz",
    name: "腾讯云开发者沙龙 · 杭州",
    platform: "官网 / 公众号",
    platformKey: "wechat",
    district: "杭州市区",
    type: "大厂开发者沙龙",
    desc: "腾讯云官方在杭州举办的 AI 垂直落地实战日、WorkBuddy FDE 精英班与架构师峰会。",
    url: "https://cloud.tencent.com/developer/salon/activities?city=1098",
    tags: ["腾讯云", "FDE", "免费"],
    keyword: "腾讯云"
  },
  {
    id: "circle-watcha",
    name: "观猹 · AI 爱好者活动",
    platform: "官网 / 小红书",
    platformKey: "xiaohongshu",
    district: "杭州市区",
    type: "AI 产品与创作者聚会",
    desc: "前沿科技与 AI 产品爱好者社区，不定期在杭州举办观猹线下沙龙与观猹大会。",
    url: "https://watcha.cn/activities",
    tags: ["AI产品", "创作者", "观猹"],
    keyword: "观猹"
  },
  {
    id: "circle-agicamp",
    name: "模力工场 · AGI Camp",
    platform: "官网 / 公众号",
    platformKey: "wechat",
    district: "杭州市区",
    type: "大模型开源社区",
    desc: "聚焦大模型应用与 AI 开发者实战的社区活动平台，覆盖线下技术沙龙与共创营。",
    url: "https://meet.agicamp.com/",
    tags: ["大模型", "开源", "实操"],
    keyword: "模力"
  },
  {
    id: "circle-ccf-hz",
    name: "CCF YOCSEF 杭州",
    platform: "学会官网",
    platformKey: "wechat",
    district: "西湖区 / 浙大",
    type: "硬核学术与观点论坛",
    desc: "中国计算机学会青年计算机科技论坛杭州分论坛，高频举办 AI、OPC 与产学研深度思辨会。",
    url: "https://www.ccf.org.cn/YOCSEF/Branches/Hangzhou/News/",
    tags: ["CCF", "学术", "观点论坛"],
    keyword: "CCF"
  },
  {
    id: "circle-gdg-hz",
    name: "杭州 GDG（谷歌开发者社区）",
    platform: "活动行 / 官网",
    platformKey: "x",
    district: "杭州市区",
    type: "国际化开发者社群",
    desc: "杭州历史最悠久的开放技术社区之一，定期举办 DevFest、Build with AI 与 Gemini 实战工作坊。",
    url: "https://hangzhougdg.huodongxing.com/",
    tags: ["GDG", "BuildWithAI", "开源"],
    keyword: "GDG"
  }
];

const bundleJs = `// Auto-generated from data/events-live.json\nwindow.HANGJIAN_DATA = ${JSON.stringify(live, null, 2)};\nwindow.HANGJIAN_CIRCLES = ${JSON.stringify(circles, null, 2)};\n`;
const siteDir = path.resolve(__dirname, "../site");
fs.mkdirSync(siteDir, { recursive: true });
fs.writeFileSync(path.join(siteDir, "data-live.js"), bundleJs, "utf8");
console.log("✅ 已生成 site/data-live.js，活动数:", live.events.length, "圈子数:", circles.length);
