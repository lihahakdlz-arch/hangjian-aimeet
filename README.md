# 杭见（杭州 AI 活动雷达 / AIMEET）

> 整合日期：2026-12-08｜来源：`D:\OneDrive\文档\ChatGPT\杭州活动扒手` 与 Codex 历史对话

## 目录结构

| 目录 / 文件 | 说明 |
| --- | --- |
| `运行说明.md` | 项目演进日志、发布版本记录、采集规则与现行费用规则（**收费与免费活动均收录展示**） |
| `src/` | 核心源码：`cloud-data/`（数据与前端）、`gateway/`（私有后台）、`free-host/`（免费静态托管包）、`logo-reference/`（品牌标识） |
| `data/` | 活动快照 `radar-live.json`、修复批次、心跳与测速 JSON 数据 |
| `scripts/` | 采集、发布、审核、测速与同步脚本（`.mjs`） |
| `outputs/` | 按日期归档的改版交付物、预览页、截图与验收报告 |
| `codex对话记录/` | 从 Codex 导出的 4 份核心对话（卡顿排查、最新网址、AIMEET 湖山日历界面重塑等） |
| `_杂项归档/` | 原目录混放的 C 盘清理脚本/记录、旧日志及历史零散测试文件 |
| `杭州AI活动雷达-离线备用版.html` | 离线备用页面 |

## 常用入口

- 正式线上主站（GitHub Pages，免费不限次）：`https://lihahakdlz-arch.github.io/hangjian-aimeet/`
- 历史 Netlify 站点（额度已满）：`https://aimeet-hz.netlify.app`
