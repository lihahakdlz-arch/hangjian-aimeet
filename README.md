# 杭见（杭州 AI 活动雷达 / AIMEET）

面向杭州本地的 AI、科技与创新创业线下活动聚合与圈子连接平台，基于 **GitHub Actions 全自动多源采集 + GitHub Pages 静态托管** 免费运行。

## 常用入口

- **正式线上主站（GitHub Pages，现行）**：`https://lihahakdlz-arch.github.io/hangjian-aimeet/`
- **历史归档入口（已停用）**：
  - 历史 Netlify 站点（免费额度已满，不再更新）：`https://aimeet-hz.netlify.app`
  - 历史 DKFile 静态页面（`dkfile.net/lihaha/hangzhou-ai-*.html`）：早期 ChatGPT Sites 私有后台方案，已全面下线归档

## 现行生产架构

```text
GitHub Actions (.github/workflows/crawl-hangjian.yml)
  ├─ 定时触发：每日 3 次（北京时间 08:00 / 13:00 / 20:00，UTC 00:00 / 05:00 / 12:00）及手动触发
  ├─ Step 1: node crawler/run.mjs
  │    ├─ 11 路自动信源 + data/manual-events.json（人工/Issue 投喂）
  │    ├─ 48h 有效期单源兜底缓存（data/source-cache/，CI 持久化）
  │    ├─ 时间窗口与质量分过滤 + 去重 + 可选 LLM 精炼（data/llm-cache.json）及精炼后二次复核
  │    ├─ 社媒线索结构化分层（crawler/lib/leads.mjs）+ Google News 中转链直链解码与 60 天缓存（crawler/lib/url-resolver.mjs、data/url-cache.json）
  │    └─ 输出 data/events-live.json 与 data/crawl-report.json
  ├─ Step 2: node crawler/build-bundle.mjs
  │    └─ 打包紧凑版 site/data-live.js（单一全局对象 window.__HANGJIAN_LIVE__）
  └─ Step 3: 自动提交数据变更并部署 site/ 至 GitHub Pages
```

辅助工作流：
- `.github/workflows/deploy-pages.yml`：监听 `site/**` 变更自动部署 GitHub Pages。
- `.github/workflows/ingest-issue.yml`：支持通过带 `ingest-event` 标签的 GitHub Issue 自助投喂单条活动，自动写入 `data/manual-events.json` 并触发重跑与发布。

## 信源清单与收录规则

详见 `crawler/config/sources.json` 与 `crawler/run.mjs`：

- **11 路自动信源（全部启用）**：
  1. `lianpu`：联谱（杭州 AI、杭州 OPC 专题）
  2. `waytoagi`：WaytoAGI 活动页
  3. `huodongxing`：活动行（杭州多关键词）
  4. `luma`：Luma 杭州地理检索、关注日历及 X 发现的 `lu.ma` 活动链接
  5. `official`：国内官方与技术社区（TRAE 论坛、腾讯云沙龙、SegmentFault、启师傅 Demo Day、魔搭社区、猫客厅、CCF YOCSEF 杭州、Meetup、观猹、AGICamp、阿里云、OSChina）
  6. `hangzhou-hubs`：杭州高校与六大创新片区（浙大与高校创新、良渚文化村·玉鸟集、未来科技城·梦想小镇、云谷·云栖小镇、滨江高新·物联网街、钱江新城·产业商界）
  7. `extraPlatforms`：增量高价值平台
     - **活跃子源**：稀土掘金活动 API（`juejin`）、杭州国际会展与科研院所（`expoAndLabs`）、具身智能/AI 硬件/开源（`embodiedHardware`）、杭州创投/产融对接（`vcIndustry`）、年轻创作者与独立开发社区（`nicheCommunities`：Bonjour / 电鸭 / V2EX / DoraHacks·AdventureX / 天目里·大屋顶·良渚 / 豆瓣同城）
     - **已禁用子源**：Eventbrite（`eventbrite`，HTTP 405 拦截）、创投媒体 RSS（`mediaRss`，0 产出）、即刻公开检索（`jike`，HTTP 429 限流）
  8. `x`：X / Twitter（0 Token 公开检索 + 自动提取 `lu.ma`，可选 `X_AUTH_TOKEN`/`X_CT0`）
  9. `xiaohongshu`：小红书（免登录公开线索发现 + 可选 14 天内本地实采 `data/xhs-events.json`）
  10. `wechat`：微信公众号（免登录公开线索发现 + 可选文章链接/RSS 订阅）
  11. `news`：科技资讯 RSS（InfoQ、量子位、极客公园及关键词发现）
- **现行收录与分界规则**：
  - **来源分界（零重合）**：**正式日程**仅收录活动行 / Luma / 联谱 / 官方社区等正式报名页活动；**社媒线索池**统一归集所有未过期的 X / 小红书 / 公众号活动与未定档线索，按「已定档社媒活动（显示正常活动日期、支持导出日历）→ 未定档预告与约局（显示明确发布日期）→ 行业与园区快讯（可折叠）」三层呈现，并自动过滤已落幕通稿；已过期活动统一归入**近期回顾**。
  - **费用规则**：**收费与免费活动均收录展示**（免费、收费、押金、待确认均保留，不因收费过滤活动，由用户自行判断参加）。
  - **范围与质量**：聚焦杭州线下活动，排除纯线上与非活动噪声；默认时间窗口为过去 2 天至未来 90 天（无明确日期线索保留近 25 天），综合分低于 48 分的条目予以过滤。

## 目录结构

| 目录 / 文件 | 说明 |
| --- | --- |
| `crawler/` | 现行多源采集引擎（`run.mjs`）、线索分层（`lib/leads.mjs`）、Google News 直链解码（`lib/url-resolver.mjs` / `resolve-urls.mjs`）、打包器（`build-bundle.mjs`）与信源配置 |
| `site/` | 现行 GitHub Pages 静态前端（极简顶栏、四 Tab 统一五段式详情抽屉与核实/转正闭环：`index.html`、`app.js`、`styles.css`、`data-live.js`） |
| `.github/workflows/` | GitHub Actions 自动采集发布（`crawl-hangjian.yml`）、页面部署（`deploy-pages.yml`）与 Issue 投喂（`ingest-issue.yml`） |
| `data/` | 现行采集数据：`events-live.json`、`crawl-report.json`、`manual-events.json`、`llm-cache.json`、`url-cache.json`、`source-cache/` 等（旧版 `radar-live.json` 已归档） |
| `运行说明.md` | 现行生产架构总览 + 早期演进日志与历史版本验收记录 |
| `一键抓取并发布.ps1` | 本机手动执行采集、打包并推送发布到 GitHub Pages 的快捷脚本 |
| `src/logo-reference/` | 品牌标识与早期辅助参考脚本（原 `src/cloud-data`、`src/gateway`、`src/free-host` 已归档） |
| `scripts/` | 历史阶段（2026-10）的辅助/迁移脚本（归档参考，非现行流水线） |
| `outputs/` | 按日期归档的历史改版交付物、截图与验收报告 |
| `codex对话记录/` | 从 Codex 导出的历史核心排查与改版对话记录 |
| `_杂项归档/` | 已停用的历史前端（`legacy-frontends/`）、历史快照（`legacy-data/radar-live.json`）、旧预览页（`site-previews/`）及零散历史日志 |
| `杭州AI活动雷达-离线备用版.html` | 早期离线备用单页（历史备份） |
