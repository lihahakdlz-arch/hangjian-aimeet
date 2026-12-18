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

  const ROLE_LABELS = {
    all: "全部",
    ecosystem: "生态合作方",
    peer: "同频共创人",
    host: "社区主理人"
  };

  const LEAD_KIND_LABELS = {
    all: "全部",
    dated_social: "已定档活动",
    upcoming_lead: "未定档预告",
    industry_news: "行业快讯"
  };

  const SOCIAL_CHANNELS = new Set(["x", "xiaohongshu", "wechat"]);

  const PLATFORM_ORDER = ["x", "xiaohongshu", "wechat", "media", "community"];

  const PLATFORM_LABELS = {
    x: "X",
    xiaohongshu: "小红书",
    wechat: "公众号",
    media: "科技媒体",
    community: "本地社群"
  };

  const NEWS_COLLAPSED_LIMIT = 5;
  const GITHUB_ISSUES_NEW_URL = "https://github.com/lihahakdlz-arch/hangjian-aimeet/issues/new";

  const VALID_VIEWS = new Set(["schedule", "leads", "past", "ecosystem"]);
  const VALID_WEEKS = new Set(["all", "this-week", "next-week", "week-3", "later"]);
  const VALID_FEES = new Set(["all", "免费", "收费", "待确认"]);
  const VALID_SORTS = new Set(["smart", "date", "knowledge", "collab", "overall"]);
  const VALID_ROLES = new Set(["all", "ecosystem", "peer", "host"]);
  const VALID_LEAD_KINDS = new Set(["all", "dated_social", "upcoming_lead", "industry_news"]);
  const VALID_LEAD_PLATFORMS = new Set(["all", ...PLATFORM_ORDER]);
  const KNOWN_ANCHORS = new Set(["top", "picks-section", "directory-section"]);

  const state = {
    intent: "all",        // all | knowledge | collab
    view: "schedule",     // schedule | leads | past | ecosystem
    week: "all",          // all | this-week | next-week | week-3 | later
    category: "all",
    fee: "all",
    sort: "smart",        // smart | date | knowledge | collab | overall
    query: "",
    page: 1,
    circleRole: "all",    // all | ecosystem | peer | host
    circleHub: "all",     // all | HUB_ZONES...
    leadKind: "all",      // all | upcoming_lead | industry_news
    leadPlatform: "all",  // all | x | xiaohongshu | wechat | media | community
    newsExpanded: false,
    activeEventId: null,
    activeCircleId: null
  };

  let dataset = {
    beijingDate: "",
    dataDate: "",
    todayBeijing: "",
    staleDays: 0,
    weekBuckets: [],
    generatedAt: "",
    llmEnabled: false,
    filteredNoise: 26,
    allItems: [],
    upcoming: [],
    leads: [],
    past: [],
    circles: [],
    byId: new Map(),
    circlesById: new Map()
  };

  let toastTimer = null;
  let searchDebounceTimer = null;
  let squirrelTipIndex = 0;
  let lastFocusedBeforeDrawer = null;
  let isApplyingHash = false;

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

  function safeExternalUrl(url) {
    if (!url || typeof url !== "string") return "";
    const trimmed = url.trim();
    if (!trimmed) return "";
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch {
      return "";
    }
    return "";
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
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(Date.UTC(y, mo - 1, day));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== day) {
      return null;
    }
    return d;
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
    d.setUTCDate(d.getUTCDate() + days);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatSlashDate(dateStr) {
    const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}/${m[3]}` : dateStr;
  }

  function getWeekBuckets(baseDateStr) {
    const today = baseDateStr || dataset.todayBeijing || getTodayBeijing();
    const todayDate = parseIsoDate(today) || new Date();
    const dow = todayDate.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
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

  function computeWeekBucket(dateStr, endDateStr, buckets, todayStr) {
    if (!dateStr || !parseIsoDate(dateStr)) return "";
    // Ongoing multi-day event started before today but still active
    if (todayStr && dateStr < todayStr && endDateStr && endDateStr >= todayStr) {
      return "this-week";
    }
    for (const b of buckets) {
      if (b.key === "all") continue;
      if (b.start && dateStr < b.start) continue;
      if (b.end && dateStr > b.end) continue;
      return b.key;
    }
    return "later";
  }

  function matchesWeekBucket(ev, weekKey) {
    if (!weekKey || weekKey === "all") return true;
    return ev._weekBucket === weekKey;
  }

  function formatDotDate(dateStr) {
    if (!dateStr) return "待定";
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return dateStr;
    return `${m[2]}.${m[3]}`;
  }

  function getWeekdayCn(dateStr) {
    const d = parseIsoDate(dateStr);
    return d ? WEEKDAYS_CN[d.getUTCDay()] : "";
  }

  function getWeekdayEn(dateStr) {
    const d = parseIsoDate(dateStr);
    return d ? WEEKDAYS_EN[d.getUTCDay()] : "";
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

  function getEventTimeRange(ev) {
    if (!ev || ev.timeKnown === false) return "";
    return extractTimeRange(ev.timeText);
  }

  function hasKnownTime(ev) {
    return Boolean(getEventTimeRange(ev));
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

  function inferPlatformKey(item) {
    if (item.platformKey && PLATFORM_LABELS[item.platformKey]) return item.platformKey;
    const ch = String(item.channel || "").toLowerCase();
    const sid = String(item.sourceId || "").toLowerCase();
    const sname = String(item.sourceName || "").toLowerCase();
    const url = String(item.url || "").toLowerCase();
    if (ch === "x" || sid === "x" || /x\.com|twitter\.com/.test(url) || /(^|\s)x(\s|·|$)|twitter/.test(sname)) {
      return "x";
    }
    if (ch === "xiaohongshu" || sid === "xiaohongshu" || /xiaohongshu\.com|xhslink\.com/.test(url) || sname.includes("小红书")) {
      return "xiaohongshu";
    }
    if (ch === "wechat" || sid === "wechat" || /mp\.weixin\.qq\.com/.test(url) || /公众号|微信/.test(sname)) {
      return "wechat";
    }
    if (ch === "media" || sid === "media" || /36kr|qbitai|jiqizhixin|huxiu|geekpark|ithome|kr\.com/.test(url) || /36氪|量子位|机器之心|虎嗅|极客公园|科技媒体|快讯/.test(sname)) {
      return "media";
    }
    return "community";
  }

  function inferLeadKind(item, platformKey, hasValidUpcomingDate = false) {
    if (hasValidUpcomingDate && (item.leadKind === "dated_social" || SOCIAL_CHANNELS.has(String(item.channel || "").toLowerCase()))) {
      return "dated_social";
    }
    if (item.leadKind === "dated_social" && hasValidUpcomingDate) return "dated_social";
    if (item.leadKind === "upcoming_lead" || item.leadKind === "industry_news") return item.leadKind;
    const text = `${item.title || ""} ${item.summary || ""} ${item.registrationStatus || ""}`;
    const hasEventSignal = /报名|招募|约局|见面会|沙龙|工作坊|峰会|黑客松|路演|Demo|线下局|聚会|饭局|闭门|交流局|开放麦|Workshop|Meetup|Coffee/i.test(text) || Boolean(item.isCoffeeChat);
    const hasNewsSignal = /融资|获投|估值|财报|发布|上线|开源|报告|收购|政策|落地|突破|营收|完成.*轮/.test(text);
    if (platformKey === "media" && !hasEventSignal) return "industry_news";
    if (hasNewsSignal && !hasEventSignal) return "industry_news";
    return "upcoming_lead";
  }

  function fallbackCleanTitle(rawTitle) {
    const cleaned = String(rawTitle || "")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/#[^\s#]{1,24}/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return cleaned || String(rawTitle || "").trim();
  }

  function inferTimeHint(item) {
    if (item.timeHint && String(item.timeHint).trim()) return String(item.timeHint).trim();
    const tText = String(item.timeText || "").trim();
    if (tText) return tText.slice(0, 20);
    const blob = `${item.title || ""} ${item.summary || ""}`;
    const m = blob.match(/(本周末|这周末|下周末|下周[一二三四五六日天]?|下个月|本月底|月底|近期|\d{1,2}月(?:初|中旬|底|下旬|份)?)/);
    return m ? m[1] : "时间待核实";
  }

  function inferLocationHint(item, hubZone) {
    if (item.locationHint && String(item.locationHint).trim()) return String(item.locationHint).trim();
    const venue = String(item.venue || "").trim();
    if (venue && !/详见|待定|待核实|^杭州$/.test(venue)) {
      return venue.length > 22 ? `${venue.slice(0, 21)}…` : venue;
    }
    if (hubZone && hubZone !== "其他片区") return hubZone;
    const dist = String(item.district || "").trim();
    if (dist && dist !== "杭州市区" && dist !== "杭州") return dist;
    return "杭州·地点待核实";
  }

  function formatCalendarPublishDate(publishedAt) {
    if (!publishedAt || !parseIsoDate(publishedAt)) return "近期发布";
    const m = String(publishedAt).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return "近期发布";
    const todayYear = (dataset.todayBeijing || getTodayBeijing()).slice(0, 4);
    const yearPrefix = m[1] !== todayYear ? `${m[1]}年` : "";
    return `${yearPrefix}${Number(m[2])}月${Number(m[3])}日发布`;
  }

  function formatMonthDayCn(dateStr) {
    const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${Number(m[2])}月${Number(m[3])}日` : "";
  }

  function formatSocialEventDate(ev) {
    if (!ev || !parseIsoDate(ev.date)) return "";
    const startMd = formatMonthDayCn(ev.date);
    if (ev.effectiveEndDate && ev.effectiveEndDate > ev.date) {
      const endMd = formatMonthDayCn(ev.effectiveEndDate);
      return `${startMd}–${endMd}`;
    }
    const wk = getWeekdayCn(ev.date);
    return wk ? `${startMd} ${wk}` : startMd;
  }

  function formatLeadFreshness(publishedAt) {
    return formatCalendarPublishDate(publishedAt);
  }

  function computeLeadRecencyBoost(publishedAt) {
    if (!publishedAt || !parseIsoDate(publishedAt)) return 0;
    const today = dataset.todayBeijing || getTodayBeijing();
    const diff = diffDays(today, publishedAt);
    if (diff <= 1) return 10;
    if (diff <= 3) return 7;
    if (diff <= 7) return 4;
    if (diff <= 14) return 2;
    return 0;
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
    const safeRaw = raw && typeof raw === "object" ? raw : {};
    const meta = safeRaw.meta || {};
    const totals = safeRaw.totals || meta.totals || {};
    const todayBeijing = getTodayBeijing();
    const dataDate = safeRaw.beijingDate || meta.beijingDate || "";
    const beijingDate = dataDate || todayBeijing;
    const staleDays = dataDate && parseIsoDate(dataDate) ? diffDays(todayBeijing, dataDate) : 0;
    const weekBuckets = getWeekBuckets(todayBeijing);
    const generatedAt = safeRaw.generatedAt || meta.generatedAt || "";
    const llmEnabled = Boolean(safeRaw.llmEnabled ?? meta.llmEnabled);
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
        const validStart = parseIsoDate(item.date) ? item.date : "";
        const validEnd = item.endDate && parseIsoDate(item.endDate) && (!validStart || item.endDate >= validStart)
          ? item.endDate
          : validStart;
        const channelLower = String(item.channel || "").toLowerCase();
        const isSocialChannel = SOCIAL_CHANNELS.has(channelLower);
        const isPastDated = Boolean(validStart && (validEnd || validStart) < todayBeijing);
        const isUpcomingDated = Boolean(validStart && (validEnd || validStart) >= todayBeijing);
        const isDatedSocial = isUpcomingDated && (isSocialChannel || recordType === "lead" || item.leadKind === "dated_social");
        const effectiveRecordType = isPastDated
          ? "event"
          : (isDatedSocial || !validStart || recordType === "lead" ? "lead" : "event");
        const platformKey = inferPlatformKey(item);
        const platformLabel = (item.platformLabel && String(item.platformLabel).trim()) || PLATFORM_LABELS[platformKey] || "本地社群";
        const leadKind = isDatedSocial ? "dated_social" : inferLeadKind(item, platformKey, false);
        const cleanTitle = (item.cleanTitle && String(item.cleanTitle).trim()) || fallbackCleanTitle(item.title);
        const timeHint = inferTimeHint(item);
        const locationHint = inferLocationHint(item, hubZone);
        const publishedAt = parseIsoDate(item.publishedAt) ? String(item.publishedAt).slice(0, 10) : null;

        const normalized = {
          ...item,
          id,
          recordType: effectiveRecordType,
          hubZone,
          feeType,
          feeText: item.feeText || feeType,
          category: item.category || "跨界与学术沙龙",
          organizer: item.organizer || item.sourceName || "杭州本地社群",
          venue: item.venue || `${hubZone}（详见报名页）`,
          sourceName: item.sourceName || "杭见采集",
          tags: Array.isArray(item.tags) ? item.tags : [],
          effectiveEndDate: validEnd,
          platformKey,
          platformLabel,
          leadKind,
          cleanTitle,
          timeHint,
          locationHint,
          publishedAt,
          ...scores
        };

        normalized._hay = [
          normalized.title,
          normalized.cleanTitle,
          normalized.summary,
          normalized.organizer,
          normalized.venue,
          normalized.hubZone,
          normalized.district,
          normalized.locationHint,
          normalized.timeHint,
          normalized.platformLabel,
          normalized.category,
          normalized.audienceHint,
          normalized.recommendReason,
          normalized.sourceName,
          ...(normalized.tags || []),
          ...(normalized.knowledgeTags || []),
          ...(normalized.collabTags || [])
        ].join(" ").toLowerCase();

        normalized._weekBucket = effectiveRecordType === "lead" || !validStart
          ? ""
          : computeWeekBucket(validStart, validEnd, weekBuckets, todayBeijing);

        merged.push(normalized);
      }
    };

    pushList(safeRaw.events, null);
    pushList(safeRaw.leads, "lead");

    const upcoming = [];
    const past = [];
    const leads = [];
    const byId = new Map();

    for (const ev of merged) {
      byId.set(ev.id, ev);
      const hasValidDate = Boolean(parseIsoDate(ev.date));
      const endRef = ev.effectiveEndDate || ev.date;
      if (hasValidDate && endRef < todayBeijing) {
        past.push(ev);
      } else if (ev.recordType === "lead" || !hasValidDate) {
        leads.push(ev);
      } else {
        upcoming.push(ev);
      }
    }

    const rawCircles = Array.isArray(safeRaw.circles) ? safeRaw.circles : [];
    const circlesById = new Map();

    const circles = rawCircles.map((c, idx) => {
      const roleType = ["ecosystem", "peer", "host"].includes(c.roleType) ? c.roleType : "host";
      const hubZone = c.hubZone && HUB_ZONES.includes(c.hubZone)
        ? c.hubZone
        : inferHubZone({ district: c.district, venue: c.coffeeSpots, title: c.name, organizer: c.name });
      const normalizedCircle = {
        id: c.id || `circle-${idx}`,
        name: c.name || "杭州 Builder 圈子",
        roleType,
        platform: c.platform || "线下社群",
        district: c.district || hubZone,
        hubZone,
        type: c.type || c.platform || "本地社群",
        crowd: c.crowd || c.type || "95/00后科技与创业从业者",
        vibe: c.vibe || "",
        coffeeSpots: c.coffeeSpots || c.district || "杭州市区热门咖啡馆",
        collabAngle: c.collabAngle || (
          roleType === "ecosystem"
            ? "场地资源置换 · 联合策展与生态对接"
            : roleType === "peer"
              ? "信息源互通 · 社区联名小聚与共创"
              : "线下小聚共创 · 早期项目与人脉交流"
        ),
        howToConnect: c.howToConnect || c.platform || "点击前往官方主页或社群入口对接",
        desc: c.desc || "欢迎同频的杭州 Builder 线下喝杯咖啡、交流项目与合作机会。",
        tags: Array.isArray(c.tags) ? c.tags : [],
        keyword: c.keyword || "",
        url: safeExternalUrl(c.url),
        icebreaker: c.icebreaker || `哈喽！在 AIMEET 看到「${c.name || "你们的圈子"}」，我目前也在杭州关注 AI 与生态合作，有空方便约杯咖啡认识一下吗？`
      };
      normalizedCircle._hay = [
        normalizedCircle.name,
        normalizedCircle.platform,
        normalizedCircle.district,
        normalizedCircle.hubZone,
        normalizedCircle.type,
        normalizedCircle.crowd,
        normalizedCircle.vibe,
        normalizedCircle.coffeeSpots,
        normalizedCircle.collabAngle,
        normalizedCircle.howToConnect,
        normalizedCircle.desc,
        ...(normalizedCircle.tags || [])
      ].join(" ").toLowerCase();
      circlesById.set(normalizedCircle.id, normalizedCircle);
      return normalizedCircle;
    });

    return {
      beijingDate,
      dataDate,
      todayBeijing,
      staleDays,
      weekBuckets,
      generatedAt,
      llmEnabled,
      filteredNoise,
      allItems: merged,
      upcoming,
      leads,
      past,
      circles,
      byId,
      circlesById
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
    let isHeroVisible = true;
    let isPageVisible = !document.hidden;

    function stopLoop() {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function startLoop() {
      if (reducedMotion || !isHeroVisible || !isPageVisible || rafId != null) return;
      rafId = requestAnimationFrame(loop);
    }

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
      if (!isHeroVisible || !isPageVisible || reducedMotion) {
        rafId = null;
        return;
      }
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

    if (!reducedMotion && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        const entry = entries[0];
        isHeroVisible = Boolean(entry && entry.isIntersecting);
        if (isHeroVisible) startLoop();
        else stopLoop();
      }, { threshold: 0.01 });
      observer.observe(heroEl || canvas);
    }

    document.addEventListener("visibilitychange", () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) startLoop();
      else stopLoop();
    });

    window.addEventListener("resize", resize);
    resize();
    startLoop();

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

  function matchesFilters(
    ev,
    {
      ignoreCategory = false,
      ignoreWeek = false,
      ignoreIntentThreshold = false,
      ignoreLeadKind = false,
      ignoreLeadPlatform = false
    } = {}
  ) {
    if (state.view === "leads") {
      if (!ignoreLeadKind && state.leadKind !== "all" && ev.leadKind !== state.leadKind) return false;
      if (!ignoreLeadPlatform && state.leadPlatform !== "all" && ev.platformKey !== state.leadPlatform) return false;
    } else {
      if (!ignoreWeek && state.view === "schedule" && state.week !== "all" && !matchesWeekBucket(ev, state.week)) return false;
      if (!ignoreCategory && state.category !== "all" && ev.category !== state.category) return false;
      if (state.fee !== "all" && ev.feeType !== state.fee) return false;
    }

    if (state.query) {
      const q = state.query.toLowerCase();
      if (!(ev._hay || "").includes(q)) return false;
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
      if (mode === "knowledge") {
        return b.knowledgeScore - a.knowledgeScore ||
          (view === "leads" ? (b.publishedAt || "").localeCompare(a.publishedAt || "") : 0) ||
          b.overallScore - a.overallScore;
      }
      if (mode === "collab") {
        return b.collabScore - a.collabScore ||
          (view === "leads" ? (b.publishedAt || "").localeCompare(a.publishedAt || "") : 0) ||
          b.overallScore - a.overallScore;
      }
      if (mode === "overall") {
        return b.overallScore - a.overallScore ||
          (view === "leads" ? (b.publishedAt || "").localeCompare(a.publishedAt || "") : 0);
      }
      if (mode === "date") {
        if (view === "leads") {
          return (b.publishedAt || "0000-00-00").localeCompare(a.publishedAt || "0000-00-00") || b.overallScore - a.overallScore;
        }
        if (view === "past") return (b.date || "").localeCompare(a.date || "");
        return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") || b.overallScore - a.overallScore;
      }

      if (view === "leads") {
        const rankA = getActiveScore(a) + computeLeadRecencyBoost(a.publishedAt);
        const rankB = getActiveScore(b) + computeLeadRecencyBoost(b.publishedAt);
        return rankB - rankA ||
          (b.publishedAt || "0000-00-00").localeCompare(a.publishedAt || "0000-00-00") ||
          b.overallScore - a.overallScore;
      }
      if (view === "past") return (b.date || "").localeCompare(a.date || "") || getActiveScore(b) - getActiveScore(a);
      if (state.intent !== "all") return getActiveScore(b) - getActiveScore(a) || (a.date || "").localeCompare(b.date || "");
      return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") || b.overallScore - a.overallScore;
    });

    return list;
  }

  function groupChronologically(events, weekBuckets) {
    // Unified with #week-dropdown natural calendar-week buckets (no separate 今明 group)
    const allBuckets = Array.isArray(weekBuckets) && weekBuckets.length ? weekBuckets : (dataset.weekBuckets.length ? dataset.weekBuckets : getWeekBuckets());
    const weekDefs = allBuckets.filter((b) => b.key !== "all");
    const groupByKey = new Map();
    const groups = weekDefs.map((b) => {
      const g = {
        key: b.key,
        title: b.title,
        range: b.range,
        items: []
      };
      groupByKey.set(b.key, g);
      return g;
    });

    for (const ev of events) {
      const group = groupByKey.get(ev._weekBucket) || groupByKey.get("later");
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

    const today = dataset.todayBeijing || getTodayBeijing();
    const scored = pool.map((ev) => {
      const d = diffDays(ev.date, today);
      const isOngoing = ev.date && ev.date < today && (ev.effectiveEndDate || ev.date) >= today;
      const proximityBoost = (isOngoing || (d >= 0 && d <= 14)) ? 8 : d >= 0 && d <= 30 ? 3 : 0;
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

  function utf8ByteLength(str) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str).length;
    }
    return unescape(encodeURIComponent(str)).length;
  }

  function foldIcsLine(line) {
    const str = String(line || "");
    if (utf8ByteLength(str) <= 75) return str;
    const chunks = [];
    let current = "";
    let currentBytes = 0;
    let limit = 75;
    for (const ch of str) {
      const chBytes = utf8ByteLength(ch);
      if (currentBytes + chBytes > limit && current.length > 0) {
        chunks.push(current);
        current = " " + ch;
        currentBytes = 1 + chBytes;
        limit = 75;
      } else {
        current += ch;
        currentBytes += chBytes;
      }
    }
    if (current) chunks.push(current);
    return chunks.join("\r\n");
  }

  function formatIcsDateOnly(dateStr) {
    return String(dateStr || "").replace(/-/g, "");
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
    if (!matches || matches.length === 0) return null;
    const [sh, sm] = matches[0].split(":").map(Number);
    if (matches.length >= 2) {
      const [eh, em] = matches[1].split(":").map(Number);
      if ((eh > sh || (eh === sh && em > sm)) && !(sh === 0 && sm === 0 && eh === 23 && em === 59)) {
        return { sh, sm, eh, em };
      }
    }
    if (sh === 0 && sm === 0) return null;
    return { sh, sm, eh: Math.min(sh + 2, 23), em: sm };
  }

  function downloadICS(ev) {
    if (!ev || !parseIsoDate(ev.date)) {
      showToast("该线索暂无确定日期，请点击原文核实时间");
      return;
    }

    const endIso = ev.effectiveEndDate && parseIsoDate(ev.effectiveEndDate) ? ev.effectiveEndDate : ev.date;
    const knownTime = hasKnownTime(ev);
    const parsedTimes = knownTime ? parseStartEndTimes(ev.timeText) : null;
    const dtStamp = formatUtcStamp(new Date());
    const uid = `${ev.id.replace(/[^a-zA-Z0-9_-]/g, "")}@aimeet.local`;
    const safeUrl = safeExternalUrl(ev.url);

    const descParts = [
      ev.recommendReason ? `编辑精选：${ev.recommendReason}` : "",
      ev.audienceHint ? `适合谁去：${ev.audienceHint}` : "",
      `知识密度 ${ev.knowledgeScore} · 合作机会 ${ev.collabScore}`,
      ev.organizer ? `主办方：${ev.organizer}` : "",
      !parsedTimes ? "提示：具体开场时间待定，请以报名原文为准。" : "",
      safeUrl ? `报名/原文：${safeUrl}` : ""
    ].filter(Boolean);

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//AIMEET//Hangzhou Events//ZH",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH"
    ];

    if (parsedTimes) {
      lines.push(
        "BEGIN:VTIMEZONE",
        "TZID:Asia/Shanghai",
        "BEGIN:STANDARD",
        "DTSTART:19700101T000000",
        "TZOFFSETFROM:+0800",
        "TZOFFSETTO:+0800",
        "TZNAME:CST",
        "END:STANDARD",
        "END:VTIMEZONE"
      );
    }

    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`
    );

    if (parsedTimes) {
      const dtStart = formatIcsLocalDateTime(ev.date, parsedTimes.sh, parsedTimes.sm);
      const dtEnd = formatIcsLocalDateTime(endIso, parsedTimes.eh, parsedTimes.em);
      lines.push(
        `DTSTART;TZID=Asia/Shanghai:${dtStart}`,
        `DTEND;TZID=Asia/Shanghai:${dtEnd}`
      );
    } else {
      const nextDayIso = addDaysIso(endIso, 1);
      lines.push(
        `DTSTART;VALUE=DATE:${formatIcsDateOnly(ev.date)}`,
        `DTEND;VALUE=DATE:${formatIcsDateOnly(nextDayIso)}`
      );
    }

    lines.push(
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `LOCATION:${escapeIcsText(`${ev.hubZone} · ${ev.venue}`)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`
    );
    if (safeUrl) lines.push(`URL:${safeUrl}`);
    lines.push("END:VEVENT", "END:VCALENDAR");

    const foldedContent = lines.filter(Boolean).map(foldIcsLine).join("\r\n");
    const blob = new Blob([foldedContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = ev.title.replace(/[\\/:*?"<>|]/g, "").slice(0, 32) || "aimeet-event";
    a.href = url;
    a.download = `AIMEET-${ev.date}-${safeName}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(parsedTimes ? "已导出 .ics 日历文件" : "已导出全天 .ics 日历文件（具体时间待定）");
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
    const timeRange = getEventTimeRange(ev);
    const timeDisplay = ev.timeKnown === false ? "时间待定" : timeRange;
    const dateRangeStr = ev.date && ev.effectiveEndDate && ev.effectiveEndDate > ev.date
      ? `${ev.date} 至 ${ev.effectiveEndDate}`
      : ev.date;
    const safeUrl = safeExternalUrl(ev.url);
    const lines = [
      `【AIMEET】${ev.title}`,
      ev.date ? `时间：${dateRangeStr} ${getWeekdayCn(ev.date)} ${timeDisplay}`.trim() : "时间：待确认（社媒线索）",
      `地点：${ev.hubZone} · ${ev.venue}`,
      `主办：${ev.organizer} | 费用：${ev.feeText}`,
      ev.audienceHint ? `适合：${ev.audienceHint}` : "",
      safeUrl ? `链接：${safeUrl}` : ""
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

  function renderWeekPopover(weekBuckets) {
    const wrap = document.getElementById("week-dropdown");
    const menu = document.getElementById("week-menu");
    const trigger = document.getElementById("week-trigger");
    const triggerLabel = document.getElementById("week-trigger-label");
    if (!wrap || !menu) return;

    const showWeek = state.view === "schedule";
    wrap.hidden = !showWeek;
    if (!showWeek) return;

    const buckets = Array.isArray(weekBuckets) && weekBuckets.length
      ? weekBuckets
      : (dataset.weekBuckets.length ? dataset.weekBuckets : getWeekBuckets());
    const baseWithoutWeek = dataset.upcoming.filter((ev) => matchesFilters(ev, { ignoreWeek: true }));
    const bucketCounts = new Map();
    for (const ev of baseWithoutWeek) {
      const k = ev._weekBucket || "later";
      bucketCounts.set(k, (bucketCounts.get(k) || 0) + 1);
    }
    const activeBucket = buckets.find((b) => b.key === state.week) || buckets[0];

    if (triggerLabel) triggerLabel.textContent = activeBucket.label;
    if (trigger) trigger.classList.toggle("is-filtered", state.week !== "all");

    menu.innerHTML = buckets.map((b) => {
      const count = b.key === "all"
        ? baseWithoutWeek.length
        : (bucketCounts.get(b.key) || 0);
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

  function getSortLabel(value) {
    if (value === "date" && state.view === "leads") return "按最新发布";
    return SORT_LABELS[value] || value;
  }

  function syncSortLabelsForView() {
    const sortMenu = document.getElementById("sort-menu");
    if (sortMenu) {
      const dateOpt = sortMenu.querySelector('.popover-option[data-value="date"] > span');
      if (dateOpt) dateOpt.textContent = state.view === "leads" ? "按最新发布" : "按日期先后";
    }
    const triggerLabel = document.getElementById("sort-trigger-label");
    if (triggerLabel) triggerLabel.textContent = getSortLabel(state.sort);
  }

  function syncPopoverUI(name, value) {
    if (name === "week") {
      renderWeekPopover();
      return;
    }
    const trigger = document.getElementById(`${name}-trigger`);
    const triggerLabel = document.getElementById(`${name}-trigger-label`);
    const menu = document.getElementById(`${name}-menu`);

    if (triggerLabel) {
      triggerLabel.textContent = name === "fee" ? (FEE_LABELS[value] || value) : getSortLabel(value);
    }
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

  function renderEmptyState(title, desc, buttonText) {
    return `
      <div class="empty-state">
        <h3 class="empty-title">${escapeHtml(title)}</h3>
        <p class="empty-desc">${escapeHtml(desc)}</p>
        <button type="button" class="btn-secondary" data-action="reset-filters">${escapeHtml(buttonText)}</button>
      </div>
    `;
  }

  function renderEventRow(ev, idx = 0, { isPast = false } = {}) {
    const timeRange = getEventTimeRange(ev);
    const timePart = ev.timeKnown === false ? "时间待定" : timeRange;
    const dateSub = `${getWeekdayCn(ev.date)}${timePart ? " · " + timePart : ""}`;
    const tag = getIntentTagMeta(ev, false);

    const today = dataset.todayBeijing || getTodayBeijing();
    const isPastRow = isPast || Boolean(parseIsoDate(ev.date) && (ev.effectiveEndDate || ev.date) < today);
    const dDiff = diffDays(ev.date, today);
    const isOngoing = !isPastRow && Boolean(ev.date && ev.date < today && (ev.effectiveEndDate || ev.date) >= today);
    const dayBadge = isPastRow
      ? `<span class="date-micro-badge date-micro-badge--past">已结束</span>`
      : isOngoing
        ? `<span class="date-micro-badge date-micro-badge--today">进行中</span>`
        : dDiff === 0
          ? `<span class="date-micro-badge date-micro-badge--today">今天</span>`
          : dDiff === 1
            ? `<span class="date-micro-badge">明天</span>`
            : "";

    const dateLabel = ev.effectiveEndDate && ev.effectiveEndDate > ev.date
      ? `${formatDotDate(ev.date)}–${formatDotDate(ev.effectiveEndDate)}`
      : formatDotDate(ev.date);

    const placePart = ev.venue && !ev.venue.includes("详见") && ev.venue !== ev.hubZone
      ? ev.venue
      : ev.organizer;
    const subParts = [ev.hubZone, placePart, !isPastRow && ev.feeText !== "待确认" ? ev.feeText : ""].filter(Boolean);

    return `
      <article
        class="event-row${isPastRow ? " event-row--past" : ""}"
        style="--stagger:${idx}"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看活动详情：${escapeHtml(ev.title)}"
      >
        <div class="event-date-col">
          <span class="event-date-num"><span>${escapeHtml(dateLabel)}</span>${dayBadge}</span>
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

  function renderPlatformBadge(ev, compact = false) {
    const key = PLATFORM_LABELS[ev.platformKey] ? ev.platformKey : "community";
    const label = ev.platformLabel || PLATFORM_LABELS[key] || "本地社群";
    return `
      <span class="platform-badge platform-badge--${escapeHtml(key)}${compact ? " platform-badge--compact" : ""}">
        <span class="platform-dot platform-dot--${escapeHtml(key)}" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  function renderClockSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.8" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8V8.2L10.3 9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderPinSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><path d="M8 13.8S12.5 9.8 12.5 6.4a4.5 4.5 0 1 0-9 0C3.5 9.8 8 13.8 8 13.8Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.4" r="1.4" fill="currentColor"/></svg>`;
  }

  function renderLeadsFilterBar() {
    const kindContainer = document.getElementById("lead-kind-pills");
    const platContainer = document.getElementById("lead-platform-pills");
    if (!kindContainer || !platContainer) return;

    const kindPool = dataset.leads.filter((ev) => matchesFilters(ev, { ignoreLeadKind: true }));
    const kindCounts = { all: kindPool.length, dated_social: 0, upcoming_lead: 0, industry_news: 0 };
    for (const ev of kindPool) {
      if (kindCounts[ev.leadKind] != null) kindCounts[ev.leadKind]++;
    }

    const kindOrder = ["all", "dated_social", "upcoming_lead", "industry_news"];
    kindContainer.innerHTML = kindOrder.map((k) => `
      <button
        type="button"
        class="lead-filter-pill lead-filter-pill--kind ${state.leadKind === k ? "is-active" : ""}"
        data-lead-kind="${escapeHtml(k)}"
        aria-pressed="${state.leadKind === k ? "true" : "false"}"
      >
        <span>${escapeHtml(LEAD_KIND_LABELS[k])}</span>
        <span class="lead-filter-count">${kindCounts[k]}</span>
      </button>
    `).join("");

    const platPool = dataset.leads.filter((ev) => matchesFilters(ev, { ignoreLeadPlatform: true }));
    const platCounts = new Map();
    for (const ev of platPool) {
      const k = PLATFORM_LABELS[ev.platformKey] ? ev.platformKey : "community";
      platCounts.set(k, (platCounts.get(k) || 0) + 1);
    }

    const dynamicPlatforms = PLATFORM_ORDER.filter((k) => (platCounts.get(k) || 0) > 0 || state.leadPlatform === k);
    const platPills = [
      `<button
        type="button"
        class="lead-filter-pill lead-filter-pill--platform ${state.leadPlatform === "all" ? "is-active" : ""}"
        data-lead-platform="all"
        aria-pressed="${state.leadPlatform === "all" ? "true" : "false"}"
      >
        <span>全部渠道</span>
        <span class="lead-filter-count">${platPool.length}</span>
      </button>`,
      ...dynamicPlatforms.map((k) => `
        <button
          type="button"
          class="lead-filter-pill lead-filter-pill--platform ${state.leadPlatform === k ? "is-active" : ""}"
          data-lead-platform="${escapeHtml(k)}"
          aria-pressed="${state.leadPlatform === k ? "true" : "false"}"
        >
          <span class="platform-dot platform-dot--${escapeHtml(k)}" aria-hidden="true"></span>
          <span>${escapeHtml(PLATFORM_LABELS[k])}</span>
          <span class="lead-filter-count">${platCounts.get(k) || 0}</span>
        </button>
      `)
    ];
    platContainer.innerHTML = platPills.join("");
  }

  function renderLeadCard(ev, idx = 0) {
    const tag = getIntentTagMeta(ev, false);
    const isDated = ev.leadKind === "dated_social" && Boolean(parseIsoDate(ev.date));
    const headline = ev.cleanTitle || ev.title;
    const summaryText = ev.recommendReason || ev.summary || ev.audienceHint || "";
    const safeUrl = safeExternalUrl(ev.url);

    let headerMetaHtml = "";
    let timeChipText = "";
    let locChipText = "";

    if (isDated) {
      const today = dataset.todayBeijing || getTodayBeijing();
      const dDiff = diffDays(ev.date, today);
      const isOngoing = Boolean(ev.date < today && (ev.effectiveEndDate || ev.date) >= today);
      const dayBadge = isOngoing
        ? `<span class="date-micro-badge date-micro-badge--today">进行中</span>`
        : dDiff === 0
          ? `<span class="date-micro-badge date-micro-badge--today">今天</span>`
          : dDiff === 1
            ? `<span class="date-micro-badge">明天</span>`
            : "";
      const eventDateLabel = formatSocialEventDate(ev);
      const timeRange = getEventTimeRange(ev);
      headerMetaHtml = `<span class="lead-event-date-pill">${escapeHtml(eventDateLabel)}</span>${dayBadge}`;
      timeChipText = timeRange ? `${formatMonthDayCn(ev.date)} ${timeRange}` : eventDateLabel;
      locChipText = ev.venue && !/详见|待定|待核实|^杭州$/.test(ev.venue)
        ? (ev.venue.length > 22 ? `${ev.venue.slice(0, 21)}…` : ev.venue)
        : (ev.locationHint || ev.hubZone || "杭州");
    } else {
      const publishLabel = formatCalendarPublishDate(ev.publishedAt);
      headerMetaHtml = `<span class="lead-freshness">${escapeHtml(publishLabel)}</span>`;
      timeChipText = (!ev.timeHint || ev.timeHint === "时间待核实") ? "活动日期待定" : ev.timeHint;
      locChipText = ev.locationHint || "杭州·地点待核实";
    }

    return `
      <article
        class="lead-card${isDated ? " lead-card--dated" : ""}"
        style="--stagger:${idx}"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看社媒线索：${escapeHtml(headline)}"
      >
        <div class="lead-card-head">
          <div class="lead-source-group">
            ${renderPlatformBadge(ev, false)}
            ${headerMetaHtml}
          </div>
          <span class="${tag.cls}">${tag.label}</span>
        </div>

        <div class="lead-card-body">
          <h4 class="lead-title">${escapeHtml(headline)}</h4>
          ${summaryText ? `<p class="lead-desc">${escapeHtml(summaryText)}</p>` : ""}
          <div class="lead-clues">
            <span class="lead-clue-chip" title="${escapeHtml(timeChipText)}">
              ${renderClockSvg()}
              <span>${escapeHtml(timeChipText)}</span>
            </span>
            <span class="lead-clue-chip" title="${escapeHtml(locChipText)}">
              ${renderPinSvg()}
              <span>${escapeHtml(locChipText)}</span>
            </span>
          </div>
        </div>

        <div class="lead-foot">
          <span class="lead-category">${escapeHtml(ev.category)}</span>
          <div class="lead-foot-actions">
            ${safeUrl ? `
              <a
                href="${escapeHtml(safeUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="lead-ext-link"
                data-stop-card="true"
                aria-label="直达原帖：${escapeHtml(headline)}"
              >直达原帖 ↗</a>
            ` : ""}
            ${renderChevronSvg("row-chevron")}
          </div>
        </div>
      </article>
    `;
  }

  function renderNewsRow(ev) {
    const publishLabel = formatCalendarPublishDate(ev.publishedAt);
    const headline = ev.cleanTitle || ev.title;
    const loc = ev.locationHint && ev.locationHint !== "杭州·地点待核实"
      ? ev.locationHint
      : (ev.hubZone && ev.hubZone !== "其他片区" ? ev.hubZone : "杭州");
    const safeUrl = safeExternalUrl(ev.url);

    return `
      <article
        class="news-row"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看行业快讯：${escapeHtml(headline)}"
      >
        <div class="news-row-left">
          ${renderPlatformBadge(ev, true)}
          <span class="lead-freshness">${escapeHtml(publishLabel)}</span>
        </div>
        <div class="news-row-main">
          <h4 class="news-row-title" title="${escapeHtml(headline)}">${escapeHtml(headline)}</h4>
          <span class="news-row-loc">${escapeHtml(loc)}</span>
        </div>
        <div class="news-row-right">
          ${safeUrl ? `
            <a
              href="${escapeHtml(safeUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="news-ext-link"
              data-stop-card="true"
              aria-label="打开原帖：${escapeHtml(headline)}"
            >原帖 ↗</a>
          ` : ""}
          ${renderChevronSvg("row-chevron")}
        </div>
      </article>
    `;
  }

  function buildLeadSearchUrl(ev) {
    const headline = ev.cleanTitle || ev.title || "";
    const q = `${headline} 杭州 活动 时间 地点 报名`;
    return `https://www.bing.com/search?q=${encodeURIComponent(q)}`;
  }

  function buildLeadPromoteIssueUrl(ev) {
    const headline = ev.cleanTitle || ev.title || "杭州活动线索";
    const safeUrl = safeExternalUrl(ev.url);
    const loc = ev.locationHint || ev.venue || "杭州";
    const summarySnippet = String(ev.summary || ev.recommendReason || "").replace(/\s+/g, " ").trim().slice(0, 180);
    const issueTitle = `[投喂] ${headline}`;
    const issueBody = [
      `链接: ${safeUrl || "（请补充活动原帖或报名链接）"}`,
      `标题: ${headline}`,
      `日期: `,
      `地点: ${loc}`,
      `费用: ${ev.feeText || "待确认"}`,
      `简介: ${summarySnippet}`
    ].join("\n");

    const params = new URLSearchParams({
      labels: "ingest-event",
      title: issueTitle,
      body: issueBody
    });
    return `${GITHUB_ISSUES_NEW_URL}?${params.toString()}`;
  }

  function renderUsersSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><circle cx="6.2" cy="5.5" r="2.2" stroke="currentColor" stroke-width="1.35"/><path d="M2.5 12.6c.4-2 1.8-3 3.7-3s3.3 1 3.7 3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><circle cx="11.2" cy="6.2" r="1.7" stroke="currentColor" stroke-width="1.3"/><path d="M10.8 9.9c1.3.2 2.3 1 2.7 2.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  }

  function renderRoleBadge(roleType) {
    const key = ["ecosystem", "peer", "host"].includes(roleType) ? roleType : "host";
    const label = ROLE_LABELS[key] || "社区主理人";
    return `
      <span class="role-badge role-badge--${key}">
        <span class="role-dot role-dot--${key}" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  function formatLeadSourceDisplay(ev) {
    const plat = String(ev.platformLabel || "").trim();
    let src = String(ev.sourceName || "").trim();
    if (plat && src) {
      const escaped = plat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      src = src
        .replace(new RegExp(`[（(]\\s*${escaped}\\s*[)）]`, "gi"), "")
        .replace(new RegExp(`^${escaped}\\s*[·•\\-|/：:]\\s*`, "i"), "")
        .trim();
    }
    if (!src || src.toLowerCase() === plat.toLowerCase()) return plat || "本地社群";
    return plat ? `${plat} · ${src}` : src;
  }

  function buildPastRecapSearchUrl(ev) {
    const q = `${ev.title || ""} 杭州 复盘 回顾 总结`;
    return `https://www.bing.com/search?q=${encodeURIComponent(q)}`;
  }

  function copyPastEventOrganizerInfo(ev) {
    const safeUrl = safeExternalUrl(ev.url);
    const lines = [
      `【AIMEET 近期回顾】${ev.title}`,
      ev.date ? `举办日期：${ev.date}` : "",
      `主办方：${ev.organizer}`,
      `地点：${ev.hubZone} · ${ev.venue}`,
      ev.recommendReason ? `亮点：${ev.recommendReason}` : "",
      safeUrl ? `原文：${safeUrl}` : ""
    ].filter(Boolean).join("\n");
    copyPlainText(lines, "已复制活动与主办方信息");
  }

  function renderEcosystemFilterBar(queryMatched) {
    const rolePillsEl = document.getElementById("role-pills");
    const hubPillsEl = document.getElementById("hub-pills");
    if (!rolePillsEl || !hubPillsEl) return;

    const rolePool = state.circleHub === "all"
      ? queryMatched
      : queryMatched.filter((c) => c.hubZone === state.circleHub);
    const roleCounts = { all: rolePool.length, ecosystem: 0, peer: 0, host: 0 };
    for (const c of rolePool) {
      if (roleCounts[c.roleType] != null) roleCounts[c.roleType]++;
    }
    const roles = ["all", "ecosystem", "peer", "host"];
    rolePillsEl.innerHTML = roles.map((r) => `
      <button
        type="button"
        class="lead-filter-pill lead-filter-pill--kind ${state.circleRole === r ? "is-active" : ""}"
        data-role="${r}"
        aria-pressed="${state.circleRole === r ? "true" : "false"}"
      >
        ${r !== "all" ? `<span class="role-dot role-dot--${r}" aria-hidden="true"></span>` : ""}
        <span>${ROLE_LABELS[r]}</span>
        <span class="lead-filter-count">${roleCounts[r]}</span>
      </button>
    `).join("");

    const hubPool = state.circleRole === "all"
      ? queryMatched
      : queryMatched.filter((c) => c.roleType === state.circleRole);
    const hubCounts = new Map();
    for (const c of hubPool) {
      const h = c.hubZone || "其他片区";
      hubCounts.set(h, (hubCounts.get(h) || 0) + 1);
    }
    const dynamicHubs = HUB_ZONES.filter((h) => (hubCounts.get(h) || 0) > 0 || state.circleHub === h);
    hubPillsEl.innerHTML = [
      `<button
        type="button"
        class="lead-filter-pill lead-filter-pill--platform ${state.circleHub === "all" ? "is-active" : ""}"
        data-hub="all"
        aria-pressed="${state.circleHub === "all" ? "true" : "false"}"
      >
        <span>全部片区</span>
        <span class="lead-filter-count">${hubPool.length}</span>
      </button>`,
      ...dynamicHubs.map((h) => `
        <button
          type="button"
          class="lead-filter-pill lead-filter-pill--platform ${state.circleHub === h ? "is-active" : ""}"
          data-hub="${escapeHtml(h)}"
          aria-pressed="${state.circleHub === h ? "true" : "false"}"
        >
          <span>${escapeHtml(h)}</span>
          <span class="lead-filter-count">${hubCounts.get(h) || 0}</span>
        </button>
      `)
    ].join("");
  }

  function renderCircleCard(c, idx = 0) {
    const safeUrl = safeExternalUrl(c.url);
    const hubMeta = c.district && c.district !== c.hubZone ? `${c.hubZone} · ${c.district}` : c.hubZone;
    return `
      <article
        class="circle-card"
        style="--stagger:${idx}"
        data-circle-id="${escapeHtml(c.id)}"
        tabindex="0"
        role="button"
        aria-label="查看生态伙伴详情：${escapeHtml(c.name)}"
      >
        <div class="circle-card-head">
          ${renderRoleBadge(c.roleType)}
          <span class="circle-hub-meta" title="${escapeHtml(hubMeta)}">${escapeHtml(c.hubZone)}</span>
        </div>

        <div class="circle-card-body">
          <h4 class="circle-name">${escapeHtml(c.name)}</h4>
          <p class="circle-collab-desc" title="${escapeHtml(c.collabAngle)}">${escapeHtml(c.collabAngle)}</p>
          <div class="lead-clues">
            <span class="lead-clue-chip" title="人群：${escapeHtml(c.crowd)}">
              ${renderUsersSvg()}
              <span>${escapeHtml(c.crowd)}</span>
            </span>
            <span class="lead-clue-chip" title="据点：${escapeHtml(c.coffeeSpots)}">
              ${renderPinSvg()}
              <span>${escapeHtml(c.coffeeSpots)}</span>
            </span>
          </div>
        </div>

        <div class="circle-foot">
          <span class="circle-type-label" title="${escapeHtml(c.type || c.platform)}">${escapeHtml(c.type || c.platform)}</span>
          <div class="circle-foot-actions">
            <button type="button" class="circle-mini-btn" data-icebreaker-id="${escapeHtml(c.id)}" data-stop-card="true">复制破冰话术</button>
            ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="circle-mini-go" data-stop-card="true">去对接 ↗</a>` : ""}
            ${renderChevronSvg("row-chevron")}
          </div>
        </div>
      </article>
    `;
  }

  function renderDirectory() {
    const root = document.getElementById("timeline-root");
    const metaEl = document.getElementById("results-meta");
    const resetBtn = document.getElementById("reset-filters");
    const categoryPillsEl = document.getElementById("category-pills");
    const leadsFilterBarEl = document.getElementById("leads-filter-bar");
    const ecosystemFilterBarEl = document.getElementById("ecosystem-filter-bar");
    const feeWrap = document.getElementById("fee-popover-wrap");
    const sortWrap = document.getElementById("sort-popover-wrap");
    if (!root) return;

    const weekBuckets = dataset.weekBuckets.length ? dataset.weekBuckets : getWeekBuckets();
    const isEcosystem = state.view === "ecosystem";
    const isLeads = state.view === "leads";
    if (categoryPillsEl) categoryPillsEl.hidden = isEcosystem || isLeads;
    if (leadsFilterBarEl) leadsFilterBarEl.hidden = !isLeads;
    if (ecosystemFilterBarEl) ecosystemFilterBarEl.hidden = !isEcosystem;
    if (feeWrap) feeWrap.hidden = isEcosystem || isLeads;
    if (sortWrap) sortWrap.hidden = isEcosystem;
    syncSortLabelsForView();
    renderWeekPopover(weekBuckets);

    const scheduleEl = document.getElementById("count-schedule");
    const leadsEl = document.getElementById("count-leads");
    const pastEl = document.getElementById("count-past");
    const ecoEl = document.getElementById("count-ecosystem");
    if (scheduleEl) scheduleEl.textContent = String(dataset.upcoming.length);
    if (leadsEl) leadsEl.textContent = String(dataset.leads.length);
    if (pastEl) pastEl.textContent = String(dataset.past.length);
    if (ecoEl) ecoEl.textContent = String(dataset.circles.length);

    if (isEcosystem) {
      const hasEcoFilter = state.circleRole !== "all" || state.circleHub !== "all" || state.query !== "";
      if (resetBtn) resetBtn.hidden = !hasEcoFilter;

      const allCircles = dataset.circles || [];
      const q = state.query.toLowerCase();
      const queryMatched = q
        ? allCircles.filter((c) => (c._hay || "").includes(q))
        : allCircles;

      renderEcosystemFilterBar(queryMatched);

      const filteredCircles = queryMatched.filter((c) => {
        if (state.circleRole !== "all" && c.roleType !== state.circleRole) return false;
        if (state.circleHub !== "all" && c.hubZone !== state.circleHub) return false;
        return true;
      });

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
        root.innerHTML = renderEmptyState(
          "当前筛选条件下暂无匹配的生态伙伴",
          "可以尝试切换合作角色、所在片区，或清空搜索关键词。",
          "重置筛选"
        );
        return;
      }

      renderPagination(totalItems, totalPages, startIdx, endIdx);
      const pageItems = filteredCircles.slice(startIdx, endIdx);
      root.innerHTML = `
        <section class="leads-tier" aria-label="杭州生态合作方与同频圈子">
          <div class="leads-tier-head">
            <div class="leads-tier-title-wrap">
              <h3 class="leads-tier-title">杭州生态合作方与同频圈子</h3>
              <span class="leads-tier-sub">点击卡片查看完整圈子氛围、对接方式与破冰话术</span>
            </div>
            <span class="leads-tier-count">${totalItems} 家</span>
          </div>
          <div class="circles-grid">
            ${pageItems.map((c, i) => renderCircleCard(c, i)).join("")}
          </div>
        </section>
      `;
      return;
    }

    const hasActiveFilter = isLeads
      ? (
        state.leadKind !== "all" ||
        state.leadPlatform !== "all" ||
        state.sort !== "smart" ||
        state.query !== "" ||
        state.intent !== "all"
      )
      : (
        (state.view === "schedule" && state.week !== "all") ||
        state.category !== "all" ||
        state.fee !== "all" ||
        state.sort !== "smart" ||
        state.query !== "" ||
        state.intent !== "all"
      );
    if (resetBtn) resetBtn.hidden = !hasActiveFilter;

    if (isLeads) {
      renderLeadsFilterBar();
    } else {
      renderCategoryPills();
    }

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

    const intentLabel = state.intent === "knowledge" ? "拓视野" : "找合作";
    const intentNote = state.intent === "knowledge"
      ? " · 拓视野优先"
      : state.intent === "collab"
        ? " · 找合作优先"
        : "";
    const relaxBannerHtml = relaxedIntent
      ? `
        <div class="relax-notice" role="status">
          <span>当前「${intentLabel}」严格筛选下暂无匹配内容，已自动放宽条件并按「${intentLabel}」优先级为您排序。</span>
          <button type="button" class="relax-notice-btn" data-action="reset-intent">切回全部意图</button>
        </div>
      `
      : "";

    if (isLeads) {
      const totalItems = filtered.length;
      const datedSocialRaw = filtered.filter((ev) => ev.leadKind === "dated_social");
      const datedSocialLeads = (state.sort === "knowledge" || state.sort === "collab" || state.sort === "overall")
        ? sortItems(datedSocialRaw, "leads")
        : datedSocialRaw.slice().sort((a, b) =>
            (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") || b.overallScore - a.overallScore
          );
      const upcomingLeads = sortItems(
        filtered.filter((ev) => ev.leadKind === "upcoming_lead"),
        "leads"
      );
      const newsLeads = sortItems(
        filtered.filter((ev) => ev.leadKind === "industry_news"),
        "leads"
      );

      renderPagination(0, 1, 0, 0);

      if (metaEl) {
        if (state.leadKind === "dated_social") {
          metaEl.textContent = `共 ${totalItems} 条已定档社媒活动${intentNote}`;
        } else if (state.leadKind === "upcoming_lead") {
          metaEl.textContent = `共 ${totalItems} 条未定档预告与约局${intentNote}`;
        } else if (state.leadKind === "industry_news") {
          metaEl.textContent = `共 ${totalItems} 条行业与园区快讯${intentNote}`;
        } else {
          metaEl.textContent = `共 ${totalItems} 条社媒线索（${datedSocialLeads.length} 条已定档 · ${upcomingLeads.length} 条未定档 · ${newsLeads.length} 条行业快讯）${intentNote}`;
        }
      }

      if (totalItems === 0) {
        root.innerHTML = renderEmptyState(
          "当前筛选条件下暂无社媒线索",
          "可以尝试切换线索类型、来源渠道，或清空搜索关键词。",
          "重置全部筛选"
        );
        return;
      }

      const showDatedTier = (state.leadKind === "all" || state.leadKind === "dated_social") && datedSocialLeads.length > 0;
      const showUpcomingTier = (state.leadKind === "all" || state.leadKind === "upcoming_lead") && upcomingLeads.length > 0;
      const showNewsTier = (state.leadKind === "all" || state.leadKind === "industry_news") && newsLeads.length > 0;

      const datedTierHtml = showDatedTier
        ? `
          <section class="leads-tier" aria-label="已定档社媒活动">
            <div class="leads-tier-head">
              <div class="leads-tier-title-wrap">
                <h3 class="leads-tier-title">已定档社媒活动</h3>
                <span class="leads-tier-sub">来自 X、小红书、公众号的近期定档活动，按活动日期先后编排</span>
              </div>
              <span class="leads-tier-count">${datedSocialLeads.length} 条</span>
            </div>
            <div class="leads-grid">
              ${datedSocialLeads.map((ev, i) => renderLeadCard(ev, i)).join("")}
            </div>
          </section>
        `
        : "";

      const upcomingTierHtml = showUpcomingTier
        ? `
          <section class="leads-tier" aria-label="未定档预告与约局">
            <div class="leads-tier-head">
              <div class="leads-tier-title-wrap">
                <h3 class="leads-tier-title">未定档预告与约局</h3>
                <span class="leads-tier-sub">未定档预告、招募与线下约局，点击可核实并提交转正</span>
              </div>
              <span class="leads-tier-count">${upcomingLeads.length} 条</span>
            </div>
            <div class="leads-grid">
              ${upcomingLeads.map((ev, i) => renderLeadCard(ev, i)).join("")}
            </div>
          </section>
        `
        : "";

      let newsTierHtml = "";
      if (showNewsTier) {
        const shouldCollapse = state.leadKind === "all" && newsLeads.length > NEWS_COLLAPSED_LIMIT;
        const visibleNews = shouldCollapse && !state.newsExpanded
          ? newsLeads.slice(0, NEWS_COLLAPSED_LIMIT)
          : newsLeads;
        const toggleHtml = shouldCollapse
          ? `
            <div class="news-toggle-wrap">
              <button
                type="button"
                class="news-toggle-btn"
                data-action="toggle-news"
                aria-expanded="${state.newsExpanded ? "true" : "false"}"
              >
                <span>${state.newsExpanded ? "收起" : `展开全部 ${newsLeads.length} 条快讯`}</span>
                <svg class="news-toggle-chevron" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                  <path d="M4.5 6.25L8 9.75L11.5 6.25" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
          `
          : "";

        newsTierHtml = `
          <section class="leads-tier" aria-label="行业与园区快讯">
            <div class="leads-tier-head">
              <div class="leads-tier-title-wrap">
                <h3 class="leads-tier-title">行业与园区快讯</h3>
                <span class="leads-tier-sub">杭州 AI 产业动态、园区落地与融资情报</span>
              </div>
              <span class="leads-tier-count">${newsLeads.length} 条</span>
            </div>
            <div class="news-list">
              ${visibleNews.map(renderNewsRow).join("")}
            </div>
            ${toggleHtml}
          </section>
        `;
      }

      root.innerHTML = relaxBannerHtml + datedTierHtml + upcomingTierHtml + newsTierHtml;
      return;
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;

    const startIdx = (state.page - 1) * PAGE_SIZE;
    const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);

    if (metaEl) {
      const viewName = state.view === "schedule" ? "场正式日程" : "场近期回顾";
      const pageNote = totalItems > PAGE_SIZE ? ` · 第 ${state.page}/${totalPages} 页` : "";
      metaEl.textContent = `共 ${totalItems} ${viewName}${intentNote}${pageNote}`;
    }

    if (totalItems === 0) {
      renderPagination(0, 1, 0, 0);
      root.innerHTML = renderEmptyState(
        "当前筛选条件下暂无活动",
        "可以尝试切换活动类型、放宽费用条件，或查看「社媒线索池」。",
        "重置全部筛选"
      );
      return;
    }

    renderPagination(totalItems, totalPages, startIdx, endIdx);

    if (state.view === "past") {
      const pageItems = sortItems(filtered, "past").slice(startIdx, endIdx);
      root.innerHTML = `
        ${relaxBannerHtml}
        <section class="time-group">
          <div class="time-group-head">
            <h3 class="time-group-title">
              <span>近期已结束</span>
              <span class="time-group-sub">近期已举办的杭州线下现场档案，点击可查复盘与主办方</span>
            </h3>
            <span class="time-group-count">本页 ${pageItems.length} 场</span>
          </div>
          <div class="event-list">
            ${pageItems.map((ev, i) => renderEventRow(ev, i, { isPast: true })).join("")}
          </div>
        </section>
      `;
      return;
    }

    if (state.sort === "knowledge" || state.sort === "collab" || state.sort === "overall") {
      const pageItems = sortItems(filtered, "schedule").slice(startIdx, endIdx);
      const label = state.sort === "knowledge" ? "按知识密度排序" : state.sort === "collab" ? "按合作机会排序" : "按综合评分排序";
      root.innerHTML = `
        ${relaxBannerHtml}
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
    const fullChronoFlat = groupChronologically(filtered, weekBuckets).flatMap((g) => g.items);
    const pageSlice = fullChronoFlat.slice(startIdx, endIdx);
    const pageGroups = groupChronologically(pageSlice, weekBuckets);

    root.innerHTML = relaxBannerHtml + pageGroups.map((g) => `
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
  function openDrawer(eventId, { syncHash = true } = {}) {
    const ev = dataset.byId.get(eventId);
    if (!ev) return;

    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("detail-drawer");
    const badgesEl = document.getElementById("drawer-badges");
    const bodyEl = document.getElementById("drawer-body");
    const footerEl = document.getElementById("drawer-footer");

    if (!backdrop || !drawer || !badgesEl || !bodyEl || !footerEl) return;

    if (!state.activeEventId && !state.activeCircleId && document.activeElement instanceof HTMLElement) {
      lastFocusedBeforeDrawer = document.activeElement;
    }

    state.activeEventId = eventId;
    state.activeCircleId = null;
    if (syncHash) syncHashFromState();

    const hasValidDate = Boolean(parseIsoDate(ev.date));
    const today = dataset.todayBeijing || getTodayBeijing();
    const isPast = hasValidDate && (ev.effectiveEndDate || ev.date) < today;
    const isDatedSocial = !isPast && hasValidDate && ev.leadKind === "dated_social" && ev.recordType === "lead";
    const isUndatedLead = !isPast && !isDatedSocial && (ev.recordType === "lead" || !hasValidDate);
    const isLead = isDatedSocial || isUndatedLead;

    const timeRange = getEventTimeRange(ev);
    const timeDisplay = ev.timeKnown === false ? "时间待定" : timeRange;
    const dateSpan = ev.effectiveEndDate && ev.effectiveEndDate > ev.date
      ? `${ev.date} 至 ${ev.effectiveEndDate}`
      : `${ev.date} ${getWeekdayCn(ev.date)}`;
    const fullDateText = isUndatedLead
      ? ((!ev.timeHint || ev.timeHint === "时间待核实") ? "活动日期待定" : ev.timeHint)
      : `${dateSpan}${timeDisplay ? " · " + timeDisplay : ""}`;

    const tag = getIntentTagMeta(ev, true);
    const leadKindLabel = LEAD_KIND_LABELS[ev.leadKind] || "未定档预告";
    if (isDatedSocial) {
      badgesEl.innerHTML = `
        ${renderPlatformBadge(ev, false)}
        <span>已定档社媒活动</span>
        <span class="${tag.cls}">${tag.label}</span>
      `;
    } else if (isUndatedLead) {
      badgesEl.innerHTML = `
        ${renderPlatformBadge(ev, false)}
        <span>${escapeHtml(leadKindLabel)}</span>
        <span class="${tag.cls}">${tag.label}</span>
      `;
    } else if (isPast) {
      badgesEl.innerHTML = `
        <span class="sheet-status-badge sheet-status-badge--past">已结束</span>
        <span class="${tag.cls}">${tag.label}</span>
        <span>${escapeHtml(ev.hubZone)} · ${escapeHtml(ev.category)}</span>
      `;
    } else {
      badgesEl.innerHTML = `
        <span class="${tag.cls}">${tag.label}</span>
        <span>${escapeHtml(ev.hubZone)} · ${escapeHtml(ev.category)}</span>
      `;
    }

    const kTagsHtml = (ev.knowledgeTags || []).map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")
      || `<span class="mini-chip">主题分享</span>`;
    const cTagsHtml = (ev.collabTags || []).map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")
      || `<span class="mini-chip">线下交流</span>`;

    const drawerTitle = isLead ? (ev.cleanTitle || ev.title) : ev.title;
    const publishCalendarText = formatCalendarPublishDate(ev.publishedAt);
    const leadSourceDisplay = isLead ? formatLeadSourceDisplay(ev) : "";
    const feeLine = isPast
      ? escapeHtml(ev.feeText)
      : `${escapeHtml(ev.feeText)}${ev.registrationStatus ? " · " + escapeHtml(ev.registrationStatus) : ""}`;
    const venueDisplay = ev.venue && ev.hubZone && ev.venue.startsWith(ev.hubZone)
      ? ev.venue
      : `${ev.hubZone} · ${ev.venue}`;

    const factsHtml = isDatedSocial
      ? `
        <div class="sheet-facts">
          <span class="sheet-fact-label">活动时间</span>
          <span class="sheet-fact-val">${escapeHtml(fullDateText)}</span>

          <span class="sheet-fact-label">地点</span>
          <span class="sheet-fact-val">${escapeHtml(venueDisplay)}</span>

          <span class="sheet-fact-label">来源平台</span>
          <span class="sheet-fact-val">${escapeHtml(leadSourceDisplay)}</span>

          ${ev.publishedAt ? `
            <span class="sheet-fact-label">发布时间</span>
            <span class="sheet-fact-val">${escapeHtml(publishCalendarText)}</span>
          ` : ""}

          <span class="sheet-fact-label">费用</span>
          <span class="sheet-fact-val">${feeLine}</span>
        </div>
      `
      : isUndatedLead
        ? `
          <div class="sheet-facts">
            <span class="sheet-fact-label">来源平台</span>
            <span class="sheet-fact-val">${escapeHtml(leadSourceDisplay)}</span>

            <span class="sheet-fact-label">发布时间</span>
            <span class="sheet-fact-val">${escapeHtml(publishCalendarText)}</span>

            <span class="sheet-fact-label">时间线索</span>
            <span class="sheet-fact-val">${escapeHtml((!ev.timeHint || ev.timeHint === "时间待核实") ? "活动日期待定" : ev.timeHint)}</span>

            <span class="sheet-fact-label">地点线索</span>
            <span class="sheet-fact-val">${escapeHtml(ev.locationHint || "杭州·地点待核实")}</span>

            <span class="sheet-fact-label">发布方</span>
            <span class="sheet-fact-val">${escapeHtml(ev.organizer)}</span>
          </div>
        `
        : `
          <div class="sheet-facts">
            <span class="sheet-fact-label">时间</span>
            <span class="sheet-fact-val">${escapeHtml(fullDateText)}</span>

            <span class="sheet-fact-label">地点</span>
            <span class="sheet-fact-val">${escapeHtml(venueDisplay)}</span>

            <span class="sheet-fact-label">主办方</span>
            <span class="sheet-fact-val">${escapeHtml(ev.organizer)}</span>

            <span class="sheet-fact-label">费用</span>
            <span class="sheet-fact-val">${feeLine}</span>
          </div>
        `;

    bodyEl.innerHTML = `
      <h2 class="sheet-title" id="drawer-title">${escapeHtml(drawerTitle)}</h2>

      ${factsHtml}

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
          <h3 class="sheet-block-title">${isUndatedLead ? "线索原文摘要" : "活动简介"}</h3>
          <p class="sheet-summary">${escapeHtml(ev.summary)}</p>
        </div>
      ` : ""}

      <div class="sheet-source">
        <span>来源：${escapeHtml(isLead ? leadSourceDisplay : ev.sourceName)}</span>
        <span>${ev.enrichedBy === "llm" ? "AI 核验" : "规则引擎评分"}</span>
      </div>
    `;

    const safeUrl = safeExternalUrl(ev.url);
    if (isDatedSocial) {
      footerEl.innerHTML = `
        ${safeUrl ? `
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
            直达原帖 ↗
          </a>
        ` : ""}
        <button type="button" class="btn-secondary" id="drawer-ics-btn">导出日历 (.ics)</button>
        <button type="button" class="btn-secondary" id="drawer-copy-btn">复制信息</button>
      `;

      const icsBtn = document.getElementById("drawer-ics-btn");
      if (icsBtn) icsBtn.addEventListener("click", () => downloadICS(ev));

      const copyBtn = document.getElementById("drawer-copy-btn");
      if (copyBtn) copyBtn.addEventListener("click", () => copyEventInfo(ev));
    } else if (isUndatedLead) {
      const searchUrl = buildLeadSearchUrl(ev);
      const promoteUrl = buildLeadPromoteIssueUrl(ev);
      footerEl.innerHTML = `
        ${safeUrl ? `
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
            直达原帖核实 ↗
          </a>
        ` : ""}
        <a href="${escapeHtml(searchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
          全网查时间地点
        </a>
        <a href="${escapeHtml(promoteUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-secondary--accent">
          提交定档转正
        </a>
      `;
    } else if (isPast) {
      const recapUrl = buildPastRecapSearchUrl(ev);
      footerEl.innerHTML = `
        ${safeUrl ? `
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
            查看活动原文 ↗
          </a>
        ` : ""}
        <a href="${escapeHtml(recapUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
          搜现场复盘
        </a>
        <button type="button" class="btn-secondary" id="drawer-copy-past-btn">复制活动/主办方</button>
      `;

      const copyPastBtn = document.getElementById("drawer-copy-past-btn");
      if (copyPastBtn) copyPastBtn.addEventListener("click", () => copyPastEventOrganizerInfo(ev));
    } else {
      footerEl.innerHTML = `
        ${safeUrl ? `
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
            前往报名 / 原文 ↗
          </a>
        ` : ""}
        <button type="button" class="btn-secondary" id="drawer-ics-btn">导出日历 (.ics)</button>
        <button type="button" class="btn-secondary" id="drawer-copy-btn">复制信息</button>
      `;

      const icsBtn = document.getElementById("drawer-ics-btn");
      if (icsBtn) icsBtn.addEventListener("click", () => downloadICS(ev));

      const copyBtn = document.getElementById("drawer-copy-btn");
      if (copyBtn) copyBtn.addEventListener("click", () => copyEventInfo(ev));
    }

    backdrop.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
      drawer.classList.add("is-open");
      drawer.focus();
    });
    document.body.style.overflow = "hidden";
  }

  function openCircleDrawer(circleId, { syncHash = true } = {}) {
    const c = dataset.circlesById.get(circleId);
    if (!c) return;

    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("detail-drawer");
    const badgesEl = document.getElementById("drawer-badges");
    const bodyEl = document.getElementById("drawer-body");
    const footerEl = document.getElementById("drawer-footer");
    if (!backdrop || !drawer || !badgesEl || !bodyEl || !footerEl) return;

    if (!state.activeEventId && !state.activeCircleId && document.activeElement instanceof HTMLElement) {
      lastFocusedBeforeDrawer = document.activeElement;
    }

    state.activeEventId = null;
    state.activeCircleId = circleId;
    if (syncHash) syncHashFromState();

    badgesEl.innerHTML = `
      ${renderRoleBadge(c.roleType)}
      <span>${escapeHtml(c.hubZone)}${c.type ? " · " + escapeHtml(c.type) : ""}</span>
    `;

    const hubDisplay = c.district && c.district !== c.hubZone ? `${c.hubZone} · ${c.district}` : c.hubZone;
    const tagsHtml = (c.tags || []).length
      ? `<div class="sheet-tags-row">${c.tags.map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")}</div>`
      : "";

    bodyEl.innerHTML = `
      <h2 class="sheet-title" id="drawer-title">${escapeHtml(c.name)}</h2>

      <div class="sheet-facts">
        <span class="sheet-fact-label">所在片区</span>
        <span class="sheet-fact-val">${escapeHtml(hubDisplay)}</span>

        <span class="sheet-fact-label">常驻据点</span>
        <span class="sheet-fact-val">${escapeHtml(c.coffeeSpots)}</span>

        <span class="sheet-fact-label">目标人群</span>
        <span class="sheet-fact-val">${escapeHtml(c.crowd)}</span>

        <span class="sheet-fact-label">对接渠道</span>
        <span class="sheet-fact-val">${escapeHtml(c.howToConnect || c.platform)}</span>
      </div>

      <div>
        <h3 class="sheet-block-title">合作切入</h3>
        <p class="sheet-highlight">${escapeHtml(c.collabAngle)}</p>
      </div>

      <div>
        <h3 class="sheet-block-title">圈子氛围与简介</h3>
        ${c.vibe ? `<p class="sheet-audience" style="margin-top:0;margin-bottom:8px;"><strong>现场氛围：</strong>${escapeHtml(c.vibe)}</p>` : ""}
        <p class="sheet-summary">${escapeHtml(c.desc)}</p>
        ${tagsHtml}
      </div>

      <div>
        <h3 class="sheet-block-title">破冰话术参考</h3>
        <blockquote class="sheet-icebreaker-box">${escapeHtml(c.icebreaker)}</blockquote>
      </div>

      <div class="sheet-source">
        <span>渠道：${escapeHtml(c.platform)}</span>
        <span>AIMEET 杭州生态名录</span>
      </div>
    `;

    const safeUrl = safeExternalUrl(c.url);
    footerEl.innerHTML = `
      ${safeUrl ? `
        <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
          去对接 ↗
        </a>
      ` : ""}
      <button type="button" class="btn-secondary" id="drawer-circle-copy-btn">复制破冰话术</button>
      <button type="button" class="btn-secondary btn-secondary--accent" id="drawer-circle-search-btn">搜 TA 近期活动</button>
    `;

    const copyBtn = document.getElementById("drawer-circle-copy-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copyPlainText(c.icebreaker, `已复制「${c.name}」破冰话术`));
    }

    const searchBtn = document.getElementById("drawer-circle-search-btn");
    if (searchBtn) {
      searchBtn.addEventListener("click", () => {
        const kw = (c.keyword || c.name || "").trim();
        closeDrawer({ syncHash: false });
        state.query = kw;
        state.page = 1;
        syncSearchUI();
        setView("schedule");
        const dirEl = document.getElementById("directory-section");
        if (dirEl) dirEl.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    backdrop.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
      drawer.classList.add("is-open");
      drawer.focus();
    });
    document.body.style.overflow = "hidden";
  }

  function closeDrawer({ syncHash = true } = {}) {
    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("detail-drawer");
    if (!backdrop || !drawer) return;

    const wasOpen = Boolean(state.activeEventId || state.activeCircleId);
    state.activeEventId = null;
    state.activeCircleId = null;
    if (syncHash && wasOpen) syncHashFromState();

    backdrop.classList.remove("is-open");
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    setTimeout(() => {
      if (!state.activeEventId && !state.activeCircleId) backdrop.hidden = true;
    }, 260);

    if (lastFocusedBeforeDrawer && lastFocusedBeforeDrawer.isConnected) {
      try { lastFocusedBeforeDrawer.focus(); } catch {}
    }
    lastFocusedBeforeDrawer = null;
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

    let rafId = null;

    const stopTick = () => {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now) => {
      if (!roaming || reducedMotion || document.hidden) {
        rafId = null;
        return;
      }
      if (!dragging) {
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
      rafId = requestAnimationFrame(tick);
    };

    const startTick = () => {
      if (reducedMotion || !roaming || document.hidden || rafId != null) return;
      rafId = requestAnimationFrame(tick);
    };

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopTick();
      else startTick();
    });

    renderTransform(0);
    startTick();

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
          startTick();
          showToast("小觅已开启自由漫游");
        } else {
          stopTick();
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
    let saved = "";
    try {
      const stored = localStorage.getItem("hangjian-theme");
      if (stored === "dark" || stored === "light") saved = stored;
    } catch {
      saved = "";
    }
    if (!saved) {
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      saved = prefersDark ? "dark" : "light";
    }
    document.documentElement.setAttribute("data-theme", saved);
    if (typeof window.__redrawHeroCanvas === "function") {
      window.__redrawHeroCanvas();
    }
  }

  /* ------------------------------------------------------------------------
     URL Hash State Sync (Bi-directional: #e=<id>&view=...&category=...&week=...&q=...)
     ------------------------------------------------------------------------ */
  function syncHashFromState() {
    if (isApplyingHash) return;
    const params = new URLSearchParams();
    if (state.view !== "schedule") params.set("view", state.view);
    if (state.intent !== "all") params.set("intent", state.intent);
    if (state.view !== "leads" && state.view !== "ecosystem" && state.category !== "all") params.set("category", state.category);
    if (state.view === "schedule" && state.week !== "all") params.set("week", state.week);
    if (state.view !== "leads" && state.view !== "ecosystem" && state.fee !== "all") params.set("fee", state.fee);
    if (state.view !== "ecosystem" && state.sort !== "smart") params.set("sort", state.sort);
    if (state.view === "leads" && state.leadKind !== "all") params.set("lk", state.leadKind);
    if (state.view === "leads" && state.leadPlatform !== "all") params.set("lp", state.leadPlatform);
    if (state.view === "ecosystem" && state.circleRole !== "all") params.set("role", state.circleRole);
    if (state.view === "ecosystem" && state.circleHub !== "all") params.set("hub", state.circleHub);
    if (state.query) params.set("q", state.query);
    if (state.activeEventId) params.set("e", state.activeEventId);
    else if (state.activeCircleId) params.set("c", state.activeCircleId);

    const qs = params.toString();
    const targetUrl = qs ? `#${qs}` : `${window.location.pathname}${window.location.search}`;
    try {
      window.history.replaceState(null, "", targetUrl);
    } catch {
      // Ignore history API restrictions on certain file:// origins
    }
  }

  function syncSearchUI() {
    const searchInput = document.getElementById("search-input");
    const searchClear = document.getElementById("search-clear");
    const kbd = document.getElementById("command-kbd");
    const hasQ = Boolean(state.query);
    if (searchInput && searchInput.value !== state.query) searchInput.value = state.query;
    if (searchClear) searchClear.hidden = !hasQ;
    if (kbd) kbd.hidden = hasQ;
  }

  function applyStateFromHash({ fromHashChange = false } = {}) {
    const rawHash = (window.location.hash || "").replace(/^#/, "");
    if (rawHash && KNOWN_ANCHORS.has(rawHash)) {
      return false;
    }

    isApplyingHash = true;
    try {
      const params = new URLSearchParams(rawHash);
      const nextView = params.get("view");
      const nextIntent = params.get("intent");
      const nextCategory = params.get("category");
      const nextWeek = params.get("week");
      const nextFee = params.get("fee");
      const nextSort = params.get("sort");
      const nextRole = params.get("role");
      const nextHub = params.get("hub");
      const nextLeadKind = params.get("lk");
      const nextLeadPlatform = params.get("lp");
      const nextQuery = params.get("q");
      const nextEventId = params.get("e");
      const nextCircleId = params.get("c");

      state.view = VALID_VIEWS.has(nextView) ? nextView : "schedule";
      state.intent = INTENT_META[nextIntent] ? nextIntent : "all";
      state.category = nextCategory ? nextCategory : "all";
      state.week = VALID_WEEKS.has(nextWeek) ? nextWeek : "all";
      state.fee = VALID_FEES.has(nextFee) ? nextFee : "all";
      state.sort = VALID_SORTS.has(nextSort) ? nextSort : "smart";
      state.circleRole = VALID_ROLES.has(nextRole) ? nextRole : "all";
      state.circleHub = nextHub && HUB_ZONES.includes(nextHub) ? nextHub : "all";
      state.leadKind = VALID_LEAD_KINDS.has(nextLeadKind) ? nextLeadKind : "all";
      state.leadPlatform = VALID_LEAD_PLATFORMS.has(nextLeadPlatform) ? nextLeadPlatform : "all";
      state.newsExpanded = false;
      state.query = nextQuery ? nextQuery.trim() : "";
      state.page = 1;

      syncSearchUI();
      syncPopoverUI("fee", state.fee);
      syncPopoverUI("sort", state.sort);

      // Sync tab & segmented UI without re-writing hash
      document.body.dataset.intent = state.intent;
      const seg = document.getElementById("intent-segmented");
      if (seg) seg.setAttribute("data-index", String(INTENT_META[state.intent].index));
      document.querySelectorAll(".segmented-btn").forEach((btn) => {
        const active = btn.dataset.intent === state.intent;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
        btn.setAttribute("tabindex", active ? "0" : "-1");
      });
      const descEl = document.getElementById("intent-desc");
      if (descEl) descEl.textContent = INTENT_META[state.intent].desc;

      document.querySelectorAll(".view-tab").forEach((tab) => {
        const active = tab.dataset.view === state.view;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.setAttribute("tabindex", active ? "0" : "-1");
      });

      renderPicks();
      renderDirectory();

      if (nextEventId && dataset.byId.has(nextEventId)) {
        if (state.activeEventId !== nextEventId) {
          openDrawer(nextEventId, { syncHash: false });
        }
      } else if (nextCircleId && dataset.circlesById.has(nextCircleId)) {
        if (state.activeCircleId !== nextCircleId) {
          openCircleDrawer(nextCircleId, { syncHash: false });
        }
      } else if (fromHashChange && (state.activeEventId || state.activeCircleId)) {
        closeDrawer({ syncHash: false });
      }
      return true;
    } finally {
      isApplyingHash = false;
    }
  }

  function setIntent(intent, { syncHash = true } = {}) {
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
      btn.setAttribute("tabindex", active ? "0" : "-1");
    });

    const descEl = document.getElementById("intent-desc");
    if (descEl) descEl.textContent = INTENT_META[valid].desc;

    renderPicks();
    renderDirectory();
    if (syncHash) syncHashFromState();
  }

  function setView(view, { syncHash = true } = {}) {
    const valid = VALID_VIEWS.has(view) ? view : "schedule";
    state.view = valid;
    state.page = 1;
    closeAllPopovers();
    document.querySelectorAll(".view-tab").forEach((tab) => {
      const active = tab.dataset.view === valid;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
    renderDirectory();
    if (syncHash) syncHashFromState();
  }

  function resetAllFilters() {
    clearTimeout(searchDebounceTimer);
    state.week = "all";
    state.category = "all";
    state.fee = "all";
    state.query = "";
    state.sort = "smart";
    state.circleRole = "all";
    state.circleHub = "all";
    state.leadKind = "all";
    state.leadPlatform = "all";
    state.newsExpanded = false;
    state.page = 1;

    syncSearchUI();
    syncPopoverUI("week", "all");
    syncPopoverUI("fee", "all");
    syncPopoverUI("sort", "smart");
    closeAllPopovers();

    setIntent("all");
  }

  function getFocusableInDrawer(drawer) {
    return Array.from(
      drawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }

  function bindTablistKeyboard(tablistSelector, onActivate) {
    const tablist = document.querySelector(tablistSelector);
    if (!tablist) return;
    tablist.addEventListener("keydown", (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
      if (!tabs.length) return;
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;

      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      else return;

      e.preventDefault();
      const targetTab = tabs[nextIdx];
      onActivate(targetTab);
      targetTab.focus();
    });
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

    const freshnessClose = document.getElementById("freshness-close");
    const freshnessBanner = document.getElementById("freshness-banner");
    if (freshnessClose && freshnessBanner) {
      freshnessClose.addEventListener("click", () => {
        freshnessBanner.hidden = true;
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
    bindTablistKeyboard("#intent-segmented", (tab) => setIntent(tab.dataset.intent || "all"));

    // View tabs
    document.querySelectorAll(".view-tab").forEach((tab) => {
      tab.addEventListener("click", () => setView(tab.dataset.view || "schedule"));
    });
    bindTablistKeyboard(".view-tabs", (tab) => setView(tab.dataset.view || "schedule"));

    // Category pills (primary filter bar — no district filtering)
    const categoryPills = document.getElementById("category-pills");
    if (categoryPills) {
      categoryPills.addEventListener("click", (e) => {
        const btn = e.target.closest(".category-pill");
        if (!btn) return;
        state.category = btn.dataset.category || "all";
        state.page = 1;
        renderDirectory();
        syncHashFromState();
      });
    }

    // Dedicated leads filter bar (kind & platform channel pills)
    const leadsFilterBar = document.getElementById("leads-filter-bar");
    if (leadsFilterBar) {
      leadsFilterBar.addEventListener("click", (e) => {
        const kindBtn = e.target.closest("[data-lead-kind]");
        if (kindBtn) {
          const nextKind = kindBtn.dataset.leadKind || "all";
          if (VALID_LEAD_KINDS.has(nextKind)) {
            state.leadKind = nextKind;
            state.newsExpanded = false;
            state.page = 1;
            renderDirectory();
            syncHashFromState();
          }
          return;
        }
        const platBtn = e.target.closest("[data-lead-platform]");
        if (platBtn) {
          const nextPlat = platBtn.dataset.leadPlatform || "all";
          if (VALID_LEAD_PLATFORMS.has(nextPlat)) {
            state.leadPlatform = nextPlat;
            state.newsExpanded = false;
            state.page = 1;
            renderDirectory();
            syncHashFromState();
          }
        }
      });
    }

    // Custom Apple/Linear Popover Menus (Week, Fee & Sort)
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
        syncHashFromState();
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

    // Command search bar (debounced ~150ms)
    const searchInput = document.getElementById("search-input");
    const searchClear = document.getElementById("search-clear");
    const kbd = document.getElementById("command-kbd");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        const nextVal = searchInput.value.trim();
        const hasQ = Boolean(nextVal);
        if (searchClear) searchClear.hidden = !hasQ;
        if (kbd) kbd.hidden = hasQ;

        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          state.query = nextVal;
          state.page = 1;
          renderDirectory();
          syncHashFromState();
        }, 150);
      });
    }
    if (searchClear) {
      searchClear.addEventListener("click", () => {
        clearTimeout(searchDebounceTimer);
        state.query = "";
        state.page = 1;
        if (searchInput) {
          searchInput.value = "";
          searchInput.focus();
        }
        searchClear.hidden = true;
        if (kbd) kbd.hidden = false;
        renderDirectory();
        syncHashFromState();
      });
    }

    // Card / Row clicks & keyboard activation
    const handleCardClick = (e) => {
      if (e.target.closest("a[data-stop-card], button[data-stop-card], a")) return;
      const circleCard = e.target.closest("[data-circle-id]");
      if (circleCard) {
        openCircleDrawer(circleCard.dataset.circleId);
        return;
      }
      const card = e.target.closest("[data-event-id]");
      if (card) openDrawer(card.dataset.eventId);
    };

    const handleCardKeydown = (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest("button, a")) return;
      const circleCard = e.target.closest("[data-circle-id]");
      if (circleCard) {
        e.preventDefault();
        openCircleDrawer(circleCard.dataset.circleId);
        return;
      }
      const card = e.target.closest("[data-event-id]");
      if (!card) return;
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
        const extLink = e.target.closest("a[data-stop-card]");
        if (extLink) {
          e.stopPropagation();
          return;
        }
        const actionBtn = e.target.closest("[data-action]");
        if (actionBtn) {
          if (actionBtn.dataset.action === "reset-filters") resetAllFilters();
          else if (actionBtn.dataset.action === "reset-intent") setIntent("all");
          else if (actionBtn.dataset.action === "toggle-news") {
            state.newsExpanded = !state.newsExpanded;
            renderDirectory();
          }
          return;
        }
        const iceBtn = e.target.closest("[data-icebreaker-id]");
        if (iceBtn) {
          e.stopPropagation();
          const circle = dataset.circlesById.get(iceBtn.dataset.icebreakerId);
          if (circle) copyPlainText(circle.icebreaker, `已复制「${circle.name}」破冰话术`);
          return;
        }
        handleCardClick(e);
      });
      timelineRoot.addEventListener("keydown", handleCardKeydown);
    }

    // Ecosystem filter bar (role pills & hub zone pills)
    const ecoFilterBar = document.getElementById("ecosystem-filter-bar");
    if (ecoFilterBar) {
      ecoFilterBar.addEventListener("click", (e) => {
        const roleBtn = e.target.closest("[data-role]");
        if (roleBtn) {
          state.circleRole = roleBtn.dataset.role || "all";
          state.page = 1;
          renderDirectory();
          syncHashFromState();
          return;
        }
        const hubBtn = e.target.closest("[data-hub]");
        if (hubBtn) {
          const nextHub = hubBtn.dataset.hub || "all";
          if (nextHub === "all" || HUB_ZONES.includes(nextHub)) {
            state.circleHub = nextHub;
            state.page = 1;
            renderDirectory();
            syncHashFromState();
          }
        }
      });
    }

    // Detail sheet close
    const drawerClose = document.getElementById("drawer-close");
    const drawerBackdrop = document.getElementById("drawer-backdrop");
    if (drawerClose) drawerClose.addEventListener("click", () => closeDrawer());
    if (drawerBackdrop) drawerBackdrop.addEventListener("click", () => closeDrawer());

    // URL hash navigation
    window.addEventListener("hashchange", () => {
      applyStateFromHash({ fromHashChange: true });
    });

    // Global keyboard shortcuts & drawer Tab focus trap
    document.addEventListener("keydown", (e) => {
      const isDrawerOpen = Boolean(state.activeEventId || state.activeCircleId);
      if (e.key === "Tab" && isDrawerOpen) {
        const drawer = document.getElementById("detail-drawer");
        if (drawer) {
          const focusables = getFocusableInDrawer(drawer);
          if (focusables.length === 0) {
            e.preventDefault();
            drawer.focus();
            return;
          }
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey) {
            if (document.activeElement === first || document.activeElement === drawer || !drawer.contains(document.activeElement)) {
              e.preventDefault();
              last.focus();
            }
          } else if (document.activeElement === last || !drawer.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }

      if (e.key === "Escape") {
        closeAllPopovers();
        if (isDrawerOpen) {
          closeDrawer();
        } else if (document.activeElement === searchInput && state.query) {
          clearTimeout(searchDebounceTimer);
          state.query = "";
          state.page = 1;
          searchInput.value = "";
          if (searchClear) searchClear.hidden = true;
          if (kbd) kbd.hidden = false;
          renderDirectory();
          syncHashFromState();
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
    const freshnessBanner = document.getElementById("freshness-banner");
    const freshnessText = document.getElementById("freshness-text");

    if (navMeta) navMeta.textContent = `更新于 ${dataset.beijingDate}`;
    if (heroLive) {
      heroLive.textContent = `AIMEET 杭州 · ${dataset.upcoming.length} 场近期日程 · ${dataset.circles.length} 家生态名录`;
    }
    if (footerMeta) {
      footerMeta.textContent = `更新于 ${dataset.beijingDate} · 支持一键导出 .ics 日历 · 每日自动同步`;
    }

    if (freshnessBanner && freshnessText) {
      if (dataset.dataDate && dataset.staleDays > 2) {
        freshnessText.textContent = `数据快照更新于 ${dataset.dataDate}（距今已 ${dataset.staleDays} 天），已按今日北京时间（${dataset.todayBeijing}）自动过滤过期场次，具体时间请以报名原文为准。`;
        freshnessBanner.hidden = false;
      } else {
        freshnessBanner.hidden = true;
      }
    }
  }

  function boot() {
    initTheme();
    const raw = window.__HANGJIAN_LIVE__ && typeof window.__HANGJIAN_LIVE__ === "object"
      ? window.__HANGJIAN_LIVE__
      : {};
    dataset = normalizeDataset(raw);

    hydrateHeader();
    syncPopoverUI("fee", state.fee);
    syncPopoverUI("sort", state.sort);
    bindEvents();

    const appliedHash = applyStateFromHash({ fromHashChange: false });
    if (!appliedHash) {
      setIntent("all", { syncHash: false });
    }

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
