# 杭见 AIMEET · 多源活动采集引擎（0 Token 自动抓取）

## 一、核心能力

- **0 第三方重依赖**：纯 Node.js 24 原生 ESM，10 秒内并发扫完杭州主流 AI 活动源。
- **已打通的实时源**：
  1. **联谱（Lianpu）**：`hangzhou-ai` + `hangzhou-opc` 双专题 + 详情补全（覆盖杭州 AI 沙龙、黑客松、主理人创业局）。
  2. **活动行（Huodongxing）**：杭州 × 8 组 AI 关键词并发检索 + 自动过滤纯线上广告 + 详情页抓时间/地点/费用/主办方。
  3. **WaytoAGI 活动日历**：精准提取全部杭州线下场次与官方报名入口。
  4. **Luma**：杭州经纬度 Discover + AI 社区日历 + 任意 `lu.ma` slug 官方 JSON 补全。
  5. **国内官方/主理人站点**：TRAE 官方社区 JSON、SegmentFault、启师傅 Demo Day。
  6. **全网情报 RSS**：Google News 杭州 AI 活动线索（自动过滤已结束回顾帖）。
  7. **X (Twitter)**：
     - 配置 `X_AUTH_TOKEN` + `X_CT0`（从已登录 X 的浏览器 Cookie 复制一次）即可开启 **X 实时关键词搜索**；
     - 免登录模式下支持通过 `FxTwitter` 解析指定推文，并自动提取推文内的 `lu.ma` 链接联动补全官方详情。
- **一键投喂补漏**：`ingest-link.mjs` 支持直接丢 `lu.ma` 或 `x.com` 链接秒收录进 `data/manual-events.json`。

## 二、常用命令（Windows PowerShell）

```powershell
# 1. 一键全量抓取（走本机代理 7897）
$env:HTTPS_PROXY="http://127.0.0.1:7897"; $env:HTTP_PROXY="http://127.0.0.1:7897"
node --use-env-proxy D:\ai工作区\Gemini\杭见\crawler\run.mjs

# 2. 开启 X (Twitter) 实时关键词搜索（填入浏览器 X Cookie 中的 auth_token 和 ct0）
$env:X_AUTH_TOKEN="你的auth_token"; $env:X_CT0="你的ct0"
node --use-env-proxy D:\ai工作区\Gemini\杭见\crawler\run.mjs

# 3. 随手投喂一条 Luma 或 X 活动链接
node --use-env-proxy D:\ai工作区\Gemini\杭见\crawler\ingest-link.mjs https://lu.ma/aichristmas2026
```

## 三、输出文件

- [events-live.json](file:///D:/ai工作区/Gemini/杭见/data/events-live.json)：清洗、分类、去重后的完整杭州 AI 活动数据（供新版前端直接读取）。
- [crawl-report.json](file:///D:/ai工作区/Gemini/杭见/data/crawl-report.json)：每轮各渠道抓取数、城区分布、分类分布与报错明细。
