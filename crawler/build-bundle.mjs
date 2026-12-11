import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectCoffeeChat } from "./lib/normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const eventsPath = path.resolve(__dirname, "../data/events-live.json");
const live = JSON.parse(fs.readFileSync(eventsPath, "utf8"));

const circles = [
  // === 社区主理人 (host) ===
  {
    id: "circle-vibefriends",
    name: "VibeCafé / VibeFriends 杭州",
    roleType: "host",
    platform: "公众号 / 周四线下局",
    platformKey: "wechat",
    district: "西湖区 / 良渚",
    hubZone: "良渚",
    type: "Coffee Chat",
    crowd: "95/00后 Vibe Coder · 独立开发者 · AI 产品经理",
    vibe: "无 PPT、不端着，带着笔记本边喝咖啡边聊真产品",
    coffeeSpots: "天目里周边 · 良渚文化村咖啡馆（每周四晚）",
    collabAngle: "周四固定 Coffee Chat 联名 · 独立产品 Demo 互推",
    howToConnect: "通过官网报名周四小聚，或带着 Demo 直接空降线下咖啡桌",
    icebreaker: "哈喽！在 AIMEET 看到 VibeCafé 杭州周四局，最近在做 AI 工具/独立产品，想来蹭杯咖啡、顺便和大家聊聊产品和 Vibe Coding，这周四方便报名吗？",
    desc: "每周四杭州线下 Vibe Coding 与 AI 开发者轻松小聚，没有冗长宣讲，适合带原型来面对面切磋。",
    url: "https://vibecafe.ai/thursday",
    tags: ["VibeCoding", "周四小聚", "CoffeeChat"],
    keyword: "coffee"
  },
  {
    id: "circle-liangzhu",
    name: "自由良渚 · AI 创作者社区",
    roleType: "host",
    platform: "即刻 / 小红书",
    platformKey: "xiaohongshu",
    district: "良渚",
    hubZone: "良渚",
    type: "主理人小型局",
    crowd: "独立开发者 · 数字游民 · AI 创作者 · 一人公司",
    vibe: "松弛真诚、高浓度交流，聊出海产品、生活方式与副业跃迁",
    coffeeSpots: "良渚玉鸟集 · 大屋顶 · 大谷仓周边独立咖啡馆",
    collabAngle: "良渚片区联合夜话 · 独立创作者社群互推",
    howToConnect: "即刻关注主理人动态，或小红书搜索「自由良渚」私信约咖啡",
    icebreaker: "你好！在 AIMEET 刷到自由良渚社区，我也在杭州关注独立开发和 AI 创作，周末常去玉鸟集/大屋顶一带，方便约杯 Coffee Chat 认识一下吗？",
    desc: "良渚文化村与大谷仓周边的独立开发者、AI 创作者与数字游民聚集地，高频产生小型围炉夜话与共创局。",
    url: "https://m.okjike.com/users/BCF44823-B2AF-4216-BD56-4B881554266B",
    tags: ["独立开发", "数字游民", "良渚"],
    keyword: "主理人"
  },
  {
    id: "circle-qishifu",
    name: "启师傅 · AI Demo Day",
    roleType: "host",
    platform: "小红书 / 官网",
    platformKey: "xiaohongshu",
    district: "余杭区 · 未来科技城",
    hubZone: "未来科技城",
    type: "主理人路演局",
    crowd: "AI Builder · 早期创业者 · 独立产品人 · 天使投资人",
    vibe: "真刀真枪看 Demo，聊增长、留存与商业化闭环",
    coffeeSpots: "未来科技城 · 梦想小镇 / EFC 欧美金融城周边咖啡空间",
    collabAngle: "早期 Demo 路演项目互荐 · 联合专场共办",
    howToConnect: "在官网提交 5 分钟 Demo 报名，或小红书私信主理人预约旁听",
    icebreaker: "启师傅你好！在 AIMEET 看到你的杭州 AI Demo Day，我对近期独立产品和早期项目很感兴趣，想报名下一期现场交流（也可以带自己的小 Demo 来聊聊）！",
    desc: "杭州本地人气极高的 AI Builder 路演与产品交流主理人，高频组织小型 Demo Day 与实操复盘。",
    url: "https://qishifu.ai/demoday/",
    tags: ["Demo Day", "独立开发", "未来科技城"],
    keyword: "Demo"
  },
  {
    id: "circle-unihub",
    name: "UniHub 一人宇宙 · OPC 社区",
    roleType: "host",
    platform: "公众号 / 官网",
    platformKey: "wechat",
    district: "上城区 · 钱江新城",
    hubZone: "钱江新城",
    type: "OPC 闭门交流",
    crowd: "OPC 超级个体 · 轻创业创始人 · 出海与商业化主理人",
    vibe: "务实谈业务与合作，直接对接客户、资源与联创伙伴",
    coffeeSpots: "钱江新城 · 来福士 / 高德置地 / 未来数智港周边",
    collabAngle: "OPC 商业化闭门局共创 · 钱江新城资源对接",
    howToConnect: "通过官网申请加入杭州 OPC 圈子，或报名周末闭门下午茶",
    icebreaker: "哈喽！在 AIMEET 了解到 UniHub 杭州 OPC 社区，目前在探索 AI 轻创业/一人公司业务，想认识钱江新城附近同频的创始人朋友，请问近期有闭门交流可以参加吗？",
    desc: "杭州钱江新城 AI 超级个体与一人公司创业社区，定期举办 AI 商业化、出海与资源对接闭门局。",
    url: "https://unihubopc.com/",
    tags: ["OPC", "一人公司", "商业化"],
    keyword: "OPC"
  },
  {
    id: "circle-stack-anyway",
    name: "观点跃迁 · STACK ANYWAY",
    roleType: "host",
    platform: "小红书 / 线下工作坊",
    platformKey: "xiaohongshu",
    district: "西湖区 · 云谷",
    hubZone: "云谷·西湖",
    type: "AI 硬件与实操工作坊",
    crowd: "AI 硬件极客 · 具身智能玩家 · 全栈 Builder",
    vibe: "1小时干货拆解 + 2小时手把手实操，边调硬件边交朋友",
    coffeeSpots: "西湖区云谷小镇 · 西溪园区周边咖啡与创客空间",
    collabAngle: "硬核 AI 硬件工作坊联办 · 开发者原型共创",
    howToConnect: "小红书关注「观点跃迁 / Jiayi1AI」，留意每期小班工作坊报名",
    icebreaker: "你好！在 AIMEET 看到 STACK ANYWAY 的杭州 AI 硬件工作坊，我对端侧 AI 和硬件原型特别感兴趣，想约下期线下局顺便认识一起玩硬件的朋友！",
    desc: "一线 AI Builder 主理的硬核线下工作坊（如《一起玩硬件》），真动手出原型，极易结识硬核搭子。",
    url: "https://www.xiaohongshu.com/search_result?keyword=Jiayi1AI",
    tags: ["AI硬件", "Workshop", "硬核搭子"],
    keyword: "硬件"
  },

  // === 同频共创人 (peer) ===
  {
    id: "circle-lianpu-hz",
    name: "联谱 Lianpu · 杭州 AI 与 OPC 活动策展",
    roleType: "peer",
    platform: "官网 / 同城活动平台",
    platformKey: "official",
    district: "西湖区 / 良渚 / 未来科技城",
    hubZone: "云谷·西湖",
    type: "同频共创平台",
    crowd: "杭州 AI 活动发起人 · 超级个体 OPC · 独立开发者",
    vibe: "同城活动策展同行，开放务实、重视高质量线下连接",
    coffeeSpots: "云谷小镇 · 良渚玉鸟集 · 未来科技城咖啡空间",
    collabAngle: "活动信息源互通 · 联合专题策展与社群互推",
    howToConnect: "通过联谱杭州专题页联系运营团队，探讨活动源互通与联名策展",
    icebreaker: "你好！我们在做杭州科技与商业活动策展平台 AIMEET，非常认可联谱在杭州 AI/OPC 活动上的深耕，很想约杯咖啡聊聊活动信息源互通、联合专题或共办线下小聚的合作可能！",
    desc: "深耕杭州本地的 AI 与超级个体（OPC）线下活动聚合与策展平台，持续沉淀杭州黑客松、Demo Day 与主理人小聚。",
    url: "https://lianpu.com/topics/hangzhou-ai",
    tags: ["活动策展", "OPC", "同频共创"],
    keyword: "联谱"
  },
  {
    id: "circle-gdg-hangzhou",
    name: "GDG Hangzhou · 谷歌开发者社区杭州",
    roleType: "peer",
    platform: "Google Community / 线下技术局",
    platformKey: "official",
    district: "西湖区 / 滨江区",
    hubZone: "滨江高新",
    type: "技术社区共创",
    crowd: "一线工程师 · AI/Android/Cloud 开发者 · 技术组织者",
    vibe: "开放共享的国际开发者氛围，组织成熟、技术纯度高",
    coffeeSpots: "滨江高新园区 · 西湖区高校与科技园周边",
    collabAngle: "DevFest / Build with AI 联合宣发与讲师/场地互助",
    howToConnect: "通过 GDG Hangzhou 官方主页报名线下场次或联系社区组织者",
    icebreaker: "哈喽 GDG Hangzhou 的组织者朋友！我们在做杭州本地科技活动平台 AIMEET，很希望能帮 DevFest 和 Build with AI 等高质量技术场次做联合推广，也期待线下约聊社区共创！",
    desc: "Google Developer Groups 杭州官方本地社区，长期组织 DevFest、Build with AI 与开发者技术工作坊，社区组织成熟开放。",
    url: "https://gdg.community.dev/gdg-hangzhou/",
    tags: ["GDG", "Build with AI", "技术社区"],
    keyword: "GDG"
  },
  {
    id: "circle-watcha-ai",
    name: "观猹 Watcha · AI 产品创作者社区",
    roleType: "peer",
    platform: "官网 / 线下体验局",
    platformKey: "official",
    district: "西湖区 / 余杭区",
    hubZone: "未来科技城",
    type: "AI 产品共创社区",
    crowd: "AI 产品经理 · 独立产品作者 · 早期体验者与评测人",
    vibe: "真实产品反馈、不做公关稿，直奔用户体验与增长讨论",
    coffeeSpots: "未来科技城 · 天目里及西溪园区周边咖啡馆",
    collabAngle: "新产品首发体验局联名 · 杭州 AI 产品人精准对接",
    howToConnect: "在观猹活动页报名线下场次，或直接联系社区发起联名产品局",
    icebreaker: "你好！很喜欢观猹社区对 AI 产品的真实讨论氛围。我们在杭州做 AIMEET 活动与生态连接，想聊聊后续在杭州联名举办 AI 产品体验局或主理人 Coffee Chat！",
    desc: "聚集一线 AI 产品创作者与深度体验者的产品社区，高频在杭州等地举办产品内测、创作者见面会与小型共创局。",
    url: "https://watcha.cn/activities",
    tags: ["AI产品", "创作者", "联名小聚"],
    keyword: "观猹"
  },
  {
    id: "circle-waytoagi",
    name: "WaytoAGI · 杭州同路人",
    roleType: "peer",
    platform: "X / 社区官网",
    platformKey: "x",
    district: "西湖区 · 云谷",
    hubZone: "云谷·西湖",
    type: "开源共学与黑客松",
    crowd: "AI 应用探索者 · 跨界创作者 · 黑客松组队玩家",
    vibe: "包容开放、新手友好，很适合快速破冰找黑客松队友",
    coffeeSpots: "西湖区云谷 · 魔搭开发者空间及文三路咖啡馆",
    collabAngle: "杭州切磋会与黑客松联合推广 · 社群同路人互通",
    howToConnect: "在 WaytoAGI 活动页报名杭州切磋会，或现场加入同路人小组",
    icebreaker: "你好！在 AIMEET 看到 WaytoAGI 杭州同路人，最近在打磨 AI 工作流和应用想法，很想参加杭州的线下切磋会认识新朋友，也期待聊聊社区联动！",
    desc: "国内最活跃的 AI 知识库与线下实践社群，杭州常驻云谷与魔搭空间举办共创营、切磋会与黑客松。",
    url: "https://events.waytoagi.com/",
    tags: ["AI工具", "黑客松", "新手友好"],
    keyword: "WaytoAGI"
  },
  {
    id: "circle-706-hz",
    name: "706 青年空间 · 杭州城市客厅与共创节点",
    roleType: "peer",
    platform: "官网 / 青年共创网络",
    platformKey: "wechat",
    district: "西湖区 / 良渚",
    hubZone: "良渚",
    type: "青年跨界共创",
    crowd: "跨界青年 · 独立创作者 · 数字游民 · 社会创新者",
    vibe: "去中心化思想实验，跨界对话密度极高",
    coffeeSpots: "良渚文化村 · 西湖周边独立书店与客厅空间",
    collabAngle: "跨界沙龙联合策展 · 青年客厅场地与社群资源置换",
    howToConnect: "通过 706 官网进入杭州节点社群，发起跨界主题共创夜话",
    icebreaker: "你好！一直关注 706 青年空间的跨界共创氛围。我们在杭州做面向科技与创业青年的活动平台 AIMEET，想探讨和杭州节点联名办一场 AI × 生活方式/创作的跨界夜话！",
    desc: "去中心化的青年思想与生活实验室网络，在杭州持续孵化城市客厅、跨学科夜话与青年共居共创项目。",
    url: "https://www.706er.com/",
    tags: ["青年空间", "跨界沙龙", "共创节点"],
    keyword: "706"
  },
  {
    id: "circle-youmin-dna",
    name: "游民CO · 良渚 / 安吉 DNA 数字游民生态",
    roleType: "peer",
    platform: "官网 / 数字游民社区",
    platformKey: "xiaohongshu",
    district: "良渚 / 环杭安吉",
    hubZone: "良渚",
    type: "数字游民共创",
    crowd: "数字游民 · 远程开发者 · 自由职业与轻创业者",
    vibe: "自由松弛、自带笔记本就能开启周末黑客松",
    coffeeSpots: "良渚玉鸟集 · 杭一末咖啡 · 安吉 DNA/DN余村",
    collabAngle: "数字游民共居共创联动 · 良渚/安吉周末黑客松互推",
    howToConnect: "通过游民CO 导航链接良渚与安吉 DNA 社区入口，预约共创活动",
    icebreaker: "哈喽！在游民CO 看到良渚和安吉 DNA 的社区生态介绍。我们在做杭州本地科技与创业活动聚合 AIMEET，想聊聊良渚与环杭数字游民活动的信息互通和联合共创！",
    desc: "连接良渚数字游民聚集地与安吉 DNA/DN余村共居社区的垂直导航与社群入口，汇聚长三角最活跃的远程办公与独立创作者群体。",
    url: "https://youmin.co/",
    tags: ["数字游民", "良渚", "共居共创"],
    keyword: "游民"
  },

  // === 生态合作方 (ecosystem) ===
  {
    id: "circle-modelscope",
    name: "魔搭开发者中心 · 云谷空间",
    roleType: "ecosystem",
    platform: "公众号 / 实体空间官网",
    platformKey: "wechat",
    district: "西湖区 · 云谷",
    hubZone: "云谷·西湖",
    type: "实体空间与模型生态",
    crowd: "模型开发者 · 高校科创团队 · 开源项目作者",
    vibe: "实体常驻空间，有展台有工位，随时能偶遇硬核开发者",
    coffeeSpots: "西湖区云谷小镇 · 魔搭开发者实体空间",
    collabAngle: "云谷实体空间场地协作 · 大模型实战营联合承办",
    howToConnect: "关注魔搭活动页预约开放日、实战营或直接对接云谷空间合作",
    icebreaker: "你好！在 AIMEET 长期收录魔搭杭州云谷实体空间的开发者活动，近期希望进一步对接云谷空间的开放日、实战营及联合场地合作，请问方便联系空间负责同学吗？",
    desc: "阿里魔搭社区在杭州云谷落地的线下实体空间，高频承办高校训练营、Agent 实战营与开源开发者聚会。",
    url: "https://modelscope.cn/events",
    tags: ["开源模型", "实体空间", "云谷"],
    keyword: "魔搭"
  },
  {
    id: "circle-kaiyuanshe",
    name: "开源社 KAIYUANSHE · 杭州开源生态伙伴",
    roleType: "ecosystem",
    platform: "官方开源联合体",
    platformKey: "official",
    district: "西湖区 · 云谷 / 紫金港",
    hubZone: "云谷·西湖",
    type: "开源生态合作",
    crowd: "开源项目维护者 · 社区理事 · 企业开源负责人",
    vibe: "中立非营利开源共同体，深度链接国内头部开源项目",
    coffeeSpots: "西湖区云谷 · 紫金港及中国开源年会 COSCon 杭州会场",
    collabAngle: "开源大会/Meetup 生态合作 · 社区志愿者与开源项目对接",
    howToConnect: "通过开源社官网联系理事会或杭州本地开源社区工作组",
    icebreaker: "开源社的伙伴你好！我们在杭州做科技与开源活动策展平台 AIMEET，特别关注 COSCon 落地杭州后的本地开源生态，希望能为开源社在杭活动提供长期收录与社区联动支持！",
    desc: "中国领先的厂商中立、非营利开源社区联合体（OSI 首个中国成员），第十一届中国开源年会 COSCon'26 落地杭州西湖区。",
    url: "https://kaiyuanshe.cn/",
    tags: ["开源生态", "COSCon", "社区合作"],
    keyword: "开源社"
  },
  {
    id: "circle-miracleplus",
    name: "奇绩创坛 MiraclePlus · 早期科技创业生态",
    roleType: "ecosystem",
    platform: "官方加速营 / 创投生态",
    platformKey: "official",
    district: "余杭区 · 未来科技城 / 西湖区",
    hubZone: "未来科技城",
    type: "创投加速生态",
    crowd: "硬科技/AI 早期创始人 · 高校科研创业者 · 校友投资人",
    vibe: "高密度技术驱动创投圈，聚焦 0→1 硬核早期项目",
    coffeeSpots: "未来科技城 · 浙大紫金港周边创投空间",
    collabAngle: "早期项目路演与创投对接 · 杭州创始人闭门交流推荐",
    howToConnect: "通过奇绩创坛官网了解杭州线下宣讲与校友交流，或推荐早期项目",
    icebreaker: "你好！我们在杭州运营面向 AI 与科技创业者的活动平台 AIMEET，聚集了不少本地独立开发者和高校早期团队，希望能对接奇绩创坛在杭州的创业宣讲、校友交流或路演信息！",
    desc: "专注早期技术驱动型创业的加速营与创投生态，在杭州浙大系与未来科技城拥有密集的 AI/硬科技校友创始人网络。",
    url: "https://www.miracleplus.com/",
    tags: ["早期创投", "加速营", "硬科技"],
    keyword: "奇绩"
  },
  {
    id: "circle-zju-alumni-eco",
    name: "浙江大学校友创新创业平台（浙大校友创赛）",
    roleType: "ecosystem",
    platform: "高校官方双创平台",
    platformKey: "official",
    district: "西湖区 · 紫金港 / 玉泉",
    hubZone: "云谷·西湖",
    type: "高校产学研生态",
    crowd: "浙大校友创业者 · 产学研转化团队 · 产业资本与园区",
    vibe: "产学研转化与校友资本联动，项目质量扎实",
    coffeeSpots: "浙大紫金港 · 玉泉校区及浙大科技园周边",
    collabAngle: "高校科创赛事与产学研路演联动 · 校友项目资源对接",
    howToConnect: "通过浙大校友创赛官网关注杭州赛道初赛与公开路演通知",
    icebreaker: "老师/校友你好！我们在做杭州科技与创业活动策展 AIMEET，重点覆盖浙大及杭州创新片区的路演和产学研活动，希望能持续收录并协推浙大校友创赛在杭州的公开场次！",
    desc: "链接海内外浙大校友、科技成果转化团队与杭州产业资本的官方双创平台，高频举办行业赛道初赛、项目路演与产融对接。",
    url: "http://zuaec.zju.edu.cn/",
    tags: ["浙大校友", "产学研", "创业大赛"],
    keyword: "浙大"
  },
  {
    id: "circle-datawhale",
    name: "Datawhale · 杭州开源共学",
    roleType: "ecosystem",
    platform: "开源社区 / 公众号",
    platformKey: "wechat",
    district: "西湖区 / 余杭区",
    hubZone: "云谷·西湖",
    type: "开源 AI 生态合作",
    crowd: "高校硕博 · 算法/应用工程师 · 开源贡献者",
    vibe: "纯粹极客共学氛围，适合找技术合伙人与开源同路人",
    coffeeSpots: "西湖区紫金港 · 未科阿里中心 / 模域空间",
    collabAngle: "开源实战营联合宣发 · 高校与开发者社群共建",
    howToConnect: "通过 Datawhale 官网或公众号对接杭州本地共学与 FDE 活动",
    icebreaker: "哈喽！在 AIMEET 看到 Datawhale 杭州共学生态，我们长期收录杭州高质量 AI 实操工作坊，很希望能和 Datawhale 杭州站建立活动同步与共学联动！",
    desc: "国内最具影响力的 AI 开源学习组织之一，在杭州高频举办 Agent、大模型应用与硬件共学工作坊。",
    url: "https://www.datawhale.cn/",
    tags: ["开源", "共学", "技术合伙人"],
    keyword: "Datawhale"
  }
];

const meta = live.meta || {};
const rawItems = Array.isArray(live.events) ? live.events : [];

// Ensure every item carries an up-to-date isCoffeeChat boolean
const allItems = rawItems.map((item) => ({
  ...item,
  isCoffeeChat:
    typeof item.isCoffeeChat === "boolean"
      ? item.isCoffeeChat
      : detectCoffeeChat(item.title, item.summary, item.tags, item.category)
}));

const events = allItems.filter((item) => (item.recordType || (item.date ? "event" : "lead")) === "event");
const leads = allItems.filter((item) => (item.recordType || (item.date ? "event" : "lead")) === "lead");
const coffeeChatCount = allItems.filter((item) => item.isCoffeeChat).length;

const livePayload = {
  generatedAt: meta.generatedAt || new Date().toISOString(),
  beijingDate: meta.beijingDate || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10),
  totals: {
    ...(meta.totals || {}),
    events: events.length,
    leads: leads.length,
    coffeeChats: coffeeChatCount
  },
  byHub: meta.byHub || {},
  byCategory: meta.byCategory || {},
  byIntent: meta.byIntent || {},
  llmEnabled: Boolean(meta.llmEnabled),
  events,
  leads,
  circles
};

const bundleJs = [
  "// Auto-generated from data/events-live.json",
  `window.__HANGJIAN_LIVE__ = ${JSON.stringify(livePayload, null, 2)};`,
  `window.HANGJIAN_DATA = ${JSON.stringify({ ...live, events: allItems }, null, 2)};`,
  `window.HANGJIAN_CIRCLES = ${JSON.stringify(circles, null, 2)};`,
  ""
].join("\n");

const siteDir = path.resolve(__dirname, "../site");
fs.mkdirSync(siteDir, { recursive: true });
fs.writeFileSync(path.join(siteDir, "data-live.js"), bundleJs, "utf8");
console.log(
  `✅ 已生成 site/data-live.js — 正式活动: ${events.length}，社媒线索: ${leads.length}，Coffee Chat 相关: ${coffeeChatCount}，生态与圈子: ${circles.length}（生态合作方 ${circles.filter((c) => c.roleType === "ecosystem").length} / 同频共创人 ${circles.filter((c) => c.roleType === "peer").length} / 社区主理人 ${circles.filter((c) => c.roleType === "host").length}），LLM: ${livePayload.llmEnabled ? "开启" : "规则模式"}`
);
