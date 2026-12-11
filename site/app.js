/* ==========================================================================
   杭见 · Flagship Interactive Frontend (Zero-build Vanilla JS)
   Works on http://, GitHub Pages (https://), and direct local disk (file://)
   ========================================================================== */
(function () {
  "use strict";

  const HUB_ZONES = [
    "良渚",
    "未来科技城",
    "云谷·西湖",
    "滨江高新",
    "钱江新城",
    "其他片区"
  ];

  const CANONICAL_CATEGORIES = [
    "实操工作坊",
    "黑客松·Demo",
    "产业与商业峰会",
    "创始人·主理人局",
    "跨界与学术沙龙"
  ];

  const WEEKDAYS_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const WEEKDAYS_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

  const INTENT_META = {
    all: {
      index: 0,
      desc: "按综合编辑推荐与时间先后编排",
      picksNote: "近期最值得亲临的三场杭州现场"
    },
    knowledge: {
      index: 1,
      desc: "优先呈现高知识密度、实操工作坊与技术前沿分享",
      picksNote: "本周知识密度最高的三场干货现场"
    },
    collab: {
      index: 2,
      desc: "优先呈现创始人局、路演投融资与产业对接场次",
      picksNote: "本周合作机会最集中的三场交流现场"
    }
  };

  const PAGE_SIZE = 8;

  const FEE_LABELS = {
    all: "全部费用",
    免费: "免费",
    收费: "收费",
    待确认: "待确认"
  };

  const SORT_LABELS = {
    smart: "智能排序",
    date: "按日期先后",
    knowledge: "按知识密度",
    collab: "按合作机会",
    overall: "按综合评分"
  };

  const DEFAULT_CIRCLES = [
    {
      id: "circle-vibefriends",
      name: "VibeCafé / VibeFriends 杭州",
      platform: "公众号 / 周四小聚",
      crowd: "95/00后独立开发者 · AI Builder",
      coffeeSpots: "西湖区 / 良渚周边独立咖啡馆",
      desc: "每周四杭州线下 Vibe Coding 与 AI 开发者轻松小聚，不端着、不听宣讲，直接聊正在做的产品。",
      url: "https://vibecafe.ai/thursday",
      icebreaker: "哈喽！在 AIMEET 看到你们每周四的杭州 VibeCafé 小聚，我最近也在做 AI 相关项目，想报名这周四一起喝杯咖啡交流下～"
    },
    {
      id: "circle-liangzhu",
      name: "自由良渚 · AI 创作者社区",
      platform: "小红书 / 即刻",
      crowd: "独立开发者 · 数字游民 · OPC 创作者",
      coffeeSpots: "良渚玉鸟集 · 大屋顶周边咖啡馆",
      desc: "良渚文化村与大谷仓周边的独立开发者与数字游民聚集地，高频举办小型夜话与产品切磋。",
      url: "https://m.okjike.com/users/BCF44823-B2AF-4216-BD56-4B881554266B",
      icebreaker: "你好！在 AIMEET 看到良渚 AI 创作者社区，我平时也关注独立开发与 AI 产品，有空想去玉鸟集这边约杯咖啡认识下各位！"
    },
    {
      id: "circle-qishifu",
      name: "启师傅 · AI Demo Day",
      platform: "小红书 / 官网",
      crowd: "AI 独立创始人 · 产品经理 · 早期投资人",
      coffeeSpots: "余杭区 · 未来科技城周边",
      desc: "杭州本地极受欢迎的 AI Builder 路演与产品交流主理人，高频举办 Demo Day 与实操复盘。",
      url: "https://qishifu.ai/demoday/",
      icebreaker: "启师傅你好！在 AIMEET 看到你们的杭州 AI Demo Day，我这边在做 AI 应用方向，很想来现场认识同频 Builder 顺便约聊！"
    },
    {
      id: "circle-unihub",
      name: "UniHub 一人宇宙 · OPC 社区",
      platform: "公众号 / 官网",
      crowd: "超级个体 · 一人公司创始人 · 商业化探索者",
      coffeeSpots: "上城区 · 钱江新城周边",
      desc: "杭州钱江新城 AI 超级个体与一人公司创业社区，定期举办 AI 商业化与获客闭门交流。",
      url: "https://unihubopc.com/",
      icebreaker: "你好！在 AIMEET 看到 UniHub OPC 社区，我正在探索 AI 独立产品商业化，想了解下近期的闭门约聊或交流局～"
    },
    {
      id: "circle-stack-anyway",
      name: "观点跃迁 · STACK ANYWAY",
      platform: "小红书 / 微信工作坊",
      crowd: "AI 硬件极客 · 一线 Builder · 设计师",
      coffeeSpots: "西湖区 · 云谷 / 天目里周边",
      desc: "一线 AI Builder 主理的硬核线下工作坊，1小时讲解 + 2小时实操答疑，真动手出原型。",
      url: "https://www.xiaohongshu.com/search_result?keyword=Jiayi1AI",
      icebreaker: "哈喽！在 AIMEET 看到 STACK ANYWAY 的线下工作坊，对 AI 硬件与原型共创特别感兴趣，想约聊交流下近期场次！"
    },
    {
      id: "circle-waytoagi",
      name: "WaytoAGI · 杭州同路人",
      platform: "X / 社区官网",
      crowd: "AI 工具实践者 · 黑客松玩家 · 跨界创作者",
      coffeeSpots: "西湖区 · 云谷与魔搭空间",
      desc: "国内活跃的 AI 知识库与线下实践社群，杭州常驻云谷与魔搭空间举办共创营与切磋会。",
      url: "https://events.waytoagi.com/",
      icebreaker: "你好！在 AIMEET 看到 WaytoAGI 杭州同路人社群，平时在杭州做 AI 应用实践，想加入一起参与线下切磋和约聊！"
    }
  ];

  const ROLE_LABELS = {
    all: "全部",
    ecosystem: "生态合作方",
    peer: "同频共创人",
    host: "社区主理人"
  };

  const state = {
    intent: "all",       // all | knowledge | collab
    view: "schedule",    // schedule | leads | past | ecosystem
    week: "all",         // all | this-week | next-week | week-3 | later
    category: "all",
    fee: "all",
    sort: "smart",       // smart | date | knowledge | collab | overall
    query: "",
    page: 1,
    circleRole: "all",   // all | ecosystem | peer | host
    activeEventId: null
  };

  let dataset = {
    beijingDate: "",
    generatedAt: "",
    llmEnabled: false,
    filteredNoise: 26,
    allItems: [],
    upcoming: [],
    leads: [],
    past: [],
    circles: [],
    byId: new Map()
  };

  let toastTimer = null;
  let squirrelTipIndex = 0;

  /* ------------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    if (str == null) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(num, min, max) {
    const n = Number(num);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function getTodayBeijing() {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(new Date());
      const y = parts.find((p) => p.type === "year")?.value || "2026";
      const m = parts.find((p) => p.type === "month")?.value || "01";
      const d = parts.find((p) => p.type === "day")?.value || "01";
      return `${y}-${m}-${d}`;
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function parseIsoDate(dateStr) {
    if (!dateStr || typeof dateStr !== "string") return null;
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function diffDays(dateA, dateB) {
    const a = parseIsoDate(dateA);
    const b = parseIsoDate(dateB);
    if (!a || !b) return 999;
    return Math.round((a.getTime() - b.getTime()) / 86400000);
  }

  function addDaysIso(dateStr, days) {
    const d = parseIsoDate(dateStr);
    if (!d) return dateStr;
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatSlashDate(dateStr) {
    const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}/${m[3]}` : dateStr;
  }

  function getWeekBuckets() {
    const today = dataset.beijingDate || getTodayBeijing();
    const todayDate = parseIsoDate(today) || new Date();
    const dow = todayDate.getDay(); // 0=Sun, 1=Mon..6=Sat
    const daysToSun = dow === 0 ? 0 : 7 - dow;

    const w1Start = today;
    const w1End = addDaysIso(today, daysToSun);
    const w2Start = addDaysIso(today, daysToSun + 1);
    const w2End = addDaysIso(today, daysToSun + 7);
    const w3Start = addDaysIso(today, daysToSun + 8);
    const w3End = addDaysIso(today, daysToSun + 14);
    const laterStart = addDaysIso(today, daysToSun + 15);

    const w1Range = w1Start === w1End ? formatSlashDate(w1Start) : `${formatSlashDate(w1Start)}–${formatSlashDate(w1End)}`;
    const w2Range = `${formatSlashDate(w2Start)}–${formatSlashDate(w2End)}`;
    const w3Range = `${formatSlashDate(w3Start)}–${formatSlashDate(w3End)}`;
    const laterRange = `${formatSlashDate(laterStart)}起`;

    return [
      { key: "all", title: "全部时间", range: "", label: "全部时间", start: null, end: null },
      { key: "this-week", title: "本周", range: w1Range, label: `本周 (${w1Range})`, start: w1Start, end: w1End },
      { key: "next-week", title: "下周", range: w2Range, label: `下周 (${w2Range})`, start: w2Start, end: w2End },
      { key: "week-3", title: "下下周", range: w3Range, label: `下下周 (${w3Range})`, start: w3Start, end: w3End },
      { key: "later", title: "更远日程", range: laterRange, label: `更远日程 (${laterRange})`, start: laterStart, end: null }
    ];
  }

  function matchesWeekBucket(ev, weekKey) {
    if (!weekKey || weekKey === "all") return true;
    if (!ev.date) return false;
    const bucket = getWeekBuckets().find((b) => b.key === weekKey);
    if (!bucket) return true;
    if (bucket.start && ev.date < bucket.start) return false;
    if (bucket.end && ev.date > bucket.end) return false;
    return true;
  }

  function formatDotDate(dateStr) {
    if (!dateStr) return "待定";
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return dateStr;
    return `${m[2]}.${m[3]}`;
  }

  function getWeekdayCn(dateStr) {
    const d = parseIsoDate(dateStr);
    return d ? WEEKDAYS_CN[d.getDay()] : "";
  }

  function getWeekdayEn(dateStr) {
    const d = parseIsoDate(dateStr);
    return d ? WEEKDAYS_EN[d.getDay()] : "";
  }

  function extractTimeRange(timeText) {
    if (!timeText) return "";
    const matches = String(timeText).match(/\d{1,2}:\d{2}/g);
    if (!matches || matches.length === 0) return "";
    if (matches.length >= 2) {
      const range = `${matches[0]}–${matches[1]}`;
      return range === "00:00–23:59" ? "" : range;
    }
    return matches[0] === "00:00" ? "" : matches[0];
  }

  function inferHubZone(ev) {
    if (ev.hubZone && HUB_ZONES.includes(ev.hubZone)) return ev.hubZone;
    const text = `${ev.district || ""} ${ev.venue || ""} ${ev.title || ""} ${ev.organizer || ""}`;
    if (/良渚|玉鸟集|大屋顶|大谷仓|文化村/.test(text)) return "良渚";
    if (/未来科技城|梦想小镇|EFC|欧美金融城|海创园|余杭|阿里巴巴西溪|仓前|五常/.test(text)) return "未来科技城";
    if (/云谷|云栖|紫金港|玉泉|浙大|浙江大学|西湖|黄龙|文三|蚂蚁|西溪/.test(text)) return "云谷·西湖";
    if (/滨江|物联网|高新|白马湖|网易|海康|大华|萧山|钱江世纪城|奥体/.test(text)) return "滨江高新";
    if (/钱江新城|上城|市民中心|来福士|万象城|武林|拱墅|下城|湖滨/.test(text)) return "钱江新城";
    return "其他片区";
  }

  function normalizeFeeType(ev) {
    const raw = String(ev.feeType || ev.feeText || "");
    if (/免费|0元|公益|AA|Free/i.test(raw)) return "免费";
    if (/收费|¥|元|票|付费/.test(raw)) return "收费";
    return "待确认";
  }

  function fallbackDualScores(ev) {
    const base = clamp(ev.qualityScore != null ? ev.qualityScore : 72, 35, 98);
    const text = `${ev.title || ""} ${ev.summary || ""} ${ev.category || ""} ${(ev.tags || []).join(" ")}`;
    let kScore = ev.knowledgeScore;
    let cScore = ev.collabScore;

    if (kScore == null) {
      let k = base - 4;
      if (/工作坊|实操|训练营|开源|技术|架构|大模型|Agent|硬件|具身|学术|论文|黑客松/.test(text)) k += 10;
      if (/主理人|闭门|资源|路演|投融资|对接/.test(text)) k -= 6;
      kScore = clamp(k, 38, 98);
    } else {
      kScore = clamp(kScore, 0, 100);
    }

    if (cScore == null) {
      let c = base - 8;
      if (/创业|主理人|创始人|路演|Demo|投融资|对接|商业|出海|闭门|沙龙|社交|Coffee|OPC|资源/.test(text)) c += 14;
      if (/训练营|论文|教程/.test(text)) c -= 6;
      cScore = clamp(c, 35, 98);
    } else {
      cScore = clamp(cScore, 0, 100);
    }

    const overallScore = ev.overallScore != null
      ? clamp(ev.overallScore, 0, 100)
      : clamp(Math.round(Math.max(kScore, cScore) * 0.65 + Math.min(kScore, cScore) * 0.35), 0, 100);

    let primaryIntent = ev.primaryIntent;
    if (!primaryIntent) {
      if (kScore - cScore >= 10) primaryIntent = "knowledge";
      else if (cScore - kScore >= 10) primaryIntent = "collab";
      else primaryIntent = "both";
    }

    const knowledgeTags = Array.isArray(ev.knowledgeTags) && ev.knowledgeTags.length
      ? ev.knowledgeTags.slice(0, 3)
      : (Array.isArray(ev.qualityHighlights) ? ev.qualityHighlights.slice(0, 2) : (ev.tags || []).slice(0, 2));

    const collabTags = Array.isArray(ev.collabTags) && ev.collabTags.length
      ? ev.collabTags.slice(0, 3)
      : (cScore >= 72 ? ["同行交流", "线下链接"] : ["社群互动"]);

    const audienceHint = ev.audienceHint || (
      primaryIntent === "knowledge"
        ? "适合希望实操上手、吸收前沿技术与案例的开发者与产品人"
        : primaryIntent === "collab"
          ? "适合寻找业务合作、项目对接与同行人脉的创业者与主理人"
          : "适合兼顾认知拓展与杭州本地圈层链接的科技与创业从业者"
    );

    const recommendReason = ev.recommendReason || (
      ev.summary && ev.summary.trim().length > 10
        ? ev.summary.trim().slice(0, 96)
        : `位于${inferHubZone(ev)}的${ev.category || "线下活动"}，适合关注相关主题的杭州从业者。`
    );

    return {
      knowledgeScore: kScore,
      collabScore: cScore,
      overallScore,
      primaryIntent,
      knowledgeTags,
      collabTags,
      audienceHint,
      recommendReason
    };
  }

  function normalizeDataset(raw) {
    const meta = raw.meta || {};
    const totals = raw.totals || meta.totals || {};
    const beijingDate = raw.beijingDate || meta.beijingDate || getTodayBeijing();
    const generatedAt = raw.generatedAt || meta.generatedAt || "";
    const llmEnabled = Boolean(raw.llmEnabled ?? meta.llmEnabled);
    const filteredNoise = Number(totals.filteredOnlineOrNoise) || 26;

    const merged = [];
    const seen = new Set();

    const pushList = (list, forcedType) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (!item || !item.title) continue;
        const id = item.id || `item-${merged.length}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const recordType = item.recordType || forcedType || (item.contentType === "lead" || !item.date ? "lead" : "event");
        const hubZone = inferHubZone(item);
        const feeType = normalizeFeeType(item);
        const scores = fallbackDualScores(item);

        merged.push({
          ...item,
          id,
          recordType,
          hubZone,
          feeType,
          feeText: item.feeText || feeType,
          category: item.category || "跨界与学术沙龙",
          organizer: item.organizer || item.sourceName || "杭州本地社群",
          venue: item.venue || `${hubZone}（详见报名页）`,
          sourceName: item.sourceName || "杭见采集",
          tags: Array.isArray(item.tags) ? item.tags : [],
          ...scores
        });
      }
    };

    pushList(raw.events, null);
    pushList(raw.leads, "lead");

    const upcoming = [];
    const past = [];
    const leads = [];
    const byId = new Map();

    for (const ev of merged) {
      byId.set(ev.id, ev);
      if (ev.recordType === "lead" || !parseIsoDate(ev.date)) {
        leads.push(ev);
      } else if (ev.date >= beijingDate) {
        upcoming.push(ev);
      } else {
        past.push(ev);
      }
    }

    const rawCircles = Array.isArray(raw.circles) && raw.circles.length
      ? raw.circles
      : (Array.isArray(window.HANGJIAN_CIRCLES) && window.HANGJIAN_CIRCLES.length ? window.HANGJIAN_CIRCLES : DEFAULT_CIRCLES);

    const circles = rawCircles.map((c, idx) => {
      const roleType = ["ecosystem", "peer", "host"].includes(c.roleType) ? c.roleType : "host";
      return {
        id: c.id || `circle-${idx}`,
        name: c.name || "杭州 Builder 圈子",
        roleType,
        platform: c.platform || "线下社群",
        crowd: c.crowd || c.type || "95/00后科技与创业从业者",
        coffeeSpots: c.coffeeSpots || c.district || "杭州市区热门咖啡馆",
        collabAngle: c.collabAngle || (
          roleType === "ecosystem"
            ? "场地资源置换 · 联合策展与生态对接"
            : roleType === "peer"
              ? "信息源互通 · 社区联名小聚与共创"
              : "线下小聚共创 · 早期项目与人脉交流"
        ),
        desc: c.desc || "欢迎同频的杭州 Builder 线下喝杯咖啡、交流项目与合作机会。",
        url: c.url || "#",
        icebreaker: c.icebreaker || `哈喽！在 AIMEET 看到「${c.name || "你们的圈子"}」，我目前也在杭州关注 AI 与生态合作，有空方便约杯咖啡认识一下吗？`
      };
    });

    return {
      beijingDate,
      generatedAt,
      llmEnabled,
      filteredNoise,
      allItems: merged,
      upcoming,
      leads,
      past,
      circles,
      byId
    };
  }

  /* ------------------------------------------------------------------------
     Interactive Hero Topographic Wave Canvas (West Lake Ripples)
     ------------------------------------------------------------------------ */
  function initHeroCanvas() {
    const canvas = document.getElementById("hero-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let mouseX = 0.5;
    let mouseY = 0.5;
    let targetX = 0.5;
    let targetY = 0.5;
    let rafId = null;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reducedMotion) draw(0);
    }

    function draw(time) {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);

      mouseX += (targetX - mouseX) * 0.05;
      mouseY += (targetY - mouseY) * 0.05;

      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      const lineCount = 8;
      const t = time * 0.00038;

      for (let i = 0; i < lineCount; i++) {
        const ratio = i / (lineCount - 1);
        const baseY = height * (0.20 + ratio * 0.62);
        const amp = 15 + Math.sin(i * 1.15) * 7;
        const freq = 0.0031 + i * 0.00032;
        const phase = t * (1 + i * 0.14) + i * 0.85;

        ctx.beginPath();
        const step = Math.max(12, Math.floor(width / 80));
        for (let x = 0; x <= width + step; x += step) {
          const nx = x / width;
          const dx = nx - mouseX;
          const influence = Math.exp(-dx * dx * 8.5) * (mouseY - 0.5) * 36;
          const y =
            baseY +
            Math.sin(x * freq + phase) * amp +
            Math.cos(x * freq * 0.55 - phase * 0.72) * (amp * 0.44) +
            influence;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        const isBlueLine = i === 3 || i === 4;
        if (isDark) {
          ctx.strokeStyle = isBlueLine
            ? "rgba(59, 130, 246, 0.22)"
            : `rgba(248, 250, 252, ${0.04 + (1 - Math.abs(ratio - 0.5) * 2) * 0.035})`;
        } else {
          ctx.strokeStyle = isBlueLine
            ? "rgba(37, 99, 235, 0.16)"
            : `rgba(17, 19, 21, ${0.04 + (1 - Math.abs(ratio - 0.5) * 2) * 0.03})`;
        }
        ctx.lineWidth = isBlueLine ? 1.45 : 1;
        ctx.stroke();
      }
    }

    function loop(now) {
      draw(now);
      rafId = requestAnimationFrame(loop);
    }

    const heroEl = canvas.parentElement;
    if (heroEl && !reducedMotion) {
      heroEl.addEventListener("mousemove", (e) => {
        const rect = heroEl.getBoundingClientRect();
        targetX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        targetY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      });
      heroEl.addEventListener("mouseleave", () => {
        targetX = 0.5;
        targetY = 0.5;
      });
    }

    window.addEventListener("resize", resize);
    resize();
    if (!reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    // Re-render static frame on theme change if reduced motion
    window.__redrawHeroCanvas = () => {
      if (reducedMotion) draw(0);
    };
  }

  /* ------------------------------------------------------------------------
     Filtering, Ranking & Chronological Grouping
     ------------------------------------------------------------------------ */
  function getActiveScore(ev) {
    if (state.intent === "knowledge") return ev.knowledgeScore;
    if (state.intent === "collab") return ev.collabScore;
    return ev.overallScore;
  }

  function matchesFilters(ev, { ignoreCategory = false, ignoreWeek = false, ignoreIntentThreshold = false } = {}) {
    if (!ignoreWeek && state.view === "schedule" && state.week !== "all" && !matchesWeekBucket(ev, state.week)) return false;
    if (!ignoreCategory && state.category !== "all" && ev.category !== state.category) return false;
    if (state.fee !== "all" && ev.feeType !== state.fee) return false;

    if (state.query) {
      const q = state.query.toLowerCase();
      const hay = [
        ev.title,
        ev.summary,
        ev.organizer,
        ev.venue,
        ev.hubZone,
        ev.district,
        ev.category,
        ev.audienceHint,
        ev.recommendReason,
        ev.sourceName,
        ...(ev.tags || []),
        ...(ev.knowledgeTags || []),
        ...(ev.collabTags || [])
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (!ignoreIntentThreshold && state.intent === "knowledge") {
      if (ev.knowledgeScore < 55 && ev.primaryIntent === "collab") return false;
    } else if (!ignoreIntentThreshold && state.intent === "collab") {
      if (ev.collabScore < 55 && ev.primaryIntent === "knowledge") return false;
    }

    return true;
  }

  function sortItems(items, view) {
    const list = items.slice();
    const mode = state.sort;

    list.sort((a, b) => {
      if (mode === "knowledge") return b.knowledgeScore - a.knowledgeScore || b.overallScore - a.overallScore;
      if (mode === "collab") return b.collabScore - a.collabScore || b.overallScore - a.overallScore;
      if (mode === "overall") return b.overallScore - a.overallScore;
      if (mode === "date") {
        if (view === "past") return (b.date || "").localeCompare(a.date || "");
        return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") || b.overallScore - a.overallScore;
      }

      if (view === "leads") return getActiveScore(b) - getActiveScore(a) || b.overallScore - a.overallScore;
      if (view === "past") return (b.date || "").localeCompare(a.date || "") || getActiveScore(b) - getActiveScore(a);
      if (state.intent !== "all") return getActiveScore(b) - getActiveScore(a) || (a.date || "").localeCompare(b.date || "");
      return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") || b.overallScore - a.overallScore;
    });

    return list;
  }

  function groupChronologically(events) {
    // Unified with #week-dropdown natural calendar-week buckets (no separate 今明 group)
    const weekDefs = getWeekBuckets().filter((b) => b.key !== "all");
    const groups = weekDefs.map((b) => ({
      key: b.key,
      title: b.title,
      range: b.range,
      items: []
    }));

    for (const ev of events) {
      const target = weekDefs.find((b) => matchesWeekBucket(ev, b.key));
      const group = groups.find((g) => g.key === (target ? target.key : "later"));
      if (group) group.items.push(ev);
    }

    for (const g of groups) {
      g.items = sortItems(g.items, "schedule");
    }

    return groups.filter((g) => g.items.length > 0);
  }

  function selectEditorialPicks() {
    const pool = dataset.upcoming.length ? dataset.upcoming : dataset.allItems;
    if (!pool.length) return [];

    const scored = pool.map((ev) => {
      const d = diffDays(ev.date, dataset.beijingDate);
      const proximityBoost = d >= 0 && d <= 14 ? 8 : d >= 0 && d <= 30 ? 3 : 0;
      const tierBoost = ev.qualityTier === "精选" ? 6 : 0;
      const primaryScore = state.intent === "knowledge"
        ? ev.knowledgeScore * 1.15 + ev.overallScore * 0.15
        : state.intent === "collab"
          ? ev.collabScore * 1.15 + ev.overallScore * 0.15
          : ev.overallScore;
      return { ev, rank: primaryScore + proximityBoost + tierBoost };
    });

    scored.sort((a, b) => b.rank - a.rank || (a.ev.date || "").localeCompare(b.ev.date || ""));
    return scored.slice(0, 3).map((x) => x.ev);
  }

  /* ------------------------------------------------------------------------
     ICS Calendar Generator (RFC 5545, pure client-side)
     ------------------------------------------------------------------------ */
  function escapeIcsText(text) {
    return String(text || "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function formatIcsLocalDateTime(dateStr, hh, mm) {
    const clean = dateStr.replace(/-/g, "");
    return `${clean}T${String(hh).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
  }

  function formatUtcStamp(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      date.getUTCFullYear() +
      pad(date.getUTCMonth() + 1) +
      pad(date.getUTCDate()) +
      "T" +
      pad(date.getUTCHours()) +
      pad(date.getUTCMinutes()) +
      pad(date.getUTCSeconds()) +
      "Z"
    );
  }

  function parseStartEndTimes(timeText) {
    const matches = String(timeText || "").match(/(\d{1,2}):(\d{2})/g);
    if (!matches || matches.length === 0) return { sh: 9, sm: 30, eh: 12, em: 0 };
    const [sh, sm] = matches[0].split(":").map(Number);
    if (matches.length >= 2) {
      const [eh, em] = matches[1].split(":").map(Number);
      if ((eh > sh || (eh === sh && em > sm)) && !(sh === 0 && sm === 0 && eh === 23 && em === 59)) {
        return { sh, sm, eh, em };
      }
    }
    return { sh: sh || 9, sm: sm || 30, eh: Math.min((sh || 9) + 2, 23), em: sm || 0 };
  }

  function downloadICS(ev) {
    if (!ev || !parseIsoDate(ev.date)) {
      showToast("该线索暂无确定日期，请点击原文核实时间");
      return;
    }

    const { sh, sm, eh, em } = parseStartEndTimes(ev.timeText);
    const dtStart = formatIcsLocalDateTime(ev.date, sh, sm);
    const dtEnd = formatIcsLocalDateTime(ev.endDate && parseIsoDate(ev.endDate) ? ev.endDate : ev.date, eh, em);
    const dtStamp = formatUtcStamp(new Date());
    const uid = `${ev.id.replace(/[^a-zA-Z0-9_-]/g, "")}@aimeet.local`;

    const descParts = [
      ev.recommendReason ? `编辑精选：${ev.recommendReason}` : "",
      ev.audienceHint ? `适合谁去：${ev.audienceHint}` : "",
      `知识密度 ${ev.knowledgeScore} · 合作机会 ${ev.collabScore}`,
      ev.organizer ? `主办方：${ev.organizer}` : "",
      ev.url ? `报名/原文：${ev.url}` : ""
    ].filter(Boolean);

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//AIMEET//Hangzhou Events//ZH",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VTIMEZONE",
      "TZID:Asia/Shanghai",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0800",
      "TZOFFSETTO:+0800",
      "TZNAME:CST",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=Asia/Shanghai:${dtStart}`,
      `DTEND;TZID=Asia/Shanghai:${dtEnd}`,
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `LOCATION:${escapeIcsText(`${ev.hubZone} · ${ev.venue}`)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`,
      ev.url ? `URL:${ev.url}` : "",
      "END:VEVENT",
      "END:VCALENDAR"
    ].filter(Boolean);

    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = ev.title.replace(/[\\/:*?"<>|]/g, "").slice(0, 32) || "aimeet-event";
    a.href = url;
    a.download = `AIMEET-${ev.date}-${safeName}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("已导出 .ics 日历文件");
  }

  function copyPlainText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showToast(successMsg))
        .catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function copyEventInfo(ev) {
    const lines = [
      `【AIMEET】${ev.title}`,
      ev.date ? `时间：${ev.date} ${getWeekdayCn(ev.date)} ${extractTimeRange(ev.timeText)}`.trim() : "时间：待确认（社媒线索）",
      `地点：${ev.hubZone} · ${ev.venue}`,
      `主办：${ev.organizer} | 费用：${ev.feeText}`,
      ev.audienceHint ? `适合：${ev.audienceHint}` : "",
      ev.url ? `链接：${ev.url}` : ""
    ].filter(Boolean).join("\n");

    copyPlainText(lines, "已复制活动信息");
  }

  function fallbackCopy(text, successMsg = "已复制到剪贴板") {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg);
    } catch {
      showToast("复制失败，请手动复制");
    }
    ta.remove();
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  /* ------------------------------------------------------------------------
     Rendering Helpers (Clean, Zero Clutter)
     ------------------------------------------------------------------------ */
  function getIntentTagMeta(ev, isBento = false) {
    if (ev.primaryIntent === "knowledge") {
      return {
        cls: "intent-tag intent-tag--knowledge",
        label: isBento ? "拓视野首选" : "拓视野"
      };
    }
    if (ev.primaryIntent === "collab") {
      return {
        cls: "intent-tag intent-tag--collab",
        label: isBento ? "找合作首选" : "找合作"
      };
    }
    return {
      cls: "intent-tag intent-tag--both",
      label: isBento ? "双高精选" : "双高"
    };
  }

  function renderChevronSvg(cls) {
    return `<svg class="${cls}" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderPicks() {
    const grid = document.getElementById("picks-grid");
    const section = document.getElementById("picks-section");
    const noteEl = document.getElementById("picks-note");
    if (!grid || !section) return;

    if (noteEl) noteEl.textContent = INTENT_META[state.intent].picksNote;

    const picks = selectEditorialPicks();
    if (!picks.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;

    grid.innerHTML = picks.map((ev, idx) => {
      const tag = getIntentTagMeta(ev, true);
      const locLine = `${ev.hubZone} · ${ev.feeText}`;
      return `
        <article
          class="bento-card"
          style="--stagger:${idx}"
          data-event-id="${escapeHtml(ev.id)}"
          tabindex="0"
          role="button"
          aria-label="查看精选活动：${escapeHtml(ev.title)}"
        >
          <div class="bento-top">
            <div class="bento-date-block">
              <span class="bento-date">${escapeHtml(formatDotDate(ev.date))}</span>
              <span class="bento-weekday">${escapeHtml(getWeekdayEn(ev.date))}</span>
            </div>
            <span class="${tag.cls}">${tag.label}</span>
          </div>

          <div class="bento-body">
            <h3 class="bento-title">${escapeHtml(ev.title)}</h3>
            <p class="bento-highlight">${escapeHtml(ev.recommendReason)}</p>
          </div>

          <div class="bento-foot">
            <span class="bento-loc" title="${escapeHtml(locLine)}">${escapeHtml(locLine)}</span>
            ${renderChevronSvg("bento-arrow")}
          </div>
        </article>
      `;
    }).join("");
  }

  function renderCategoryPills() {
    const container = document.getElementById("category-pills");
    if (!container) return;

    const sourceList = getViewBaseList();
    const filteredForCounts = sourceList.filter((ev) => matchesFilters(ev, { ignoreCategory: true }));
    const counts = new Map();
    const order = [...CANONICAL_CATEGORIES];

    for (const ev of filteredForCounts) {
      const cat = ev.category || "跨界与学术沙龙";
      if (!order.includes(cat)) order.push(cat);
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }

    const pills = [
      { key: "all", label: "全部", count: filteredForCounts.length },
      ...order
        .filter((cat) => (counts.get(cat) || 0) > 0 || CANONICAL_CATEGORIES.includes(cat))
        .map((cat) => ({ key: cat, label: cat, count: counts.get(cat) || 0 }))
    ];

    container.innerHTML = pills.map((p) => `
      <button
        type="button"
        class="category-pill ${state.category === p.key ? "is-active" : ""}"
        data-category="${escapeHtml(p.key)}"
        aria-pressed="${state.category === p.key ? "true" : "false"}"
      >
        <span>${escapeHtml(p.label)}</span>
        <span class="category-pill-count">${p.count}</span>
      </button>
    `).join("");
  }

  function renderWeekPopover() {
    const wrap = document.getElementById("week-dropdown");
    const menu = document.getElementById("week-menu");
    const trigger = document.getElementById("week-trigger");
    const triggerLabel = document.getElementById("week-trigger-label");
    if (!wrap || !menu) return;

    const showWeek = state.view === "schedule";
    wrap.hidden = !showWeek;
    if (!showWeek) return;

    const buckets = getWeekBuckets();
    const baseWithoutWeek = dataset.upcoming.filter((ev) => matchesFilters(ev, { ignoreWeek: true }));
    const activeBucket = buckets.find((b) => b.key === state.week) || buckets[0];

    if (triggerLabel) triggerLabel.textContent = activeBucket.label;
    if (trigger) trigger.classList.toggle("is-filtered", state.week !== "all");

    menu.innerHTML = buckets.map((b) => {
      const count = b.key === "all"
        ? baseWithoutWeek.length
        : baseWithoutWeek.filter((ev) => matchesWeekBucket(ev, b.key)).length;
      const selected = state.week === b.key;
      return `
        <button
          type="button"
          class="popover-option ${selected ? "is-selected" : ""}"
          role="option"
          aria-selected="${selected ? "true" : "false"}"
          data-value="${escapeHtml(b.key)}"
        >
          <span>${escapeHtml(b.label)}</span>
          <span class="popover-option-right">
            <span class="popover-option-count">${count}</span>
            <svg class="option-check" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><path d="M3.5 8.2L6.5 11.2L12.5 5.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
        </button>
      `;
    }).join("");
  }

  function syncPopoverUI(name, value) {
    if (name === "week") {
      renderWeekPopover();
      return;
    }
    const labels = name === "fee" ? FEE_LABELS : SORT_LABELS;
    const trigger = document.getElementById(`${name}-trigger`);
    const triggerLabel = document.getElementById(`${name}-trigger-label`);
    const menu = document.getElementById(`${name}-menu`);

    if (triggerLabel) triggerLabel.textContent = labels[value] || value;
    if (trigger) {
      const isFiltered = (name === "fee" && value !== "all") || (name === "sort" && value !== "smart");
      trigger.classList.toggle("is-filtered", isFiltered);
    }
    if (menu) {
      menu.querySelectorAll(".popover-option").forEach((opt) => {
        const selected = opt.dataset.value === value;
        opt.classList.toggle("is-selected", selected);
        opt.setAttribute("aria-selected", selected ? "true" : "false");
      });
    }
  }

  function closeAllPopovers() {
    document.querySelectorAll(".popover-wrap").forEach((wrap) => {
      const trigger = wrap.querySelector(".popover-trigger");
      const menu = wrap.querySelector(".popover-menu");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
      if (menu) menu.hidden = true;
    });
  }

  function renderPagination(totalItems, totalPages, startIdx, endIdx) {
    const bar = document.getElementById("pagination-bar");
    if (!bar) return;

    if (totalItems <= PAGE_SIZE || totalPages <= 1) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }

    const unit = state.view === "leads" ? "条" : state.view === "ecosystem" ? "家" : "场";
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - state.page) <= 1) {
        pages.push(p);
      } else if (pages[pages.length - 1] !== "...") {
        pages.push("...");
      }
    }

    bar.hidden = false;
    bar.innerHTML = `
      <span class="pagination-summary">第 ${startIdx + 1}–${endIdx} 条，共 ${totalItems} ${unit}</span>
      <div class="pagination-controls">
        <button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""}>上一页</button>
        ${pages.map((p) =>
          p === "..."
            ? `<span class="page-ellipsis" aria-hidden="true">…</span>`
            : `<button type="button" class="page-btn ${p === state.page ? "is-active" : ""}" data-page="${p}" ${p === state.page ? 'aria-current="page"' : ""}>${p}</button>`
        ).join("")}
        <button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? "disabled" : ""}>下一页</button>
      </div>
    `;
  }

  function getViewBaseList() {
    if (state.view === "leads") return dataset.leads;
    if (state.view === "past") return dataset.past;
    return dataset.upcoming;
  }

  function renderEventRow(ev, idx = 0) {
    const timeRange = extractTimeRange(ev.timeText);
    const dateSub = `${getWeekdayCn(ev.date)}${timeRange ? " · " + timeRange : ""}`;
    const tag = getIntentTagMeta(ev, false);

    const dDiff = diffDays(ev.date, dataset.beijingDate);
    const dayBadge = dDiff === 0
      ? `<span class="date-micro-badge date-micro-badge--today">今天</span>`
      : dDiff === 1
        ? `<span class="date-micro-badge">明天</span>`
        : "";

    const placePart = ev.venue && !ev.venue.includes("详见") && ev.venue !== ev.hubZone
      ? ev.venue
      : ev.organizer;
    const subParts = [ev.hubZone, placePart, ev.feeText !== "待确认" ? ev.feeText : ""].filter(Boolean);

    return `
      <article
        class="event-row"
        style="--stagger:${idx}"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看活动详情：${escapeHtml(ev.title)}"
      >
        <div class="event-date-col">
          <span class="event-date-num"><span>${escapeHtml(formatDotDate(ev.date))}</span>${dayBadge}</span>
          <span class="event-date-sub">${escapeHtml(dateSub)}</span>
        </div>

        <div class="event-main-col">
          <h4 class="event-title">${escapeHtml(ev.title)}</h4>
          <p class="event-subline" title="${escapeHtml(subParts.join(" · "))}">${escapeHtml(subParts.join(" · "))}</p>
        </div>

        <div class="event-right-col">
          <span class="${tag.cls}">${tag.label}</span>
          ${renderChevronSvg("row-chevron")}
        </div>
      </article>
    `;
  }

  function renderLeadCard(ev) {
    const tag = getIntentTagMeta(ev, false);
    return `
      <article
        class="lead-card"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看社媒线索：${escapeHtml(ev.title)}"
      >
        <div>
          <div class="lead-meta">
            <span>${escapeHtml(ev.hubZone)} · ${escapeHtml(ev.sourceName)}</span>
            <span class="${tag.cls}">${tag.label}</span>
          </div>
          <h4 class="lead-title" style="margin-top:10px;">${escapeHtml(ev.title)}</h4>
          <p class="lead-desc" style="margin-top:6px;">${escapeHtml(ev.recommendReason || ev.summary || ev.audienceHint)}</p>
        </div>
        <div class="lead-foot">
          <span>${escapeHtml(ev.category)}</span>
          ${renderChevronSvg("row-chevron")}
        </div>
      </article>
    `;
  }

  function renderRolePills(allCircles) {
    const rolePillsEl = document.getElementById("role-pills");
    if (!rolePillsEl) return;

    const counts = { all: allCircles.length, ecosystem: 0, peer: 0, host: 0 };
    for (const c of allCircles) {
      if (counts[c.roleType] != null) counts[c.roleType]++;
    }
    const roles = ["all", "ecosystem", "peer", "host"];
    rolePillsEl.innerHTML = roles.map((r) => `
      <button
        type="button"
        class="role-pill ${state.circleRole === r ? "is-active" : ""}"
        data-role="${r}"
        aria-pressed="${state.circleRole === r ? "true" : "false"}"
      >
        <span>${ROLE_LABELS[r]}</span>
        <span class="role-pill-count">${counts[r]}</span>
      </button>
    `).join("");
  }

  function renderCircleCard(c, idx = 0) {
    return `
      <article class="circle-card" style="--stagger:${idx}">
        <div>
          <div class="circle-top">
            <h4 class="circle-name">${escapeHtml(c.name)}</h4>
            <span class="circle-platform">${escapeHtml(ROLE_LABELS[c.roleType] || c.platform)}</span>
          </div>

          <p class="circle-collab-angle">合作切入：${escapeHtml(c.collabAngle)}</p>

          <div class="circle-facts" style="margin-top:10px;">
            <div class="circle-fact-line">
              <span class="circle-fact-key">人群</span>
              <span class="circle-fact-val" title="${escapeHtml(c.crowd)}">${escapeHtml(c.crowd)}</span>
            </div>
            <div class="circle-fact-line">
              <span class="circle-fact-key">据点</span>
              <span class="circle-fact-val" title="${escapeHtml(c.coffeeSpots)}">${escapeHtml(c.coffeeSpots)}</span>
            </div>
          </div>

          <p class="circle-desc" style="margin-top:9px;">${escapeHtml(c.desc)}</p>
        </div>

        <div class="circle-actions">
          <button type="button" class="circle-btn-copy" data-icebreaker-id="${escapeHtml(c.id)}">复制破冰话术</button>
          <a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" class="circle-btn-go">去对接 ↗</a>
        </div>
      </article>
    `;
  }

  function renderDirectory() {
    const root = document.getElementById("timeline-root");
    const metaEl = document.getElementById("results-meta");
    const resetBtn = document.getElementById("reset-filters");
    const categoryPillsEl = document.getElementById("category-pills");
    const rolePillsEl = document.getElementById("role-pills");
    const feeWrap = document.getElementById("fee-popover-wrap");
    const sortWrap = document.getElementById("sort-popover-wrap");
    if (!root) return;

    const isEcosystem = state.view === "ecosystem";
    if (categoryPillsEl) categoryPillsEl.hidden = isEcosystem;
    if (rolePillsEl) rolePillsEl.hidden = !isEcosystem;
    if (feeWrap) feeWrap.hidden = isEcosystem;
    if (sortWrap) sortWrap.hidden = isEcosystem;
    renderWeekPopover();

    const scheduleEl = document.getElementById("count-schedule");
    const leadsEl = document.getElementById("count-leads");
    const pastEl = document.getElementById("count-past");
    const ecoEl = document.getElementById("count-ecosystem");
    if (scheduleEl) scheduleEl.textContent = String(dataset.upcoming.length);
    if (leadsEl) leadsEl.textContent = String(dataset.leads.length);
    if (pastEl) pastEl.textContent = String(dataset.past.length);
    if (ecoEl) ecoEl.textContent = String(dataset.circles.length);

    if (isEcosystem) {
      const hasEcoFilter = state.circleRole !== "all" || state.query !== "";
      if (resetBtn) resetBtn.hidden = !hasEcoFilter;

      const allCircles = dataset.circles || [];
      const queryMatched = allCircles.filter((c) => {
        if (!state.query) return true;
        const q = state.query.toLowerCase();
        const hay = `${c.name} ${c.platform} ${c.crowd} ${c.coffeeSpots} ${c.collabAngle} ${c.desc}`.toLowerCase();
        return hay.includes(q);
      });

      renderRolePills(queryMatched);

      const filteredCircles = state.circleRole === "all"
        ? queryMatched
        : queryMatched.filter((c) => c.roleType === state.circleRole);

      const totalItems = filteredCircles.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
      if (state.page > totalPages) state.page = totalPages;
      if (state.page < 1) state.page = 1;
      const startIdx = (state.page - 1) * PAGE_SIZE;
      const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);

      if (metaEl) {
        const pageNote = totalItems > PAGE_SIZE ? ` · 第 ${state.page}/${totalPages} 页` : "";
        metaEl.textContent = `共 ${totalItems} 家杭州生态合作方与同频圈子${pageNote}`;
      }

      if (totalItems === 0) {
        renderPagination(0, 1, 0, 0);
        root.innerHTML = `
          <div class="empty-state">
            <h3 class="empty-title">当前筛选条件下暂无匹配的生态伙伴</h3>
            <p class="empty-desc">可以尝试切换合作角色，或清空搜索关键词。</p>
            <button type="button" class="btn-secondary" id="empty-reset-btn">重置筛选</button>
          </div>
        `;
        const btn = document.getElementById("empty-reset-btn");
        if (btn) btn.addEventListener("click", resetAllFilters);
        return;
      }

      renderPagination(totalItems, totalPages, startIdx, endIdx);
      const pageItems = filteredCircles.slice(startIdx, endIdx);
      root.innerHTML = `
        <div class="circles-grid">
          ${pageItems.map((c, i) => renderCircleCard(c, i)).join("")}
        </div>
      `;
      return;
    }

    const hasActiveFilter =
      (state.view === "schedule" && state.week !== "all") ||
      state.category !== "all" ||
      state.fee !== "all" ||
      state.sort !== "smart" ||
      state.query !== "" ||
      state.intent !== "all";
    if (resetBtn) resetBtn.hidden = !hasActiveFilter;

    renderCategoryPills();

    const baseList = getViewBaseList();
    let filtered = baseList.filter((ev) => matchesFilters(ev));

    let relaxedIntent = false;
    if (filtered.length === 0 && state.intent !== "all") {
      const relaxed = baseList.filter((ev) => matchesFilters(ev, { ignoreIntentThreshold: true }));
      if (relaxed.length > 0) {
        filtered = relaxed;
        relaxedIntent = true;
      }
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;

    const startIdx = (state.page - 1) * PAGE_SIZE;
    const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);

    if (metaEl) {
      const viewName = state.view === "schedule" ? "场正式日程" : state.view === "leads" ? "条社媒线索" : "场近期回顾";
      const intentNote = state.intent === "knowledge"
        ? " · 拓视野优先"
        : state.intent === "collab"
          ? " · 找合作优先"
          : "";
      const pageNote = totalItems > PAGE_SIZE ? ` · 第 ${state.page}/${totalPages} 页` : "";
      metaEl.textContent = `共 ${totalItems} ${viewName}${intentNote}${pageNote}${relaxedIntent ? "（已展示全部匹配项并按意图排序）" : ""}`;
    }

    if (totalItems === 0) {
      renderPagination(0, 1, 0, 0);
      root.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">当前筛选条件下暂无活动</h3>
          <p class="empty-desc">可以尝试切换活动类型、放宽费用条件，或查看「社媒线索池」。</p>
          <button type="button" class="btn-secondary" id="empty-reset-btn">重置全部筛选</button>
        </div>
      `;
      const btn = document.getElementById("empty-reset-btn");
      if (btn) btn.addEventListener("click", resetAllFilters);
      return;
    }

    renderPagination(totalItems, totalPages, startIdx, endIdx);

    if (state.view === "leads") {
      const pageItems = sortItems(filtered, "leads").slice(startIdx, endIdx);
      root.innerHTML = `
        <p class="leads-note">收录来自小红书、X、公众号及本地社群的未定档预告与招募线索，点击卡片可查看详情并前往原帖核实时间。</p>
        <div class="leads-grid">
          ${pageItems.map(renderLeadCard).join("")}
        </div>
      `;
      return;
    }

    if (state.view === "past") {
      const pageItems = sortItems(filtered, "past").slice(startIdx, endIdx);
      root.innerHTML = `
        <section class="time-group">
          <div class="time-group-head">
            <h3 class="time-group-title">近期已结束</h3>
            <span class="time-group-count">本页 ${pageItems.length} 场</span>
          </div>
          <div class="event-list">
            ${pageItems.map(renderEventRow).join("")}
          </div>
        </section>
      `;
      return;
    }

    if (state.sort === "knowledge" || state.sort === "collab" || state.sort === "overall") {
      const pageItems = sortItems(filtered, "schedule").slice(startIdx, endIdx);
      const label = state.sort === "knowledge" ? "按知识密度排序" : state.sort === "collab" ? "按合作机会排序" : "按综合评分排序";
      root.innerHTML = `
        <section class="time-group">
          <div class="time-group-head">
            <h3 class="time-group-title">${label}</h3>
            <span class="time-group-count">本页 ${pageItems.length} 场</span>
          </div>
          <div class="event-list">
            ${pageItems.map(renderEventRow).join("")}
          </div>
        </section>
      `;
      return;
    }

    // Chronological schedule: flatten grouped order, slice to strictly <= 8 items, then re-group
    const fullChronoFlat = groupChronologically(filtered).flatMap((g) => g.items);
    const pageSlice = fullChronoFlat.slice(startIdx, endIdx);
    const pageGroups = groupChronologically(pageSlice);

    root.innerHTML = pageGroups.map((g) => `
      <section class="time-group">
        <div class="time-group-head">
          <h3 class="time-group-title">
            <span>${escapeHtml(g.title)}</span>
            ${g.range ? `<span class="time-group-range">${escapeHtml(g.range)}</span>` : ""}
          </h3>
          <span class="time-group-count">${g.items.length} 场</span>
        </div>
        <div class="event-list">
          ${g.items.map((ev, i) => renderEventRow(ev, i)).join("")}
        </div>
      </section>
    `).join("");
  }

  /* ------------------------------------------------------------------------
     Apple-Style Floating Detail Sheet
     ------------------------------------------------------------------------ */
  function openDrawer(eventId) {
    const ev = dataset.byId.get(eventId);
    if (!ev) return;

    state.activeEventId = eventId;
    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("detail-drawer");
    const badgesEl = document.getElementById("drawer-badges");
    const bodyEl = document.getElementById("drawer-body");
    const footerEl = document.getElementById("drawer-footer");

    if (!backdrop || !drawer || !badgesEl || !bodyEl || !footerEl) return;

    const isLead = ev.recordType === "lead" || !parseIsoDate(ev.date);
    const timeRange = extractTimeRange(ev.timeText);
    const fullDateText = isLead
      ? "待确认（请以原文为准）"
      : `${ev.date} ${getWeekdayCn(ev.date)}${timeRange ? " · " + timeRange : ""}`;

    const tag = getIntentTagMeta(ev, true);
    badgesEl.innerHTML = `
      <span class="${tag.cls}">${tag.label}</span>
      <span>${escapeHtml(ev.hubZone)} · ${escapeHtml(ev.category)}</span>
    `;

    const kTagsHtml = (ev.knowledgeTags || []).map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")
      || `<span class="mini-chip">主题分享</span>`;
    const cTagsHtml = (ev.collabTags || []).map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")
      || `<span class="mini-chip">线下交流</span>`;

    bodyEl.innerHTML = `
      <h2 class="sheet-title" id="drawer-title">${escapeHtml(ev.title)}</h2>

      <div class="sheet-facts">
        <span class="sheet-fact-label">时间</span>
        <span class="sheet-fact-val">${escapeHtml(fullDateText)}</span>

        <span class="sheet-fact-label">地点</span>
        <span class="sheet-fact-val">${escapeHtml(ev.hubZone)} · ${escapeHtml(ev.venue)}</span>

        <span class="sheet-fact-label">主办方</span>
        <span class="sheet-fact-val">${escapeHtml(ev.organizer)}</span>

        <span class="sheet-fact-label">费用</span>
        <span class="sheet-fact-val">${escapeHtml(ev.feeText)}${ev.registrationStatus ? " · " + escapeHtml(ev.registrationStatus) : ""}</span>
      </div>

      <div>
        <h3 class="sheet-block-title">策展亮点</h3>
        <p class="sheet-highlight">${escapeHtml(ev.recommendReason)}</p>
        <p class="sheet-audience"><strong>适合谁去：</strong>${escapeHtml(ev.audienceHint)}</p>
      </div>

      <div>
        <h3 class="sheet-block-title">双维价值评估</h3>
        <div class="sheet-scores">
          <div class="score-tile">
            <div class="score-tile-top">
              <span class="score-tile-label">知识密度</span>
              <span class="score-tile-num score-tile-num--knowledge">${ev.knowledgeScore}</span>
            </div>
            <div class="score-tile-tags">${kTagsHtml}</div>
          </div>
          <div class="score-tile">
            <div class="score-tile-top">
              <span class="score-tile-label">合作机会</span>
              <span class="score-tile-num score-tile-num--collab">${ev.collabScore}</span>
            </div>
            <div class="score-tile-tags">${cTagsHtml}</div>
          </div>
        </div>
      </div>

      ${ev.summary ? `
        <div>
          <h3 class="sheet-block-title">活动简介</h3>
          <p class="sheet-summary">${escapeHtml(ev.summary)}</p>
        </div>
      ` : ""}

      <div class="sheet-source">
        <span>来源：${escapeHtml(ev.sourceName)}</span>
        <span>${ev.enrichedBy === "llm" ? "AI 核验" : "规则引擎评分"}</span>
      </div>
    `;

    footerEl.innerHTML = `
      ${ev.url ? `
        <a href="${escapeHtml(ev.url)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
          前往报名 / 原文
        </a>
      ` : ""}
      ${!isLead ? `
        <button type="button" class="btn-secondary" id="drawer-ics-btn">导出日历 (.ics)</button>
      ` : ""}
      <button type="button" class="btn-secondary" id="drawer-copy-btn">复制信息</button>
    `;

    const icsBtn = document.getElementById("drawer-ics-btn");
    if (icsBtn) icsBtn.addEventListener("click", () => downloadICS(ev));

    const copyBtn = document.getElementById("drawer-copy-btn");
    if (copyBtn) copyBtn.addEventListener("click", () => copyEventInfo(ev));

    backdrop.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
      drawer.classList.add("is-open");
      drawer.focus();
    });
    document.body.style.overflow = "hidden";
  }

  function closeDrawer() {
    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("detail-drawer");
    if (!backdrop || !drawer) return;

    state.activeEventId = null;
    backdrop.classList.remove("is-open");
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    setTimeout(() => {
      if (!state.activeEventId) backdrop.hidden = true;
    }, 260);
  }

  /* ------------------------------------------------------------------------
     Movable Monochrome + Qiantang Blue West Lake Squirrel 「小觅」 & Back-to-Top
     ------------------------------------------------------------------------ */
  function getSquirrelTips() {
    return [
      `杭州近期有 ${dataset.upcoming.length} 场线下现场，按 / 可随时搜索。`,
      `已过滤 ${dataset.filteredNoise} 场营销水会，点击活动可一键导出 .ics 日历。`,
      "拖动我可自由移动位置；点击下方「停靠」可让我安静待在原地。",
      `切换到「生态名录」标签，可直接对接 ${dataset.circles.length} 家杭州生态伙伴与同频圈子。`
    ];
  }

  function initSquirrel() {
    const actor = document.getElementById("squirrel-actor");
    const pod = document.getElementById("squirrel-pod");
    const pupilL = document.getElementById("sq-pupil-left");
    const pupilR = document.getElementById("sq-pupil-right");
    const bubble = document.getElementById("squirrel-bubble");
    const speechEl = document.getElementById("squirrel-speech");
    const modeBtn = document.getElementById("squirrel-mode-btn");
    const closeBtn = document.getElementById("squirrel-close-btn");
    if (!actor || !pod) return;

    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pad = 16;
    const getDims = () => (window.innerWidth <= 640 ? { w: 68, h: 60 } : { w: 88, h: 76 });

    const clampPos = (nx, ny) => {
      const { w, h } = getDims();
      const maxX = Math.max(pad, window.innerWidth - w - pad);
      // Keep clear of top navbar (68px) and bottom-right back-to-top button (74px)
      const maxY = Math.max(72, window.innerHeight - h - 76);
      return {
        x: Math.max(pad, Math.min(maxX, nx)),
        y: Math.max(72, Math.min(maxY, ny))
      };
    };

    const initDims = getDims();
    let pos = clampPos(window.innerWidth - initDims.w - 28, Math.min(168, window.innerHeight - initDims.h - 90));
    let target = { ...pos };
    let vx = 0;
    let roaming = !reducedMotion;
    let dragging = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let nextWaypointAt = performance.now() + 2600;

    const pickNextWaypoint = () => {
      const { w, h } = getDims();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 720) {
        return clampPos(vw - w - 16, Math.max(82, vh - h - 90 - Math.random() * 80));
      }
      const railX = vw - w - (22 + Math.random() * 44);
      const railY = 92 + Math.random() * Math.max(120, vh - h - 200);
      return clampPos(railX, railY);
    };

    const updateBubbleSide = () => {
      const onLeftHalf = pos.x < window.innerWidth * 0.44;
      actor.classList.toggle("bubble-right", onLeftHalf);
    };

    const renderTransform = (tiltDeg = 0) => {
      actor.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`;
      pod.style.transform = `rotate(${tiltDeg.toFixed(2)}deg)`;
      updateBubbleSide();
    };

    const tick = (now) => {
      if (!dragging && roaming) {
        if (now >= nextWaypointAt) {
          target = pickNextWaypoint();
          nextWaypointAt = now + 4800 + Math.random() * 3200;
        }
        const dx = target.x - pos.x;
        const dy = target.y - pos.y;
        vx = dx * 0.018;
        pos.x += vx;
        pos.y += dy * 0.018;
        const tilt = Math.max(-6, Math.min(6, vx * 1.4));
        renderTransform(tilt);
      }
      requestAnimationFrame(tick);
    };

    renderTransform(0);
    if (!reducedMotion) {
      requestAnimationFrame(tick);
    }

    if (!reducedMotion && pupilL && pupilR) {
      window.addEventListener("mousemove", (e) => {
        const { w, h } = getDims();
        const cx = pos.x + w / 2;
        const cy = pos.y + h / 2;
        const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / 280));
        const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / 240));
        const tx = (dx * 3.2).toFixed(2);
        const ty = (dy * 2.2).toFixed(2);
        pupilL.style.transform = `translate(${tx}px, ${ty}px)`;
        pupilR.style.transform = `translate(${tx}px, ${ty}px)`;
      }, { passive: true });
    }

    pod.addEventListener("pointerdown", (e) => {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragOffsetX = e.clientX - pos.x;
      dragOffsetY = e.clientY - pos.y;
      actor.classList.add("is-dragging");
      try { pod.setPointerCapture(e.pointerId); } catch {}
    });

    pod.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 5) dragMoved = true;
      const next = clampPos(e.clientX - dragOffsetX, e.clientY - dragOffsetY);
      const tilt = Math.max(-8, Math.min(8, (next.x - pos.x) * 0.55));
      pos = next;
      target = { ...pos };
      renderTransform(tilt);
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      actor.classList.remove("is-dragging");
      try { pod.releasePointerCapture(e.pointerId); } catch {}
      renderTransform(0);

      if (!dragMoved) {
        if (bubble) {
          const tips = getSquirrelTips();
          if (speechEl) speechEl.textContent = tips[squirrelTipIndex % tips.length];
          squirrelTipIndex++;
          bubble.hidden = false;
        }
      } else {
        nextWaypointAt = performance.now() + 3600;
      }
    };

    pod.addEventListener("pointerup", finishDrag);
    pod.addEventListener("pointercancel", finishDrag);

    pod.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (bubble) {
          bubble.hidden = !bubble.hidden;
          if (!bubble.hidden && speechEl) {
            const tips = getSquirrelTips();
            speechEl.textContent = tips[squirrelTipIndex % tips.length];
            squirrelTipIndex++;
          }
        }
      }
    });

    if (modeBtn) {
      modeBtn.textContent = roaming ? "停靠" : "漫游";
      modeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        roaming = !roaming;
        modeBtn.textContent = roaming ? "停靠" : "漫游";
        if (roaming) {
          nextWaypointAt = performance.now() + 400;
          showToast("小觅已开启自由漫游");
        } else {
          target = { ...pos };
          renderTransform(0);
          showToast("小觅已停靠在当前位置");
        }
      });
    }

    if (closeBtn && bubble) {
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        bubble.hidden = true;
      });
    }

    window.addEventListener("resize", () => {
      pos = clampPos(pos.x, pos.y);
      target = clampPos(target.x, target.y);
      renderTransform(0);
    });
  }

  function initBackToTop() {
    const floatBtn = document.getElementById("back-to-top");
    const footerBtn = document.getElementById("footer-top-btn");
    const scrollTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

    if (floatBtn) {
      const onScroll = () => {
        floatBtn.classList.toggle("is-visible", window.scrollY > 320);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
      floatBtn.addEventListener("click", scrollTop);
    }

    if (footerBtn) {
      footerBtn.addEventListener("click", scrollTop);
    }
  }

  /* ------------------------------------------------------------------------
     Theme & State Transitions
     ------------------------------------------------------------------------ */
  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem("hangjian-theme", t);
    } catch {
      // Ignore storage errors on restricted file:// origins
    }
    if (typeof window.__redrawHeroCanvas === "function") {
      window.__redrawHeroCanvas();
    }
  }

  function initTheme() {
    let saved = "light";
    try {
      const stored = localStorage.getItem("hangjian-theme");
      if (stored === "dark" || stored === "light") saved = stored;
    } catch {
      saved = "light";
    }
    applyTheme(saved);
  }

  function setIntent(intent) {
    const valid = INTENT_META[intent] ? intent : "all";
    state.intent = valid;
    state.page = 1;
    document.body.dataset.intent = valid;

    const seg = document.getElementById("intent-segmented");
    if (seg) seg.setAttribute("data-index", String(INTENT_META[valid].index));

    document.querySelectorAll(".segmented-btn").forEach((btn) => {
      const active = btn.dataset.intent === valid;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const descEl = document.getElementById("intent-desc");
    if (descEl) descEl.textContent = INTENT_META[valid].desc;

    renderPicks();
    renderDirectory();
  }

  function setView(view) {
    state.view = view;
    state.page = 1;
    closeAllPopovers();
    document.querySelectorAll(".view-tab").forEach((tab) => {
      const active = tab.dataset.view === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    renderDirectory();
  }

  function resetAllFilters() {
    state.week = "all";
    state.category = "all";
    state.fee = "all";
    state.query = "";
    state.sort = "smart";
    state.circleRole = "all";
    state.page = 1;

    const searchInput = document.getElementById("search-input");
    const searchClear = document.getElementById("search-clear");
    const kbd = document.getElementById("command-kbd");

    if (searchInput) searchInput.value = "";
    if (searchClear) searchClear.hidden = true;
    if (kbd) kbd.hidden = false;

    syncPopoverUI("week", "all");
    syncPopoverUI("fee", "all");
    syncPopoverUI("sort", "smart");
    closeAllPopovers();

    setIntent("all");
  }

  /* ------------------------------------------------------------------------
     Event Binding & Boot
     ------------------------------------------------------------------------ */
  function bindEvents() {
    const themeBtn = document.getElementById("theme-toggle");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme");
        applyTheme(current === "dark" ? "light" : "dark");
      });
    }

    // Top nav quick view jumps
    document.querySelectorAll(".nav-link").forEach((link) => {
      link.addEventListener("click", () => {
        const target = link.dataset.nav;
        if (target === "schedule") setView("schedule");
        else if (target === "ecosystem") setView("ecosystem");
      });
    });

    // Sliding segmented control
    document.querySelectorAll(".segmented-btn").forEach((btn) => {
      btn.addEventListener("click", () => setIntent(btn.dataset.intent || "all"));
    });

    // View tabs
    document.querySelectorAll(".view-tab").forEach((tab) => {
      tab.addEventListener("click", () => setView(tab.dataset.view || "schedule"));
    });

    // Category pills (primary filter bar — no district filtering)
    const categoryPills = document.getElementById("category-pills");
    if (categoryPills) {
      categoryPills.addEventListener("click", (e) => {
        const btn = e.target.closest(".category-pill");
        if (!btn) return;
        state.category = btn.dataset.category || "all";
        state.page = 1;
        renderDirectory();
      });
    }

    // Custom Apple/Linear Popover Menus (Fee & Sort)
    document.querySelectorAll(".popover-wrap").forEach((wrap) => {
      const name = wrap.dataset.popover;
      const trigger = wrap.querySelector(".popover-trigger");
      const menu = wrap.querySelector(".popover-menu");
      if (!name || !trigger || !menu) return;

      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = trigger.getAttribute("aria-expanded") === "true";
        closeAllPopovers();
        if (!isOpen) {
          trigger.setAttribute("aria-expanded", "true");
          menu.hidden = false;
        }
      });

      menu.addEventListener("click", (e) => {
        const opt = e.target.closest(".popover-option");
        if (!opt) return;
        const val = opt.dataset.value;
        if (name === "week") state.week = val;
        else if (name === "fee") state.fee = val;
        else if (name === "sort") state.sort = val;
        state.page = 1;
        syncPopoverUI(name, val);
        closeAllPopovers();
        renderDirectory();
      });
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".popover-wrap")) closeAllPopovers();
    });

    // Pagination bar
    const paginationBar = document.getElementById("pagination-bar");
    if (paginationBar) {
      paginationBar.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-page]");
        if (!btn || btn.disabled) return;
        const nextPage = Number(btn.dataset.page);
        if (!Number.isFinite(nextPage) || nextPage === state.page) return;
        state.page = nextPage;
        renderDirectory();
        const dirEl = document.getElementById("directory-section");
        if (dirEl) dirEl.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    const resetBtn = document.getElementById("reset-filters");
    if (resetBtn) resetBtn.addEventListener("click", resetAllFilters);

    // Command search bar
    const searchInput = document.getElementById("search-input");
    const searchClear = document.getElementById("search-clear");
    const kbd = document.getElementById("command-kbd");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.query = searchInput.value.trim();
        state.page = 1;
        const hasQ = Boolean(state.query);
        if (searchClear) searchClear.hidden = !hasQ;
        if (kbd) kbd.hidden = hasQ;
        renderDirectory();
      });
    }
    if (searchClear) {
      searchClear.addEventListener("click", () => {
        state.query = "";
        state.page = 1;
        if (searchInput) {
          searchInput.value = "";
          searchInput.focus();
        }
        searchClear.hidden = true;
        if (kbd) kbd.hidden = false;
        renderDirectory();
      });
    }

    // Card / Row clicks & keyboard activation
    const handleCardClick = (e) => {
      const card = e.target.closest("[data-event-id]");
      if (card) openDrawer(card.dataset.eventId);
    };

    const handleCardKeydown = (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest("[data-event-id]");
      if (!card || e.target.closest("button, a")) return;
      e.preventDefault();
      openDrawer(card.dataset.eventId);
    };

    const picksGrid = document.getElementById("picks-grid");
    const timelineRoot = document.getElementById("timeline-root");
    if (picksGrid) {
      picksGrid.addEventListener("click", handleCardClick);
      picksGrid.addEventListener("keydown", handleCardKeydown);
      // Apple/Linear cursor spotlight sheen on Bento cards
      picksGrid.addEventListener("mousemove", (e) => {
        const card = e.target.closest(".bento-card");
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${(e.clientX - rect.left).toFixed(1)}px`);
        card.style.setProperty("--my", `${(e.clientY - rect.top).toFixed(1)}px`);
      });
    }
    if (timelineRoot) {
      timelineRoot.addEventListener("click", (e) => {
        const iceBtn = e.target.closest("[data-icebreaker-id]");
        if (iceBtn) {
          const circle = (dataset.circles || []).find((c) => c.id === iceBtn.dataset.icebreakerId);
          if (circle) copyPlainText(circle.icebreaker, `已复制「${circle.name}」破冰话术`);
          return;
        }
        handleCardClick(e);
      });
      timelineRoot.addEventListener("keydown", handleCardKeydown);
    }

    // Role filter pills for 生态名录 tab
    const rolePillsEl = document.getElementById("role-pills");
    if (rolePillsEl) {
      rolePillsEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-role]");
        if (!btn) return;
        state.circleRole = btn.dataset.role || "all";
        state.page = 1;
        renderDirectory();
      });
    }

    // Detail sheet close
    const drawerClose = document.getElementById("drawer-close");
    const drawerBackdrop = document.getElementById("drawer-backdrop");
    if (drawerClose) drawerClose.addEventListener("click", closeDrawer);
    if (drawerBackdrop) drawerBackdrop.addEventListener("click", closeDrawer);

    // Global keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeAllPopovers();
        if (state.activeEventId) {
          closeDrawer();
        } else if (document.activeElement === searchInput && state.query) {
          state.query = "";
          state.page = 1;
          searchInput.value = "";
          if (searchClear) searchClear.hidden = true;
          if (kbd) kbd.hidden = false;
          renderDirectory();
        }
      } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (document.activeElement?.tagName || "").toLowerCase();
        if (tag !== "input" && tag !== "textarea" && tag !== "select") {
          e.preventDefault();
          searchInput?.focus();
        }
      }
    });
  }

  function hydrateHeader() {
    const navMeta = document.getElementById("nav-meta");
    const heroLive = document.getElementById("hero-live-text");
    const footerMeta = document.getElementById("footer-meta");

    if (navMeta) navMeta.textContent = `更新于 ${dataset.beijingDate}`;
    if (heroLive) {
      heroLive.textContent = `AIMEET 杭州 · ${dataset.upcoming.length} 场近期日程 · ${dataset.circles.length} 家生态名录`;
    }
    if (footerMeta) {
      footerMeta.textContent = `更新于 ${dataset.beijingDate} · 支持一键导出 .ics 日历 · 每日自动同步`;
    }
  }

  function boot() {
    initTheme();
    const raw = window.__HANGJIAN_LIVE__ || window.HANGJIAN_DATA || {};
    dataset = normalizeDataset(raw);

    hydrateHeader();
    syncPopoverUI("fee", state.fee);
    syncPopoverUI("sort", state.sort);
    bindEvents();
    setIntent("all");
    initSquirrel();
    initBackToTop();
    initHeroCanvas();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
