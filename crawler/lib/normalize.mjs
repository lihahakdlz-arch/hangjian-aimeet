import crypto from "node:crypto";

export function decodeHtml(str = "") {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(html = "") {
  return decodeHtml(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

function isNonGoogleArticleUrl(candidate = "") {
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host === "news.google.com" || host === "google.com" || host.endsWith(".google.com") || host.endsWith(".gstatic.com")) {
      return false;
    }
    // Avoid bare publisher homepage URLs when looking for an article link
    if (!u.pathname || u.pathname === "/") return false;
    return true;
  } catch {
    return false;
  }
}

export function extractRealArticleUrl(rawLink = "", rawDescHtml = "", rawItemXml = "") {
  const link = decodeHtml(rawLink || "").trim();
  if (!link) return "";

  let isGoogleNews = false;
  try {
    const parsed = new URL(link);
    isGoogleNews = parsed.hostname.toLowerCase() === "news.google.com";
    const directParam = parsed.searchParams.get("url");
    if (directParam && isNonGoogleArticleUrl(directParam)) return directParam;
  } catch {
    return link;
  }
  if (!isGoogleNews) return link;

  // 1. Prefer real article URL embedded in description HTML or item XML links
  const candidates = [];
  const descDecoded = decodeHtml(String(rawDescHtml || "").replace(/<!\[CDATA\[|\]\]>/g, ""));
  for (const src of [String(rawDescHtml || ""), descDecoded, String(rawItemXml || "")]) {
    if (!src) continue;
    for (const m of src.matchAll(/<a\s+[^>]*href=["'](https?:\/\/[^"'\s<>]+)["']/gi)) {
      candidates.push(decodeHtml(m[1]));
    }
    for (const m of src.matchAll(/<guid[^>]*>(https?:\/\/[^<\s]+)<\/guid>/gi)) {
      candidates.push(decodeHtml(m[1]));
    }
    for (const m of src.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
      candidates.push(decodeHtml(m[0].replace(/[),.;]+$/, "")));
    }
  }
  for (const c of candidates) {
    if (isNonGoogleArticleUrl(c)) return c;
  }

  // 2. Best-effort decode of legacy Google News base64 article tokens (CBMi...)
  const tokenMatch = link.match(/\/articles\/([A-Za-z0-9_-]{20,})/);
  if (tokenMatch) {
    try {
      const b64 = tokenMatch[1].replace(/-/g, "+").replace(/_/g, "/");
      const buf = Buffer.from(b64, "base64").toString("latin1");
      const urlHit = buf.match(/https?:\/\/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]{10,}/);
      if (urlHit && isNonGoogleArticleUrl(urlHit[0])) {
        return urlHit[0];
      }
    } catch {
      // ignore decode failures
    }
  }

  return link;
}

export const HUB_ZONES = [
  "良渚",
  "未来科技城",
  "云谷·西湖",
  "滨江高新",
  "钱江新城",
  "其他片区"
];

export const CATEGORIES = [
  "实操工作坊",
  "黑客松·Demo",
  "产业与商业峰会",
  "创始人·主理人局",
  "跨界与学术沙龙"
];

const DISTRICT_RULES = [
  {
    name: "良渚",
    pattern:
      /良渚|文化村|大谷仓|大屋顶|瓶窑|玉鸟集|良渚新城|良渚实验室|梦栖小镇|自由良渚|良渚数字文化|安溪|玉鸟流苏/
  },
  {
    name: "余杭区",
    pattern:
      /余杭|未来科技城|梦想小镇|亲橙里|阿里巴巴西溪|阿里西溪|淘宝城|海创园|仓前|五常|欧美金融城|EFC|人工智能小镇|云城|杭州西站|同花顺|字节跳动|绿汀路|余杭塘路|良睦路|海曙路|荆长大道|之江实验室|南湖科学中心|未来研创园|菜鸟总部|钉钉|浙大校友企业总部|恒生科技园|中电海康|启师傅|闲林/
  },
  {
    name: "西湖区",
    pattern:
      /西湖区|云谷|云栖|云栖小镇|紫金港|西溪谷|浙大|浙江大学|玉泉|文三|文二|文一西路|文一|黄龙|转塘|艺创|西湖大学|灯彩街|天目里|古墩路|学院路|教工路|玉古路|西溪|蚂蚁|蚂蚁A空间|蚂蚁Z空间|三墩|蒋村|留下|小和山|浙工大|浙江工业大学|之江|龙坞|翠苑|北山|灵隐|紫霞街|魔搭|云谷小镇|云谷中心|浙大科技园|求是村|中国美院|象山|杭师大|WaytoAGI|观点跃迁/i
  },
  {
    name: "滨江区",
    pattern:
      /滨江|高新区|杭州高新|物联网街|物联网|智造谷|网易|海康|大华|吉利|宇树|宇视|新华三|长河|星光大道|宝龙城|江陵路|白马湖|网商路|信诚路|江南大道|滨康路|浦沿|火炬大道|阿里中心|东信大道|伟业路|六和路|聚才路|江晖路|滨盛路|滨和路|西兴|智慧新天地|海创基地|零磁谷|北航杭州|大创小镇|丹枫路|江汉路|星耀城/
  },
  {
    name: "上城区",
    pattern:
      /上城|钱江新城|市民中心|近江|吴山|湖滨|来福士|新业路|UDC|望江|彭埠|丁兰|南星|钱江路|庆春|解放路|延安路|凤起路|四季青|江干|城站|杭州东站|万象城|高德置地|平安金融中心|迪凯|宏程|钱江国际时代广场|新塘路|富春路|之江路|九堡|笕桥|培风社|UniHub|一人宇宙|南宋御街|河坊街|凯旋|采荷/i
  },
  {
    name: "拱墅区",
    pattern:
      /拱墅|运河|杭钢|武林|申花|远洋乐堤港|新天地|智慧网谷|城北|大关|祥符|东新|湖墅|莫干山路|大悦城|拱宸桥|康桥|半山|石桥|朝晖|文晖|米市巷|小河|和睦|湖州街|萍水街|登云路|丽水路|浙大城市学院|远洋国际|英蓝中心|杭州中心|武林广场|嘉里中心|西湖文化广场/
  },
  {
    name: "萧山区",
    pattern:
      /萧山|钱江世纪城|奥体|国际博览中心|国博|信息港|图灵小镇|湘湖|博奥|宁围|亚运村|传化|萧山科技城|钱湾智谷|机器人小镇|奔竞大道|市心路|金城路|鸿宁路|民和路|平澜路|杭州湾信息港|萧山机场|盈丰/
  },
  {
    name: "钱塘区",
    pattern:
      /钱塘|下沙|医药港|大江东|杭电|杭州电子科技大学|浙江理工大学|中国计量大学|浙工商|浙江工商大学|白杨|金沙湖|和达|新加坡杭州科技园|下沙大学城/
  },
  {
    name: "临平区",
    pattern: /临平|艺尚小镇|算力小镇|临平新城|超山|塘栖|东湖|星桥|乔司|崇贤|南苑/ }
];

const HUB_ZONE_PATTERNS = [
  {
    zone: "良渚",
    pattern:
      /良渚|文化村|大谷仓|大屋顶|瓶窑|玉鸟集|玉鸟流苏|安溪|良渚新城|良渚实验室|梦栖小镇|自由良渚|良渚数字文化/
  },
  {
    zone: "未来科技城",
    pattern:
      /未来科技城|未科|梦想小镇|海创园|仓前|五常|欧美金融城|EFC|西溪园区|人工智能小镇|云城|杭州西站|阿里巴巴西溪|阿里西溪|淘宝城|亲橙里|之江实验室|南湖科学中心|浙大校友企业总部|未来研创园|菜鸟总部|钉钉|恒生科技园|中电海康|字节跳动|同花顺|绿汀路|余杭塘路|良睦路|海曙路|启师傅|余杭/i
  },
  {
    zone: "云谷·西湖",
    pattern:
      /云谷|云谷小镇|云谷中心|云栖|云栖小镇|西湖大学|浙大|浙江大学|紫金港|玉泉|西溪谷|西溪|文三|文二|文一西路|黄龙|天目里|蚂蚁|蚂蚁A空间|蚂蚁Z空间|魔搭|模域空间|智慧网谷|艺创|转塘|三墩|蒋村|西湖区|浙大科技园|求是村|浙工大|浙江工业大学|中国美院|学院路|教工路|古墩路|WaytoAGI|观点跃迁|CCF\s*YOCSEF/i
  },
  {
    zone: "滨江高新",
    pattern:
      /滨江|高新区|杭州高新|物联网小镇|物联网街|物联网|智造谷|网易|海康|大华|吉利|宇树|宇视|新华三|白马湖|星光大道|星耀城|宝龙城|长河|浦沿|西兴|网商路|信诚路|江南大道|火炬大道|滨康路|滨盛路|滨和路|江陵路|江汉路|江晖路|丹枫路|伟业路|东信大道|聚才路|阿里中心|智慧新天地|海创基地|零磁谷|北航杭州|大创小镇/
  },
  {
    zone: "钱江新城",
    pattern:
      /钱江新城|钱江世纪城|奥体|莲荷里|博奥|湘湖|市民中心|来福士|万象城|高德置地|平安金融中心|迪凯|未来数智港|杭州东站|新业路|富春路|钱江路|UDC|望江|近江|湖滨|庆春|上城|国际博览中心|国博|亚运村|图灵小镇|杭州湾信息港|信息港|钱湾智谷|萧山科技城|UniHub|一人宇宙|培风社/i
  }
];

const ONLINE_ONLY_RE =
  /线上招商|官方线上|纯线上|线上活动|线上直播|线上分享|线上沙龙|线上讲座|线上公开课|线上圆桌|线上训练营|线上课程|线上闭门(?:课|课程|会|分享|沙龙)?|线上微课|线上\s*\+\s*线下|腾讯会议|飞书会议|钉钉直播|视频号直播|抖音直播|B站直播|zoom会议|webinar|直播间观看|在线直播课|直播课/i;
const OFFLINE_HINT_RE =
  /线下|现场|面对面|路演厅|咖啡|园区|大厦|广场|小镇|酒店|空间|中心\s*\d|号楼|\d+楼|\d+层|云谷|云栖|良渚|未来科技城|梦想小镇|紫金港|玉泉|滨江|钱江新城|天目里|大屋顶|玉鸟集|国博|奥体|产业园|报告厅|礼堂|会展中心/;

// Ruthlessly block MLM/franchise/tax-course/cert-spam/traffic-hype/pure-sales/anxiety-bait noise while protecting legitimate startup, Demo Day, founder & industry collab events
const NOISE_PROMO_RE =
  /官方线上招商会|招商加盟|加盟招商|代理加盟|品牌加盟|项目加盟|行业加盟|加盟发布会|全国招商|代理招募|代理分销|渠道招募|算力代理|中转分销|分销平台|代理商招募|经销商大会|城市合伙人招募|财税筹划|税务筹划|避税|记账报税|财税合规课|财税沙龙|股权激励课|企业出海财税|法税|私域变现|私域割韭菜|裂变获客|流量密码|全域获客|GEO(?:代运营|包排名|引流)获客|抢单与破局|卖课|引流获客|副业变现|副业搞钱|AI变现|从小白到精通|小白到精通|小白月入|零基础变现|零基础.*上手|人人都能上手|破解.*焦虑|告别.*焦虑|缓解.*焦虑|暴富|变现训练营|变现实操|直播带货培训|抖音起号|小红书起号|矩阵获客|漫剧.*商业变现|短剧投流|闲鱼副业|跨境铺货|全媒体运营师|训练师证书|高级工程师培训班|实战训练营暨.*培训|行业年度评选|年度评选|证书学习|证书培训|职业资格证|考证班|拿证|技能等级认定|算法备案|大模型备案|产品免费试用|RFID|阅读器|技术伙伴招募|免费企业AI转型诊断|活动全汇总|活动清单[:：]|月排期（\d+场|活动排期（\d+场|专场招聘会|房产推介|理财讲座|保险说明会|医美|养生课/i;

// Positive signal: under-35 young business, AI hands-on, cross-border growth, founders/hosts & fun youth salons
export const YOUNG_BUSINESS_RE =
  /青年创业|轻创业|90后|00后|年轻创业|年轻创始人|主理人|破冰|小局|主题饭局|茶局|coffee\s*chat|夜话|围炉|读书会|思想沙龙|设计沙龙|跨界分享|播客线下|文创沙龙|opc|一人公司|超级个体|独立开发|vibe\s*coding|黑客松|hackathon|demo\s*day|实战营|工作坊|workshop|跨境电商|亚马逊|tiktok|独立站|dtc|品牌增长|新消费|消费品牌|电商运营|内容增长|增长黑客|增长操盘|产品经理|商业化|ai\s*实战|ai\s*落地|出海增长|商务交流|商务沙龙|资源对接|founder/i;

// Downrank signal: traditional government/SOE/old-guard chamber conferences, scripted leadership speeches, awards & retirement events
export const TRADITIONAL_OLD_GUARD_RE =
  /华商创新论坛|年度颁奖盛典|颁奖盛典|颁奖典礼|表彰大会|行业协会年会|商会年会|企业家年会|老字号|银发经济|退休|老年大学|中老年|政务培训|党建|招商引资推介会|领导讲话|政协|(?<![创始伙器达新千万百亿华个法军老艺猎众成])人大(?:代表|常委会|会议|工作|调研|座谈|机关|委员|代表团)?(?![学数据模型脑赛比会])/i;

const YOUNG_GROWTH_RE =
  /跨境电商|亚马逊|tiktok|独立站|dtc|品牌增长|新消费|消费品牌|电商运营|内容增长|增长黑客|出海增长|商业化/i;

const FUN_SALON_RE =
  /主题饭局|茶局|读书会|思想沙龙|设计沙龙|跨界分享|播客线下|文创沙龙|破冰|小局|coffee\s*chat|夜话|围炉|市集/i;

// Pure literary / book-club / film-screening events (kept in "all", capped below "featured" unless title has AI/tech/biz focus)
export const PURE_LITERARY_CLUB_RE =
  /读书会|新书分享|书店分享|文学沙龙|诗会|诗歌|小说分享|共读|观影会|电影放映/i;

const LITERARY_TECH_BIZ_EXCLUDE_RE =
  /\bAI\b|人工智能|大模型|Agent|创业|商业|出海|跨境|投融资|增长|产品|架构|开源|开发者|黑客松|路演|创始人|私董|CEO|品牌营销|电商/i;

export function isPureLiteraryClub(title = "", summary = "") {
  const t = String(title || "");
  if (!PURE_LITERARY_CLUB_RE.test(t)) return false;
  if (LITERARY_TECH_BIZ_EXCLUDE_RE.test(t)) return false;
  return true;
}

// Target domain: AI + broader tech / startup / young business / cross-border / fun youth salons / hardware / VC / academic frontier
const TARGET_EVENT_RE =
  /\bAI\b|AIGC|AGI|LLM|RAG|Agent|MCP|Claude|Cursor|OpenAI|Gemini|DeepSeek|Kimi|Qwen|TRAE|Dify|Vibe\s*Coding|OPC|SaaS|Web3|IoT|人工智能|大模型|智能体|具身智能|人形机器人|机器人|算力|深度学习|机器学习|多模态|算法|提示词|开源|魔搭|Datawhale|WaytoAGI|GDG|CCF|云计算|云原生|芯片|半导体|物联网|低空经济|无人机|智能制造|生物科技|新能源|量子|硬件|开发板|3D打印|独立开发|超级个体|开发者|架构|编程|黑客松|Hackathon|Demo\s*Day|路演|创业|创始人|联合创始人|Founder|CEO|CTO|投融资|创投|VC|天使投资|投资人|孵化器|加速器|产业对接|生态合作|商业化|出海|全球化|供应链|数字化|独角兽|专精特新|主理人|闭门|创新大会|科技|峰会|论坛|校友|创新院|实验室|研究院|学术|论文|产学研|工作坊|Workshop|沙龙|跨境电商|亚马逊|TikTok|独立站|DTC|品牌增长|新消费|消费品牌|电商运营|内容增长|增长黑客|产品经理|轻创业|青年创业|90后|00后|资源对接|商务交流|商务沙龙|主题饭局|茶局|读书会|思想沙龙|设计沙龙|跨界分享|播客线下|文创沙龙/i;

// Dual-dimension scoring regexes
const KNOW_HANDS_ON_RE =
  /workshop|工作坊|实操|动手|开发板|3d打印|build\s*night|coding|vibe\s*coding|claude|cursor|trae|dify|mcp|原型|答疑|实战营|训练营|共学|代码|手把手|体验营|上手|部署/i;
const KNOW_TECH_DEPTH_RE =
  /大模型|开源模型|开源|多模态|算法|架构|工程|系统设计|算力|推理|微调|agent|智能体|rag|魔搭|datawhale|gdg|技术深度|开发者|架构师|芯片|云原生|内核|底层/i;
const KNOW_HARDWARE_RE =
  /硬件|开发板|3d打印|机器人|具身智能|人形机器人|物联网|iot|低空|无人机|智能制造|芯片|半导体|传感器|嵌入式|宇树/i;
const KNOW_ACADEMIC_RE =
  /学术|论文|西湖大学|浙大|浙江大学|之江实验室|ccf|yocsef|研究院|实验室|前沿|思辨|教授|博士|院士|产学研|交叉学科|高校/i;
const KNOW_INSIGHT_RE =
  /趋势|洞察|报告|方法论|案例|复盘|商业化|出海|行业|峰会|论坛|分享会|拆解|白皮书|增长实战|产品经理|产品设计/i;

const COLLAB_FOUNDER_RE =
  /创始人|联合创始人|founder|ceo|cto|合伙人|创业者|创业局|企业负责人|高管|决策者|董事长|总经理|创业沙龙|创业营|创业大会/i;
const COLLAB_PITCH_VC_RE =
  /demo\s*day|路演|投融资|创投|投资人|vc|天使|融资|项目对接|资本|孵化|加速|黑客松|hackathon|比赛|大赛|创赛|组队|共创/i;
const COLLAB_INDUSTRY_RE =
  /产业对接|生态合作|供需对接|政企|园区|供应链|产业峰会|产业大会|生态大会|商业合作|出海对接|跨境合作|渠道合作|联创|合作交流|资源对接/i;
const COLLAB_CURATED_RE =
  /主理人|闭门|围炉|饭局|酒会|下午茶|coffee\s*chat|咖啡|茶话|夜话|破冰|小聚|同路人|面对面|圆桌|私董|链接/i;
const COLLAB_COMMUNITY_RE =
  /opc|独立开发|超级个体|校友|校友会|浙大校友|社群|社区|开放日|市集|builder|创作者|开发者大会|嘉年华/i;

const GENERIC_FILLER_RE = /企业转型|赋能百业|营销推广|品牌曝光|通用讲座/i;

export function detectDistrict(text = "") {
  const s = String(text || "");
  for (const rule of DISTRICT_RULES) {
    if (rule.pattern.test(s)) return rule.name;
  }
  if (/线上|腾讯会议|飞书|zoom|直播|online/i.test(s) && !/杭州|西湖|滨江|余杭|拱墅|上城|萧山|良渚|云谷|钱塘|临平/.test(s)) {
    return "线上";
  }
  return "杭州市区";
}

export function detectHubZone(district = "", text = "") {
  const hay = `${text || ""} ${district || ""}`;
  for (const rule of HUB_ZONE_PATTERNS) {
    if (rule.pattern.test(hay)) return rule.zone;
  }
  if (district === "良渚") return "良渚";
  if (district === "余杭区") return "未来科技城";
  if (district === "西湖区") return "云谷·西湖";
  if (district === "滨江区") return "滨江高新";
  if (district === "上城区") return "钱江新城";
  return "其他片区";
}

export function detectCategory(title = "", summary = "", tags = []) {
  if (isPureLiteraryClub(title, summary)) {
    return "跨界与学术沙龙";
  }
  const hay = `${title} ${summary} ${(tags || []).join(" ")}`.toLowerCase();
  if (/黑客松|hackathon|demo\s*day|路演|创客马拉松|比赛|大赛|挑战赛|创赛|共创营|72h|48h|作品展/.test(hay)) {
    return "黑客松·Demo";
  }
  if (/创始人|联合创始人|founder|ceo|cto|主理人|闭门|围炉|饭局|酒会|coffee\s*chat|咖啡|茶话|夜话|破冰|小聚|opc|独立开发者|超级个体|vibecaf|同路人|下午茶|创业局|投资人局|校友聚会/.test(hay)) {
    return "创始人·主理人局";
  }
  if (/workshop|工作坊|实操|动手|训练营|实战营|开发板|3d打印|build\s*night|编程|答疑|体验营|共学|手把手|vibe\s*coding|实战日/.test(hay)) {
    return "实操工作坊";
  }
  if (/峰会|大会|summit|conf|年会|博览会|生态大会|开发者大会|产业大会|嘉年华|产业对接|供需对接|投融资峰会|出海峰会|商业峰会/.test(hay)) {
    return "产业与商业峰会";
  }
  if (/学术|论文|思辨|ccf|yocsef|西湖大学|浙大|之江实验室|研究院|实验室|跨界|艺术|设计|圆桌|沙龙|论坛|讲座|开放日|市集|分享会/.test(hay)) {
    return "跨界与学术沙龙";
  }
  return "跨界与学术沙龙";
}

const COFFEE_CHAT_RE =
  /coffee\s*chat|咖啡|小聚|闭门|主理人|围炉|夜话|同路人|下午茶|约聊|约咖啡|vibe\s*caf|opc|独立开发者|超级个体|破冰|饭局|茶局/i;
const HUGE_SUMMIT_RE = /峰会|博览会|嘉年华|千人大会|世界.*大会|国际.*大会|开发者大会|产业大会|年会|summit|conference|\bexpo\b/i;
const INTIMATE_OVERRIDE_RE = /coffee\s*chat|闭门|小聚|下午茶|围炉|夜话|约聊|饭局/i;

export function detectCoffeeChat(title = "", summary = "", tags = [], category = "") {
  const hay = `${title} ${summary} ${(tags || []).join(" ")}`;
  if (!COFFEE_CHAT_RE.test(hay) && category !== "创始人·主理人局") return false;
  if (HUGE_SUMMIT_RE.test(title) && !INTIMATE_OVERRIDE_RE.test(hay)) return false;
  return true;
}

export function detectFeeType(feeText = "") {
  const t = String(feeText).trim();
  if (!t || /待确认|未知|未公布|详见/.test(t)) return "待确认";
  if (/免费|0元|¥0|￥0|free|公益/i.test(t) && !/押金|保证金|收费|付费|\d{2,}/.test(t)) return "免费";
  if (/押金|保证金|AA|饮品|消费/i.test(t)) return "AA/押金";
  if (/\d|收费|付费|票|元|¥|￥|\$/.test(t)) return "收费";
  return "待确认";
}

export function isTargetEvent(title = "", summary = "", tags = []) {
  const hay = `${title} ${summary} ${(tags || []).join(" ")}`;
  return TARGET_EVENT_RE.test(hay);
}

// Preserved export for backward compatibility with existing source crawlers
export function isAiRelated(title = "", summary = "", tags = []) {
  return isTargetEvent(title, summary, tags);
}

const NON_HANGZHOU_HOST_RE =
  /(?:在|落地|齐聚|相约)(?:香港|上海|北京|深圳|广州|宁波|苏州|南京|成都|武汉|西安)|(?:香港|上海|北京|深圳|广州|宁波|苏州|南京|成都|武汉|西安)(?:见|站|场|专场|举行|举办|启幕|开幕|线下)|(?:北京|上海|深圳|广州)有什么地方|香港科技园|Science\s*Park|深圳湾|中关村|张江/i;
const EXPLICIT_HANGZHOU_VENUE_RE = /在杭州|杭州站|杭州场|杭州见/;

export function isNonHangzhouVenue(title = "", venue = "", summary = "") {
  const tv = `${title || ""} ${venue || ""}`;
  if (EXPLICIT_HANGZHOU_VENUE_RE.test(tv)) return false;
  if (NON_HANGZHOU_HOST_RE.test(tv)) return true;
  if (summary && NON_HANGZHOU_HOST_RE.test(summary) && !EXPLICIT_HANGZHOU_VENUE_RE.test(`${tv} ${summary}`)) {
    return true;
  }
  return false;
}

export function isHangzhouRelated(text = "") {
  if (isNonHangzhouVenue(text, "", "")) return false;
  return /杭州|hangzhou|西湖|余杭|滨江|拱墅|上城|萧山|良渚|未来科技城|云谷|云栖|钱江新城|西溪|临平|钱塘|浙大|紫金港|玉泉|梦想小镇|玉鸟集|大屋顶|物联网街|白马湖/i.test(
    text
  );
}

export function isOnlineEvent(title = "", venue = "", summary = "") {
  const v = String(venue || "").trim();
  if (/^(?:纯)?线上(?:活动|直播|会议|沙龙|分享)?$/.test(v)) return true;
  const tv = `${title || ""} ${v}`;
  if (ONLINE_ONLY_RE.test(tv) && !OFFLINE_HINT_RE.test(`${v} ${summary || ""}`)) return true;
  return false;
}

export function isOnlineOrNoiseEvent(title = "", venue = "", summary = "") {
  if (isNonHangzhouVenue(title, venue, summary)) return true;
  const tv = `${title} ${venue}`;
  if (NOISE_PROMO_RE.test(`${tv} ${summary}`)) return true;
  if (isOnlineEvent(title, venue, summary)) return true;
  if (/^杭州（详见活动行）$/.test((venue || "").trim()) && (!summary || summary.trim().length < 8)) return true;
  return false;
}

function cleanVenueDisplay(venue = "") {
  return decodeHtml(venue)
    .replace(/^(?:中国)?(?:浙江省?)?杭州市?\s*[/·•\-]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanOrganizerDisplay(organizer = "") {
  return decodeHtml(organizer)
    .replace(/（小红书）|\(小红书\)|（公众号）|\(公众号\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isGenericVenue(venue = "") {
  return !venue || /详见|见报名页|见原文|待定|未知|^杭州市?区?$|^杭州$/.test(venue.trim());
}

function isGenericOrganizer(org = "") {
  return !org || /主办方见原文|活动行主办方|未知来源|详见原文|待确认/.test(org.trim());
}

function extractCleanSummaryHighlight(summary = "", title = "") {
  const raw = decodeHtml(summary || "");
  if (!raw || raw.length < 14) return "";
  // Skip auto-generated crawler boilerplate summaries
  if (/来自「.*」的.*(?:活动情报|活动资讯)|点击原文核对|点击直达.*官方页面报名/.test(raw)) {
    return "";
  }

  let text = raw
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/#[^\s#]{1,24}/g, "")
    .replace(/（(?:状态|发布于)[:：][^）]{1,30}）/g, "")
    .replace(/(?:点击|详见|扫码).*?(?:报名|原文|链接|查看)[。！!]?/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Remove redundant title prefix if summary repeats the title verbatim
  const cleanTitle = decodeHtml(title || "").trim();
  if (cleanTitle.length >= 6 && text.startsWith(cleanTitle)) {
    text = text.slice(cleanTitle.length).replace(/^[\s:：\-—|｜·•，,。]+/, "").trim();
  }

  if (text.length < 14) return "";

  // Take first 1-2 clean sentences up to ~64 chars
  const sentences = text.split(/(?<=[。！？!])/).map((s) => s.trim()).filter(Boolean);
  let picked = sentences[0] || text;
  if (picked.length < 24 && sentences[1] && picked.length + sentences[1].length <= 66) {
    picked = `${picked}${sentences[1]}`;
  }

  if (picked.length > 65) {
    const cut = picked.slice(0, 63);
    const lastBreak = Math.max(cut.lastIndexOf("，"), cut.lastIndexOf("、"), cut.lastIndexOf("；"), cut.lastIndexOf(" "));
    picked = (lastBreak >= 32 ? cut.slice(0, lastBreak) : cut).replace(/[，、；：,\s]+$/, "") + "…";
  } else if (!/[。！？!…]$/.test(picked)) {
    picked = `${picked}。`;
  }

  return picked.length >= 14 ? picked : "";
}

function buildAudienceHint(ev, kTags, cTags, primaryIntent) {
  const hay = `${ev.title || ""} ${ev.summary || ""} ${(ev.tags || []).join(" ")}`;
  if (/金融|fintech|量化|资管/i.test(hay)) return "金融科技从业者、AI 应用负责人与机构决策者";
  if (/出海|跨境|亚马逊|tiktok|独立站|dtc|shopify|全球化/i.test(hay)) {
    return "35岁内跨境出海、DTC品牌与增长操盘手";
  }
  if (/品牌增长|新消费|消费品牌|电商运营|内容增长|增长黑客/i.test(hay)) {
    return "年轻品牌主理人、内容增长与商业化从业者";
  }
  if (/读书会|思想沙龙|设计沙龙|跨界分享|播客线下|文创沙龙/i.test(hay)) {
    return "喜欢跨界交流与同频破冰的年轻创意人与从业者";
  }
  if (/商务交流|商务沙龙|资源对接|主题饭局|茶局/i.test(hay)) {
    return "拓展同城资源的35岁内年轻商务、创始人与合伙人";
  }
  if (/企业管理|高管|ceo|数字化转型|管理者/i.test(hay)) return "年轻业务负责人、创业团队一号位与 AI 落地负责人";
  if (KNOW_HARDWARE_RE.test(hay)) return "具身智能、机器人与 AI 硬件研发及产品实践者";
  if (COLLAB_PITCH_VC_RE.test(hay) && /投融资|投资人|vc|融资|创投|投资意向/i.test(hay)) {
    return "寻找融资与项目的年轻 AI 创始人、早期投资人";
  }
  if (/黑客松|hackathon|共创|快闪营/i.test(hay)) {
    return "热衷组队共创与现场出 Demo 的 AI Builder";
  }
  if (/demo\s*day|路演|大赛/i.test(hay)) {
    return "一线年轻 AI 创业者、独立开发者与早期投资人";
  }
  if (/校友|校友会|校友总会/i.test(hay)) return "高校青年校友、产学研专家与科创项目发起人";
  if (KNOW_ACADEMIC_RE.test(hay)) return "高校研究者、产学研专家与前沿技术探索者";
  if (COLLAB_INDUSTRY_RE.test(hay)) return "产业负责人、生态合作方与年轻商务拓展者";
  if (/opc|一人公司|轻创业|青年创业|90后|00后|超级个体/i.test(hay)) {
    return "35岁内 OPC 超级个体、独立开发者与轻创业者";
  }
  if (COLLAB_FOUNDER_RE.test(hay) || /主理人|闭门/i.test(hay)) {
    return "年轻创始人、社群主理人与一线业务决策者";
  }
  if (KNOW_HANDS_ON_RE.test(hay)) return "希望动手出原型的开发者与年轻 AI 实践者";
  if (primaryIntent === "collab") return "寻求商务拓圈与项目合作的35岁内从业者与创业者";
  if (primaryIntent === "knowledge") return "关注 AI 前沿与一线实战的年轻开发者与从业者";
  return "兼顾前沿视野与年轻商务拓圈的杭州从业者";
}

function buildRecommendReason(ev, kTags, cTags, primaryIntent, hubZone) {
  // 1. Prefer a clean, specific highlight extracted directly from the event's own summary
  const summaryHighlight = extractCleanSummaryHighlight(ev.summary, ev.title);
  if (summaryHighlight) {
    return summaryHighlight;
  }

  // 2. Otherwise synthesize a concrete, event-specific sentence from actual organizer, venue, fee, tags & title
  const parts = [];
  const org = cleanOrganizerDisplay(ev.organizer || "");
  const venue = cleanVenueDisplay(ev.venue || "");
  const fee = decodeHtml(ev.feeText || "");
  const hasRealOrg = !isGenericOrganizer(org);
  const hasRealVenue = !isGenericVenue(venue);
  const shortVenue = hasRealVenue ? venue.slice(0, 22) : "";
  const zoneLabel = hubZone && hubZone !== "其他片区" ? hubZone : ev.district && ev.district !== "杭州市区" ? ev.district : "杭州本地";

  if (hasRealOrg && hasRealVenue) {
    parts.push(`由${org}在${shortVenue}举办`);
  } else if (hasRealOrg) {
    parts.push(org.includes("杭州") || zoneLabel === "杭州本地" ? `由${org}发起` : `由${org}发起（${zoneLabel}）`);
  } else if (hasRealVenue) {
    parts.push(`落地${shortVenue}`);
  } else {
    parts.push(`${zoneLabel}线下${ev.category || "科技活动"}`);
  }

  if (fee && fee !== "待确认") {
    if (/免费/.test(fee)) parts.push("免费开放报名");
    else if (/AA|饮品/i.test(fee)) parts.push("AA 轻社交形式");
    else if (/\d/.test(fee)) parts.push(`票价 ${fee}`);
  }

  const allTags = [...new Set([...kTags, ...cTags])].slice(0, 2);
  const cleanedTitle = decodeHtml(ev.title || "")
    .replace(/^202\d年?\s*/, "")
    .replace(/[【\[（(].*?[】\]）)]/g, "")
    .trim();
  const firstSegment = cleanedTitle.split(/[｜|·•：—]|\s+-\s+/)[0].trim();
  const titleCue = (firstSegment.length >= 4 ? firstSegment : cleanedTitle).slice(0, 20);

  const isLowTrustOrSocial =
    ev.trustLevel === "lead" ||
    ev.tier === "D" ||
    /^(?:x|xiaohongshu|wechat)$/i.test(String(ev.sourceId || ""));

  if (isLowTrustOrSocial) {
    parts.push(`围绕「${titleCue || ev.category}」展开交流，时间与报名详情请以原文为准`);
  } else if (primaryIntent === "collab" && allTags.length > 0) {
    parts.push(`围绕「${titleCue || ev.category}」切入${allTags.join("与")}，适合35岁内创业者与年轻商务现场链接同路人`);
  } else if (primaryIntent === "knowledge" && allTags.length > 0) {
    parts.push(`聚焦「${titleCue || ev.category}」的${allTags.join("与")}，内容贴近一线实战与前沿探索`);
  } else if (allTags.length > 0) {
    parts.push(`兼顾${allTags.join("与")}，围绕「${titleCue || ev.category}」为年轻从业者提供高浓度交流`);
  } else {
    parts.push(`聚焦「${titleCue || ev.category}」，适合年轻从业者提前查看议程并核对报名席位`);
  }

  return `${parts.join("，")}。`;
}

export function calibrateEventScores(ev = {}) {
  const hay = `${ev.title || ""} ${ev.summary || ""} ${(ev.tags || []).join(" ")} ${ev.organizer || ""} ${ev.venue || ""}`;
  const hasDate = Boolean(ev.date);
  const hasSpecificVenue = Boolean(ev.venue && !/详见|见报名页|见原文|待定|未知|^杭州市?区?$|^杭州$/.test(String(ev.venue).trim()));

  const directSourceSig = `${ev.sourceId || ""} ${ev.sourceName || ""} ${ev.url || ""}`;
  const isDirectOfficialSource =
    /^(?:lianpu|luma|huodongxing|manual|official)$/i.test(String(ev.sourceId || "")) ||
    /lianpu|lu\.ma|luma\.com|bonjour|modelscope|魔搭|gdg|tencent|腾讯云|huodongxing|活动行|agicamp|bagevent|百格/i.test(
      directSourceSig
    );
  const isGenericNewsOrUnverified =
    ev.channel === "news" || ev.sourceId === "news" || ev.trustLevel === "lead";
  const isTraditionalCommercialForum = TRADITIONAL_OLD_GUARD_RE.test(hay);

  let knowledgeScore = Math.max(0, Math.min(100, Math.round(ev.knowledgeScore ?? 55)));
  let collabScore = Math.max(0, Math.min(100, Math.round(ev.collabScore ?? 50)));
  const hi = Math.max(knowledgeScore, collabScore);
  const lo = Math.min(knowledgeScore, collabScore);
  let overallScore = Math.max(0, Math.min(100, Math.round(ev.overallScore ?? (hi * 0.65 + lo * 0.35))));

  if (isDirectOfficialSource && hasDate && hasSpecificVenue && !ev._scoreCalibrated) {
    overallScore = Math.min(96, overallScore + 6);
  } else {
    overallScore = Math.min(96, overallScore);
  }

  let cap = 96;
  if (!hasSpecificVenue || isGenericNewsOrUnverified) {
    cap = Math.min(cap, 78);
  }
  if (isTraditionalCommercialForum) {
    cap = Math.min(cap, 66);
  }

  if (overallScore > cap) {
    overallScore = cap;
  }
  if (knowledgeScore > cap) knowledgeScore = cap;
  if (collabScore > cap) collabScore = cap;

  const primaryIntent =
    knowledgeScore - collabScore >= 10
      ? "knowledge"
      : collabScore - knowledgeScore >= 10
      ? "collab"
      : "both";
  const qualityTier = overallScore >= 76 ? "精选" : overallScore >= 60 ? "优质" : "常规";

  return {
    knowledgeScore,
    collabScore,
    overallScore,
    qualityScore: overallScore,
    primaryIntent,
    qualityTier
  };
}

export function computeDualScore(ev = {}) {
  const hay = `${ev.title || ""} ${ev.summary || ""} ${(ev.tags || []).join(" ")} ${ev.organizer || ""} ${ev.venue || ""}`;
  const category = ev.category || detectCategory(ev.title, ev.summary, ev.tags);
  const hubZone = ev.hubZone || detectHubZone(ev.district, hay);

  let knowledgeScore = 44;
  let collabScore = 42;
  const knowledgeTags = [];
  const collabTags = [];

  // Knowledge dimension
  if (KNOW_HANDS_ON_RE.test(hay) || category === "实操工作坊") {
    knowledgeScore += 22;
    knowledgeTags.push("实操工作坊");
  }
  if (KNOW_TECH_DEPTH_RE.test(hay)) {
    knowledgeScore += 15;
    knowledgeTags.push("技术深度");
  }
  if (KNOW_HARDWARE_RE.test(hay)) {
    knowledgeScore += 14;
    knowledgeTags.push("硬件/具身");
  }
  if (KNOW_ACADEMIC_RE.test(hay)) {
    knowledgeScore += 15;
    knowledgeTags.push("学术前沿");
  }
  if (KNOW_INSIGHT_RE.test(hay) || category === "产业与商业峰会") {
    knowledgeScore += 11;
    knowledgeTags.push("行业洞察");
  }
  if (/开源|共学|datawhale|waytoagi|魔搭/i.test(hay)) {
    knowledgeScore += 6;
    knowledgeTags.push("开源共学");
  }

  // Collab dimension
  if (COLLAB_FOUNDER_RE.test(hay)) {
    collabScore += 22;
    collabTags.push("创始人/决策者");
  }
  if (COLLAB_PITCH_VC_RE.test(hay) || category === "黑客松·Demo") {
    collabScore += 20;
    collabTags.push("路演/投融资");
  }
  if (COLLAB_INDUSTRY_RE.test(hay) || category === "产业与商业峰会") {
    collabScore += 18;
    collabTags.push("产业对接");
  }
  if (COLLAB_CURATED_RE.test(hay) || category === "创始人·主理人局") {
    collabScore += 17;
    collabTags.push("主理人闭门");
  }
  if (COLLAB_COMMUNITY_RE.test(hay)) {
    collabScore += 12;
    collabTags.push("生态合作");
  }

  // Young business / cross-border growth / fun salon boosts
  if (YOUNG_BUSINESS_RE.test(hay)) {
    collabScore += 10;
    knowledgeScore += 6;
    if (!collabTags.includes("青年商务")) collabTags.push("青年商务");
  }
  if (YOUNG_GROWTH_RE.test(hay)) {
    knowledgeScore += 8;
    collabScore += 8;
    if (!knowledgeTags.includes("出海增长")) knowledgeTags.push("出海增长");
  }
  if (FUN_SALON_RE.test(hay)) {
    collabScore += 9;
    knowledgeScore += 5;
    if (!collabTags.includes("有趣小局")) collabTags.push("有趣小局");
  }

  // Traditional old-guard / scripted government / awards event downrank
  if (TRADITIONAL_OLD_GUARD_RE.test(hay)) {
    knowledgeScore -= 18;
    collabScore -= 18;
  }

  // Pure literary / book clubs stay in "all" rather than crowding "featured"
  if (isPureLiteraryClub(ev.title, ev.summary)) {
    knowledgeScore = Math.min(knowledgeScore, 66);
    collabScore = Math.min(collabScore, 66);
  }

  // Information completeness & credibility bonus
  const hasDate = Boolean(ev.date);
  const hasTime = Boolean(ev.timeText && /\d{1,2}:\d{2}/.test(ev.timeText));
  const hasSpecificVenue = Boolean(ev.venue && !/详见|见报名页|见原文|待定/.test(ev.venue));
  const hasRichSummary = Boolean(ev.summary && ev.summary.length >= 30);
  const hasKnownHub = hubZone !== "其他片区";

  const infoBonus =
    (hasDate ? 5 : 0) +
    (hasTime ? 3 : 0) +
    (hasSpecificVenue ? 4 : 0) +
    (hasRichSummary ? 4 : 0) +
    (hasKnownHub ? 3 : 0);

  knowledgeScore += Math.round(infoBonus * 0.7);
  collabScore += Math.round(infoBonus * 0.7);

  // Penalize generic filler only if lacking real depth or real collab signals
  if (
    GENERIC_FILLER_RE.test(hay) &&
    !KNOW_HANDS_ON_RE.test(hay) &&
    !COLLAB_PITCH_VC_RE.test(hay) &&
    !COLLAB_FOUNDER_RE.test(hay)
  ) {
    knowledgeScore -= 14;
    collabScore -= 12;
  }

  knowledgeScore = Math.max(0, Math.min(100, Math.round(knowledgeScore)));
  collabScore = Math.max(0, Math.min(100, Math.round(collabScore)));

  const hi = Math.max(knowledgeScore, collabScore);
  const lo = Math.min(knowledgeScore, collabScore);
  const calibrated = calibrateEventScores({
    ...ev,
    knowledgeScore,
    collabScore,
    overallScore: Math.max(0, Math.min(100, Math.round(hi * 0.65 + lo * 0.35)))
  });
  knowledgeScore = calibrated.knowledgeScore;
  collabScore = calibrated.collabScore;
  const overallScore = calibrated.overallScore;
  const primaryIntent = calibrated.primaryIntent;
  const qualityTier = calibrated.qualityTier;
  const uniqKTags = [...new Set(knowledgeTags)].slice(0, 3);
  const uniqCTags = [...new Set(collabTags)].slice(0, 3);
  const audienceHint = buildAudienceHint(ev, uniqKTags, uniqCTags, primaryIntent);
  const recommendReason = buildRecommendReason({ ...ev, category }, uniqKTags, uniqCTags, primaryIntent, hubZone);

  return {
    knowledgeScore,
    knowledgeTags: uniqKTags,
    collabScore,
    collabTags: uniqCTags,
    overallScore,
    primaryIntent,
    qualityTier,
    audienceHint,
    recommendReason,
    // Legacy aliases for backward compatibility
    qualityScore: overallScore,
    qualityHighlights: [...new Set([...uniqKTags, ...uniqCTags])].slice(0, 3)
  };
}

// Legacy wrapper preserved for compatibility
export function computeQualityScore(ev = {}) {
  return computeDualScore(ev);
}

function formatShanghaiIsoDate(d) {
  if (!d || Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(d);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    // Fallback to UTC+8 arithmetic
  }
  const bj = new Date(d.getTime() + 8 * 3600 * 1000);
  return Number.isNaN(bj.getTime()) ? null : bj.toISOString().slice(0, 10);
}

function isValidCalendarDate(y, mo, da) {
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, da));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === da;
}

const HAS_TIME_AND_TZ_RE =
  /(?:T|\s)\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)\b/i;
const RFC2822_DATE_RE =
  /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\b/i;

export function toIsoDate(input, refDateStr = null) {
  if (input === null || input === undefined) return null;
  if (input instanceof Date) {
    return formatShanghaiIsoDate(input);
  }
  const s = String(input).trim();
  if (!s) return null;

  // 1. Timestamps carrying time + timezone (Z, +08:00, GMT/UTC, RFC2822): convert to Asia/Shanghai first
  if (HAS_TIME_AND_TZ_RE.test(s) || RFC2822_DATE_RE.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : formatShanghaiIsoDate(d);
  }

  // 2. Pure YYYY-MM-DD
  const pureIso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (pureIso) {
    const y = Number(pureIso[1]);
    const mo = Number(pureIso[2]);
    const da = Number(pureIso[3]);
    return isValidCalendarDate(y, mo, da) ? s : null;
  }

  // 3. Explicit year-month-day (Chinese or slash/dot/dash, with optional local time without tz)
  const full = s.match(/(202\d)[年\-/.](\d{1,2})[月\-/.](\d{1,2})(?:日|号)?/);
  if (full) {
    const y = Number(full[1]);
    const mo = Number(full[2]);
    const da = Number(full[3]);
    if (!isValidCalendarDate(y, mo, da)) return null;
    return `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
  }

  // 4. Chinese month-day without year (e.g. "12月27日")
  const mdCn = s.match(/(?:^|[^\d])(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (mdCn) {
    const mo = Number(mdCn[1]);
    const da = Number(mdCn[2]);
    const nowBj = refDateStr && /^\d{4}-\d{2}-\d{2}$/.test(refDateStr)
      ? new Date(`${refDateStr}T00:00:00+08:00`)
      : new Date(Date.now() + 8 * 3600 * 1000);
    const refYear = nowBj.getUTCFullYear();
    const refMonth = nowBj.getUTCMonth() + 1;
    let yr = refYear;
    if (refMonth >= 11 && mo <= 2) yr = refYear + 1;
    else if (refMonth <= 2 && mo >= 11) yr = refYear - 1;
    if (!isValidCalendarDate(yr, mo, da)) return null;
    return `${yr}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
  }

  // 5. English month name fallback (e.g. "Dec 27, 2026")
  if (/[A-Za-z]{3}/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return formatShanghaiIsoDate(d);
    }
  }

  return null;
}

/**
 * Parse start/end ISO dates from human-readable time range text such as:
 * - "12月22日 18:00 - 21:30" -> { date: "2026-12-22", endDate: "2026-12-22" }
 * - "1月8日 00:00 - 1月10日 23:59" -> { date: "2027-01-08", endDate: "2027-01-10" }
 * - "2026年12月26日 09:00 - 12月27日 18:00" -> { date: "2026-12-26", endDate: "2026-12-27" }
 */
export function parseDateRangeFromTimeText(timeText = "", refDateStr = null) {
  const s = String(timeText || "").trim();
  if (!s) return { date: null, endDate: null };

  const nowBj = refDateStr && /^\d{4}-\d{2}-\d{2}$/.test(refDateStr)
    ? new Date(`${refDateStr}T00:00:00+08:00`)
    : new Date(Date.now() + 8 * 3600 * 1000);
  const refYear = nowBj.getUTCFullYear();
  const refMonth = nowBj.getUTCMonth() + 1;

  const tokenRe = /(?:(202\d)[年\-/.])?(\d{1,2})(?:\s*月\s*|[./-])(\d{1,2})\s*[日号]?/g;
  const dates = [];
  for (const m of s.matchAll(tokenRe)) {
    // Skip HH:MM falsely matched (none here since separator is 月/./-)
    const explicitYear = m[1] ? Number(m[1]) : null;
    const mo = Number(m[2]);
    const da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) continue;
    // Avoid matching bare "12.5" version numbers unless followed by 日/号 or preceded by year or paired with time
    if (!explicitYear && !m[0].includes("月") && !/\d{1,2}:\d{2}|周[一二三四五六日天]|[-–~至]/.test(s)) continue;
    let yr = explicitYear || refYear;
    if (!explicitYear) {
      if (refMonth >= 11 && mo <= 2) yr = refYear + 1;
      else if (refMonth <= 2 && mo >= 11) yr = refYear - 1;
    }
    if (!isValidCalendarDate(yr, mo, da)) continue;
    dates.push(`${yr}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`);
  }

  if (dates.length === 0) return { date: null, endDate: null };
  const startDate = dates[0];
  let endDate = dates.length >= 2 ? dates[dates.length - 1] : startDate;
  if (endDate < startDate) {
    // Handle Dec -> Jan wrap when end date had no explicit year
    const bumped = `${Number(endDate.slice(0, 4)) + 1}${endDate.slice(4)}`;
    if (bumped >= startDate) endDate = bumped;
  }
  return { date: startDate, endDate };
}

/**
 * 从活动标题或正文中智能提取真实的活动举办日期（区别于文章/推文发布日期）
 * 支持: 2026年12月19日 / 2026-12-19 / 12月19日 / 12.19 / 12/19
 */
export function extractEventDate(text = "", refDateStr = null) {
  const s = String(text || "").replace(/[（(]发布于[^）)]*[）)]/g, " ");
  if (!s.trim()) return null;
  const full = s.match(/(202\d)[年\-/.](\d{1,2})[月\-/.](\d{1,2})/);
  if (full) {
    const mo = Number(full[2]);
    const da = Number(full[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${full[1]}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
  }
  const nowBj = refDateStr ? new Date(`${refDateStr}T00:00:00+08:00`) : new Date(Date.now() + 8 * 3600 * 1000);
  const refYear = nowBj.getUTCFullYear();
  const refMonth = nowBj.getUTCMonth() + 1;

  const mdCn = s.match(/(?:^|[^\d])(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (mdCn) {
    const mo = Number(mdCn[1]);
    const da = Number(mdCn[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const yr = refMonth >= 11 && mo <= 2 ? refYear + 1 : refYear;
      return `${yr}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
  }

  const mdDot = s.match(/(?:^|[^\d.])(\d{1,2})[./](\d{1,2})(?:\s*[（(]?周[一二三四五六日天]|[^\d.]|$)/);
  if (mdDot) {
    const mo = Number(mdDot[1]);
    const da = Number(mdDot[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      const yr = refMonth >= 11 && mo <= 2 ? refYear + 1 : refYear;
      return `${yr}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
  }

  return resolveRelativeEventDate(s, refDateStr);
}

const CN_DOW_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };

function addDaysIso(isoDate, deltaDays) {
  const base = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return null;
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

export function resolveRelativeEventDate(text = "", refDateStr = null) {
  const s = String(text || "");
  if (!s || !refDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(refDateStr)) return null;

  const refDate = new Date(`${refDateStr}T00:00:00Z`);
  if (Number.isNaN(refDate.getTime())) return null;
  const isoDow = refDate.getUTCDay() === 0 ? 7 : refDate.getUTCDay(); // Mon=1 .. Sun=7

  if (/大后天/.test(s)) return addDaysIso(refDateStr, 3);
  if (/后天/.test(s)) return addDaysIso(refDateStr, 2);
  if (/明天/.test(s)) return addDaysIso(refDateStr, 1);

  const nextWeekDay = s.match(/下周([一二三四五六日天])/);
  if (nextWeekDay) {
    const targetDow = CN_DOW_MAP[nextWeekDay[1]];
    if (targetDow) {
      const daysToNextMonday = 8 - isoDow;
      return addDaysIso(refDateStr, daysToNextMonday + (targetDow - 1));
    }
  }

  if (/下周末/.test(s)) {
    const daysToNextMonday = 8 - isoDow;
    return addDaysIso(refDateStr, daysToNextMonday + 5); // Next Saturday
  }

  const thisWeekDay = s.match(/(?:本周|这周)([一二三四五六日天])/);
  if (thisWeekDay) {
    const targetDow = CN_DOW_MAP[thisWeekDay[1]];
    if (targetDow) {
      return addDaysIso(refDateStr, targetDow - isoDow);
    }
  }

  if (/本周末|这周末/.test(s)) {
    const delta = isoDow <= 6 ? 6 - isoDow : 0; // Saturday (or Sunday if already Sunday)
    return addDaysIso(refDateStr, delta);
  }

  return null;
}

export function detectChannel(sourceId = "", url = "") {
  const sid = String(sourceId || "").toLowerCase();
  const u = String(url || "").toLowerCase();
  if (sid === "x" || /x\.com|twitter\.com/.test(u)) return "x";
  if (sid === "xiaohongshu" || /xiaohongshu\.com|xhslink\.com/.test(u)) return "xiaohongshu";
  if (sid === "wechat" || /mp\.weixin\.qq\.com/.test(u)) return "wechat";
  if (sid === "news") return "news";
  if (sid === "hangzhou-hubs") return "hubs";
  return "official";
}

export function makeStableId(prefix, key) {
  const hash = crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 10);
  return `${prefix}-${hash}`;
}

export const CIRCLE_SCENE_LABELS = {
  founder: "创始人与小局",
  growth: "跨境与品牌增长",
  industry: "产业与大展",
  "co-build": "组队共创"
};

const CIRCLE_EXCLUDE_RE =
  /板块波动|机会在哪|量化交易|智能体获客|AI获客|获客实战|自动剪辑|体验课|短片制作|FDE落地研讨会|技术实践巡展|野生发布会|金融论坛/i;
const CIRCLE_OVERRIDE_KEEP_RE = /创始人|私董|跨境|黑客松|hackathon/i;
const CIRCLE_GROWTH_RE = /跨境|出海|独立站|DTC|亚马逊|TikTok|品牌增长|选品|新消费|消费品牌|电商增长/i;
const CIRCLE_FOUNDER_RE =
  /创始人|私董|饭局|跨行业社交|创业社交|创业者聚会|创业团队招募|企业\s*AI\s*落地|主理人|OPC|超级个体|闭门|破冰|Coffee\s*Chat/i;
const CIRCLE_INDUSTRY_RE =
  /博览会|产业对接|产业发展大会|创业营|全球人工智能大会|GAIC|峰会|供应链对接|生态大会/i;
const CIRCLE_COBUILD_RE =
  /黑客松|hackathon|Demo\s*Day|手搓|工作坊|Workshop|先锋\s*Party|共创|Build\s*Night/i;

/**
 * Classify whether an event fits 「圈子构建」(under-35 networking & BD) and assign its scene & hint.
 */
export function classifyCircleBuilding(ev = {}) {
  const title = String(ev.title || "");
  const summary = String(ev.summary || "");
  const organizer = String(ev.organizer || "");
  const category = String(ev.category || "");
  const hay = `${title} ${summary} ${organizer}`;

  if (
    isPureLiteraryClub(title, summary) ||
    TRADITIONAL_OLD_GUARD_RE.test(hay) ||
    String(ev.registrationStatus || "").trim() === "报名已满"
  ) {
    return { circleFit: false, circleScene: null, circleHint: "" };
  }

  if (CIRCLE_EXCLUDE_RE.test(hay) && !CIRCLE_OVERRIDE_KEEP_RE.test(title)) {
    return { circleFit: false, circleScene: null, circleHint: "" };
  }

  // 1. Cross-border & brand growth (exclude pure expo halls which go to industry)
  if (CIRCLE_GROWTH_RE.test(`${title} ${summary}`) && !/博览会/.test(title)) {
    return {
      circleFit: true,
      circleScene: "growth",
      circleHint: "适合认识：跨境卖家 / 品牌操盘手 · 增长对接"
    };
  }

  // 2. Founders, private dinners & curated small-group networking
  if (category === "创始人·主理人局" || CIRCLE_FOUNDER_RE.test(hay)) {
    return {
      circleFit: true,
      circleScene: "founder",
      circleHint: "适合认识：年轻创始人 / 业务负责人 · 易破冰"
    };
  }

  // 3. Industry summits, matching events & large expos
  if (category === "产业与商业峰会" || CIRCLE_INDUSTRY_RE.test(hay)) {
    return {
      circleFit: true,
      circleScene: "industry",
      circleHint: "适合认识：产业链上下游 / 展商与行业资源"
    };
  }

  // 4. High-interaction co-build / hackathons / hands-on labs
  if (category === "黑客松·Demo" || CIRCLE_COBUILD_RE.test(title)) {
    return {
      circleFit: true,
      circleScene: "co-build",
      circleHint: "适合认识：一线 AI 实战派 / 产品共创伙伴"
    };
  }

  return { circleFit: false, circleScene: null, circleHint: "" };
}

export function normalizeEvent(raw) {
  const title = decodeHtml(raw.title || "").slice(0, 120);
  const summary = decodeHtml(raw.summary || "").slice(0, 280);
  const rawVenue = decodeHtml(raw.venue || raw.location || "杭州（具体场地见报名页）");
  const venue = (cleanVenueDisplay(rawVenue) || rawVenue).slice(0, 100);
  const rawOrg = decodeHtml(raw.organizer || raw.sourceName || "主办方见原文");
  const organizer = (cleanOrganizerDisplay(rawOrg) || rawOrg).slice(0, 60);
  const publishedAt = toIsoDate(raw.publishedAt);
  const dateSearchText = `${title} ${summary} ${raw.timeText || ""}`.replace(/[（(]发布于[^）)]*[）)]/g, " ");
  const extractedDate = !raw.date && !raw.startAt ? extractEventDate(dateSearchText, publishedAt) : null;
  const date = toIsoDate(raw.date || raw.startAt) || extractedDate;
  const endDate = toIsoDate(raw.endDate || raw.endAt) || date;
  const tags = [...new Set((raw.tags || []).map((t) => decodeHtml(t)).filter(Boolean))].slice(0, 8);
  const locationContext = `${venue} ${title} ${summary} ${organizer} ${raw.sourceName || ""}`;
  const district =
    raw.district && raw.district !== "杭州市区"
      ? raw.district
      : detectDistrict(locationContext);
  const hubZone =
    raw.hubZone && HUB_ZONES.includes(raw.hubZone)
      ? raw.hubZone
      : detectHubZone(district, locationContext);
  const category =
    raw.category && CATEGORIES.includes(raw.category)
      ? raw.category
      : detectCategory(title, summary, tags);

  let feeText = decodeHtml(raw.feeText || "待确认").slice(0, 60);
  if (!feeText || feeText === "待确认") {
    const hay = `${title} ${summary}`;
    if (/免费|0元|公益开放|free\s*entry/i.test(hay)) feeText = "免费";
    else if (/AA制|茶水费|饮品自理|点单/i.test(hay)) feeText = "AA/饮品";
    else {
      const pm =
        hay.match(/(?:早鸟票|门票|报名费|票价|收费|费用[：:]?)\s*(?:¥|￥)?\s*(\d{1,4})\s*元(?![旦宵年])/) ||
        hay.match(/(?:¥|￥)\s*(\d{1,4})(?:\.\d+)?/);
      if (pm) feeText = `${pm[1]}元`;
    }
  }
  const feeType = raw.feeType && raw.feeType !== "待确认" ? raw.feeType : detectFeeType(feeText);
  const isOnline = isOnlineEvent(title, venue, summary) || district === "线上";
  const mode = raw.mode && raw.mode !== "线下" ? raw.mode : isOnline ? "线上" : "线下";
  const trustLevel = raw.trustLevel || (raw.isLead ? "lead" : "official");
  const sourceId = raw.sourceId || "unknown";
  const channel = raw.channel || raw.sourceChannel || detectChannel(sourceId, raw.url || "");
  const finalPublishedAt = publishedAt || (trustLevel === "lead" ? date : null);

  // Clear separation: confirmed dated offline event -> "event", undated social/community lead -> "lead"
  const recordType =
    raw.recordType === "event" || raw.recordType === "lead"
      ? raw.recordType
      : date && !(raw.isLead && !extractedDate && !raw.date)
      ? "event"
      : "lead";
  const contentType = recordType;

  const isCoffeeChat =
    typeof raw.isCoffeeChat === "boolean"
      ? raw.isCoffeeChat
      : detectCoffeeChat(title, summary, tags, category);

  const circleInfo = classifyCircleBuilding({
    title,
    summary,
    organizer,
    category,
    registrationStatus: raw.registrationStatus || (recordType === "lead" ? "社媒线索" : "报名开放")
  });

  const dual = computeDualScore({
    title,
    summary,
    date,
    timeText: decodeHtml(raw.timeText || ""),
    venue,
    district,
    hubZone,
    category,
    organizer,
    tags
  });

  const timeText = decodeHtml(raw.timeText || "");
  const timeMatch = timeText.match(/(\d{1,2}):(\d{2})/);
  const rawStartAtStr = typeof raw.startAt === "string" ? raw.startAt.trim() : "";
  const rawHasClock = /T\d{2}:\d{2}/.test(rawStartAtStr);
  const rawLooksFabricated09 = /T09:00:00\+08:00$/.test(rawStartAtStr) && !timeMatch && raw.timeKnown !== true;

  let startAt = null;
  let timeKnown = false;
  if (raw.timeKnown === false) {
    startAt = null;
    timeKnown = false;
  } else if (rawHasClock && !rawLooksFabricated09) {
    startAt = rawStartAtStr;
    timeKnown = true;
  } else if (date && timeMatch) {
    const hh = timeMatch[1].padStart(2, "0");
    const mm = timeMatch[2];
    startAt = `${date}T${hh}:${mm}:00+08:00`;
    timeKnown = true;
  }

  return {
    id: raw.id || makeStableId(sourceId || "evt", raw.url || `${date || publishedAt || "na"}-${title}`),
    title,
    summary,
    date,
    endDate,
    publishedAt: finalPublishedAt,
    timeText,
    timeKnown,
    startAt,
    city: raw.city || "杭州",
    district,
    hubZone,
    venue,
    mode,
    category,
    feeText,
    feeType,
    registrationStatus: raw.registrationStatus || (recordType === "lead" ? "社媒线索" : "报名开放"),
    organizer,
    coverUrl: raw.coverUrl || "",
    url: raw.url || "",
    sourceId,
    sourceName: raw.sourceName || "未知来源",
    channel,
    recordType,
    contentType,
    isCoffeeChat,
    circleFit: circleInfo.circleFit,
    circleScene: circleInfo.circleScene,
    circleHint: circleInfo.circleHint,
    trustLevel,
    tags,
    knowledgeScore: raw.knowledgeScore ?? dual.knowledgeScore,
    knowledgeTags: raw.knowledgeTags ?? dual.knowledgeTags,
    collabScore: raw.collabScore ?? dual.collabScore,
    collabTags: raw.collabTags ?? dual.collabTags,
    overallScore: raw.overallScore ?? dual.overallScore,
    primaryIntent: raw.primaryIntent ?? dual.primaryIntent,
    qualityScore: raw.qualityScore ?? dual.overallScore,
    qualityTier: raw.qualityTier ?? dual.qualityTier,
    qualityHighlights: raw.qualityHighlights ?? dual.qualityHighlights,
    audienceHint: raw.audienceHint ?? dual.audienceHint,
    recommendReason: raw.recommendReason ?? dual.recommendReason,
    enrichedBy: raw.enrichedBy || "rules",
    crawledAt: new Date().toISOString()
  };
}

function titleFingerprint(title = "") {
  return title
    .toLowerCase()
    .replace(/[\s\-—_|｜·•:：,，.。!！?？()（）【】[\]「」『』《》""''/\\]+/g, "")
    .replace(/202\d|杭州站|杭州场|杭州路演|杭州|hangzhou/g, "");
}

function coreTitleFingerprint(title = "") {
  return decodeHtml(title)
    .toLowerCase()
    .replace(/workbuddy\s*开发者沙龙[·•\-—\s]*杭州?/gi, "")
    .replace(/(?:开发者)?沙龙[·•\-—\s]*杭州?/g, "")
    .replace(/首届|第[一二三四五六七八九十\d]+届/g, "")
    .replace(/[（(][^）)]{1,12}[）)]/g, "")
    .replace(/[\s\-—_|｜·•:：,，.。!！?？()（）【】[\]「」『』《》""''/\\]+/g, "")
    .replace(/202\d|杭州站|杭州场|杭州路演|杭州|hangzhou/g, "");
}

function bigramJaccard(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Set();
  for (let i = 0; i < a.length - 1; i++) setA.add(a.slice(i, i + 2));
  const setB = new Set();
  for (let i = 0; i < b.length - 1; i++) setB.add(b.slice(i, i + 2));
  let inter = 0;
  for (const bg of setA) {
    if (setB.has(bg)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function dateDiffDays(d1, d2) {
  if (!d1 || !d2) return null;
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null;
  return Math.abs(t1 - t2) / 86400000;
}

const OFFICIAL_HOST_NAME_RE = /腾讯云|阿里云|魔搭|CCF|TRAE|Luma|Eventbrite|掘金/i;

export const SOURCE_PRIORITY = {
  official: 100,
  luma: 100,
  manual: 100,
  waytoagi: 80,
  extraPlatforms: 80,
  "extra-platforms": 80,
  lianpu: 60,
  huodongxing: 60,
  news: 45,
  "hangzhou-hubs": 45,
  x: 25,
  xiaohongshu: 25,
  wechat: 25
};

export function getSourcePriority(ev = {}) {
  const sid = String(ev.sourceId || "");
  const sname = String(ev.sourceName || "");
  if (sid === "official" || sid === "luma" || sid === "manual" || OFFICIAL_HOST_NAME_RE.test(sname)) {
    return 100;
  }
  return SOURCE_PRIORITY[sid] ?? 50;
}

function isBoilerplateSummary(summary = "") {
  const s = decodeHtml(summary || "");
  return !s || s.length < 15 || /来自「.*」的.*(?:活动情报|活动资讯)|点击原文核对|点击直达.*官方页面报名/.test(s);
}

function extractEntityTokens(title = "") {
  const s = decodeHtml(title || "").toLowerCase();
  const tokens = new Set();
  for (const m of s.matchAll(/[a-z][a-z0-9]{4,}/g)) {
    const w = m[0];
    if (!/^(?:hangzhou|china|event|events|online|offline|meeting|community|hello|about|share|today|tomorrow)$/.test(w)) {
      tokens.add(w);
    }
  }
  const cnEntities = [
    "开发者大会",
    "圣诞峰会",
    "黑客松",
    "嘉年华",
    "创造者大会",
    "路演大会",
    "源点嘉年华",
    "启师傅",
    "魔搭",
    "云谷",
    "良渚",
    "反重力",
    "轻创业",
    "硬件"
  ];
  for (const kw of cnEntities) {
    if (s.includes(kw)) tokens.add(kw);
  }
  return tokens;
}

function hasCrossFormEntityOverlap(titleA = "", titleB = "") {
  const tokA = extractEntityTokens(titleA);
  const tokB = extractEntityTokens(titleB);
  if (tokA.size === 0 || tokB.size === 0) return false;
  let shared = 0;
  let hasDistinctBrand = false;
  for (const t of tokA) {
    if (tokB.has(t)) {
      shared++;
      if (/^[a-z][a-z0-9]{5,}$/.test(t) || /启师傅|魔搭|源点嘉年华|反重力/.test(t)) {
        hasDistinctBrand = true;
      }
    }
  }
  return shared >= 2 && hasDistinctBrand;
}

export function deduplicateEvents(events) {
  const sorted = [...events].sort((a, b) => {
    const pa = getSourcePriority(a);
    const pb = getSourcePriority(b);
    if (pb !== pa) return pb - pa;
    if ((b.date ? 1 : 0) !== (a.date ? 1 : 0)) return (b.date ? 1 : 0) - (a.date ? 1 : 0);
    if ((b.overallScore || 0) !== (a.overallScore || 0)) return (b.overallScore || 0) - (a.overallScore || 0);
    return (b.coverUrl ? 1 : 0) - (a.coverUrl ? 1 : 0);
  });

  const kept = [];
  for (const ev of sorted) {
    if (!ev.title || ev.title.length < 4) continue;
    const fp = titleFingerprint(ev.title);
    const core = coreTitleFingerprint(ev.title);

    const dup = kept.find((k) => {
      if (k.url && ev.url && k.url.split("?")[0] === ev.url.split("?")[0]) return true;
      const diff = dateDiffDays(k.date, ev.date);
      if (diff !== null && diff > 2) return false;

      const kfp = titleFingerprint(k.title);
      const kcore = coreTitleFingerprint(k.title);

      if (fp === kfp && fp.length >= 4) return true;
      if (core === kcore && core.length >= 4) return true;

      const sameSource = Boolean(k.sourceId && ev.sourceId && k.sourceId === ev.sourceId);
      const minCoreLen = Math.min(core.length, kcore.length);
      if (minCoreLen >= 8 && (core.includes(kcore) || kcore.includes(core))) {
        if (!sameSource || bigramJaccard(core, kcore) >= 0.78) return true;
      }
      if (minCoreLen >= 6) {
        const jac = bigramJaccard(core, kcore);
        if (sameSource ? jac >= 0.78 : jac >= 0.68 && (diff === 0 || diff === null)) {
          return true;
        }
      }

      // Cross-form same-event dedupe (e.g. dated official event + undated social preview sharing brand + event type)
      if (!sameSource && diff === null && hasCrossFormEntityOverlap(k.title, ev.title)) return true;

      if (diff === 0) {
        const enA = (ev.title.match(/[a-z]{5,}/gi) || []).map((s) => s.toLowerCase());
        const enB = new Set((k.title.match(/[a-z]{5,}/gi) || []).map((s) => s.toLowerCase()));
        if (enA.length >= 2 && enA.filter((w) => enB.has(w)).length >= 2) return true;
        if (
          /云谷/.test(`${k.venue} ${k.title}`) &&
          /云谷/.test(`${ev.venue} ${ev.title}`) &&
          /硬件/.test(k.title) &&
          /硬件/.test(ev.title)
        ) {
          return true;
        }
      }
      return false;
    });

    if (!dup) {
      kept.push({ ...ev, altSources: ev.altSources ? [...ev.altSources] : [] });
    } else {
      // Higher-priority `dup` keeps canonical date, timeText, url, sourceId, sourceName
      if (!dup.date && ev.date) {
        dup.date = ev.date;
        dup.endDate = ev.endDate || ev.date;
        dup.startAt = ev.startAt || `${ev.date}T09:00:00+08:00`;
        dup.recordType = "event";
        dup.contentType = "event";
      }
      if (!dup.timeText && ev.timeText) {
        dup.timeText = ev.timeText;
      }
      if (!dup.coverUrl && ev.coverUrl) {
        dup.coverUrl = ev.coverUrl;
      }
      if (isBoilerplateSummary(dup.summary) && !isBoilerplateSummary(ev.summary)) {
        dup.summary = ev.summary;
        if (ev.recommendReason) dup.recommendReason = ev.recommendReason;
        if (ev.audienceHint) dup.audienceHint = ev.audienceHint;
      } else if ((!dup.summary || dup.summary.length < 20) && ev.summary && ev.summary.length > (dup.summary || "").length) {
        dup.summary = ev.summary;
      }
      if ((dup.feeType === "待确认" || !dup.feeText) && ev.feeType && ev.feeType !== "待确认") {
        dup.feeText = ev.feeText;
        dup.feeType = ev.feeType;
      }
      if (isGenericVenue(dup.venue) && !isGenericVenue(ev.venue)) {
        dup.venue = ev.venue;
        if (ev.district && ev.district !== "杭州市区") dup.district = ev.district;
        if (ev.hubZone && ev.hubZone !== "其他片区") dup.hubZone = ev.hubZone;
      } else if (dup.hubZone === "其他片区" && ev.hubZone && ev.hubZone !== "其他片区") {
        dup.hubZone = ev.hubZone;
        if (dup.district === "杭州市区" && ev.district && ev.district !== "杭州市区") {
          dup.district = ev.district;
        }
      }
      if (isGenericOrganizer(dup.organizer) && !isGenericOrganizer(ev.organizer)) {
        dup.organizer = ev.organizer;
      }

      // Union tags & take max dual scores
      dup.tags = [...new Set([...(dup.tags || []), ...(ev.tags || [])])].slice(0, 8);
      dup.knowledgeTags = [...new Set([...(dup.knowledgeTags || []), ...(ev.knowledgeTags || [])])].slice(0, 3);
      dup.collabTags = [...new Set([...(dup.collabTags || []), ...(ev.collabTags || [])])].slice(0, 3);
      dup.knowledgeScore = Math.max(dup.knowledgeScore ?? 0, ev.knowledgeScore ?? 0);
      dup.collabScore = Math.max(dup.collabScore ?? 0, ev.collabScore ?? 0);
      const hi = Math.max(dup.knowledgeScore, dup.collabScore);
      const lo = Math.min(dup.knowledgeScore, dup.collabScore);
      dup.overallScore = Math.max(
        dup.overallScore ?? 0,
        ev.overallScore ?? 0,
        Math.min(100, Math.round(hi * 0.65 + lo * 0.35))
      );
      dup.qualityScore = dup.overallScore;
      dup.primaryIntent =
        dup.knowledgeScore - dup.collabScore >= 10
          ? "knowledge"
          : dup.collabScore - dup.knowledgeScore >= 10
          ? "collab"
          : "both";
      dup.qualityTier = dup.overallScore >= 76 ? "精选" : dup.overallScore >= 60 ? "优质" : "常规";
      dup.qualityHighlights = [...new Set([...dup.knowledgeTags, ...dup.collabTags])].slice(0, 3);
      dup.isCoffeeChat = Boolean(dup.isCoffeeChat || ev.isCoffeeChat);

      if (ev.url && ev.url !== dup.url && !dup.altSources.some((a) => a.url === ev.url)) {
        dup.altSources.push({ sourceName: ev.sourceName, url: ev.url });
      }
    }
  }
  return kept;
}
