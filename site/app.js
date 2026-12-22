/* ==========================================================================
   AIMEET 杭州 · AIHOT-Style Left-Sidebar Workbench (Zero-build Vanilla JS)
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
    "创始人·主理人局",
    "产业与商业峰会",
    "跨界与学术沙龙"
  ];

  const WEEKDAYS_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const PAGE_SIZE = 12;
  const SAVED_STORAGE_KEY = "aimeet_saved_ids_v1";
  const GITHUB_ISSUES_NEW_URL = "https://github.com/lihahakdlz-arch/hangjian-aimeet/issues/new";

  const SOCIAL_CHANNELS = new Set(["x", "xiaohongshu", "wechat"]);

  const PLATFORM_LABELS = {
    official: "官方报名",
    x: "X",
    xiaohongshu: "小红书",
    wechat: "公众号",
    media: "科技媒体",
    community: "本地社群"
  };

  const ROLE_LABELS = {
    all: "全部",
    ecosystem: "生态合作方",
    peer: "同频共创人",
    host: "社区主理人"
  };

  const SORT_LABELS = {
    overall: "综合评分",
    date: "按时间先后",
    knowledge: "知识密度",
    collab: "合作机会"
  };

  const TIME_FILTER_LABELS = {
    all: "全部时间",
    "this-week": "本周",
    "next-week": "下周",
    tbd: "待定档"
  };

  const FEE_FILTER_LABELS = {
    all: "全部费用",
    免费: "免费",
    收费: "付费"
  };

  const VIEW_META = {
    featured: {
      title: "精选活动",
      subtitle: "按综合价值评分筛选，优先呈现近期最值得亲临的线下现场",
      defaultSort: "overall"
    },
    all: {
      title: "全部活动",
      subtitle: "官方报名页、社媒定档活动与未定档线索统一流，按时间先后有序呈现",
      defaultSort: "date"
    },
    past: {
      title: "近期回顾",
      subtitle: "近期已结束的线下活动档案，点击可查复盘与主办方信息",
      defaultSort: "date"
    },
    ecosystem: {
      title: "生态名录",
      subtitle: "直连生态合作方、同频共创人与活跃社区主理人",
      defaultSort: "overall"
    },
    saved: {
      title: "我的收藏",
      subtitle: "保存在当前浏览器的关注清单，随时回看、导出日历或前往报名",
      defaultSort: "overall"
    },
    scoring: {
      title: "打分原则",
      subtitle: "每一场活动的综合推荐分如何计算、防通胀封顶与过滤红线",
      defaultSort: "overall"
    }
  };

  const VALID_VIEWS = new Set(["featured", "all", "past", "ecosystem", "saved", "scoring"]);
  const VALID_TIME_FILTERS = new Set(["all", "this-week", "next-week", "tbd"]);
  const VALID_FEES = new Set(["all", "免费", "收费"]);
  const VALID_SORTS = new Set(["overall", "date", "knowledge", "collab"]);
  const VALID_ROLES = new Set(["all", "ecosystem", "peer", "host"]);

  const state = {
    view: "featured",       // featured | all | past | ecosystem | saved | scoring
    city: "all",            // multi-city reservation (no switcher UI when only 1 city)
    timeFilter: "all",      // all | this-week | next-week | tbd
    fee: "all",             // all | 免费 | 收费
    category: "all",
    sort: "overall",        // overall | date | knowledge | collab
    sortPinned: false,
    query: "",
    page: 1,
    circleRole: "all",      // all | ecosystem | peer | host
    circleHub: "all",       // all | HUB_ZONES...
    activeEventId: null,
    activeCircleId: null,
    sidebarOpen: false
  };

  let savedIds = new Set();

  let dataset = {
    beijingDate: "",
    dataDate: "",
    todayBeijing: "",
    staleDays: 0,
    weekBuckets: [],
    generatedAt: "",
    rules: null,
    funnel: null,
    allItems: [],
    allActive: [],
    featured: [],
    past: [],
    circles: [],
    byId: new Map(),
    circlesById: new Map()
  };

  let toastTimer = null;
  let searchDebounceTimer = null;
  let lastFocusedBeforeDrawer = null;
  let isApplyingHash = false;

  /* ------------------------------------------------------------------------
     Utilities & Local Bookmarks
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

  function loadSavedIds() {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((x) => typeof x === "string" && x.trim()));
      }
    } catch {
      // Ignore storage errors
    }
    return new Set();
  }

  function persistSavedIds() {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(Array.from(savedIds)));
    } catch {
      // Ignore storage errors
    }
  }

  function isSaved(id) {
    return Boolean(id && savedIds.has(id));
  }

  function toggleSaved(id) {
    if (!id) return false;
    let next = false;
    if (savedIds.has(id)) {
      savedIds.delete(id);
      next = false;
      showToast("已取消收藏");
    } else {
      savedIds.add(id);
      next = true;
      showToast("已加入「我的收藏」");
    }
    persistSavedIds();
    updateSavedCountUI();
    syncSaveButtonsUI(id, next);
    if (state.view === "saved") {
      renderDirectory();
    }
    return next;
  }

  function updateSavedCountUI() {
    const countEl = document.getElementById("count-saved");
    if (!countEl) return;
    let validCount = 0;
    for (const id of savedIds) {
      if (dataset.byId.has(id)) validCount++;
    }
    countEl.textContent = String(validCount);
  }

  function syncSaveButtonsUI(id, saved) {
    document.querySelectorAll(`[data-save-id]`).forEach((btn) => {
      if (btn.dataset.saveId === id) {
        btn.classList.toggle("is-saved", saved);
        btn.setAttribute("aria-pressed", saved ? "true" : "false");
        btn.setAttribute("aria-label", saved ? "取消收藏" : "收藏活动");
        btn.setAttribute("title", saved ? "取消收藏" : "收藏活动");
      }
    });
    const drawerSaveBtn = document.getElementById("drawer-save-btn");
    if (drawerSaveBtn && state.activeEventId === id) {
      drawerSaveBtn.classList.toggle("is-saved", saved);
      drawerSaveBtn.setAttribute("aria-pressed", saved ? "true" : "false");
      drawerSaveBtn.setAttribute("aria-label", saved ? "取消收藏" : "收藏活动");
    }
  }

  /* ------------------------------------------------------------------------
     Date & Week Helpers
     ------------------------------------------------------------------------ */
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
    const dow = todayDate.getUTCDay();
    const daysToSun = dow === 0 ? 0 : 7 - dow;

    const w1Start = today;
    const w1End = addDaysIso(today, daysToSun);
    const w2Start = addDaysIso(today, daysToSun + 1);
    const w2End = addDaysIso(today, daysToSun + 7);
    const laterStart = addDaysIso(today, daysToSun + 8);

    const w1Range = w1Start === w1End ? formatSlashDate(w1Start) : `${formatSlashDate(w1Start)}–${formatSlashDate(w1End)}`;
    const w2Range = `${formatSlashDate(w2Start)}–${formatSlashDate(w2End)}`;
    const laterRange = `${formatSlashDate(laterStart)} 起`;

    return [
      { key: "this-week", title: "本周", range: w1Range, start: w1Start, end: w1End },
      { key: "next-week", title: "下周", range: w2Range, start: w2Start, end: w2End },
      { key: "later", title: "后续日程", range: laterRange, start: laterStart, end: null }
    ];
  }

  function computeWeekBucket(dateStr, endDateStr, buckets, todayStr) {
    if (!dateStr || !parseIsoDate(dateStr)) return "";
    if (todayStr && dateStr < todayStr && endDateStr && endDateStr >= todayStr) {
      return "this-week";
    }
    for (const b of buckets) {
      if (b.start && dateStr < b.start) continue;
      if (b.end && dateStr > b.end) continue;
      return b.key;
    }
    return "later";
  }

  function formatDotDate(dateStr) {
    if (!dateStr) return "待定";
    const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}.${m[3]}` : dateStr;
  }

  function formatMonthDayCn(dateStr) {
    const m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${Number(m[2])}月${Number(m[3])}日` : "";
  }

  function formatCalendarPublishDate(publishedAt, compactDot = false) {
    if (!publishedAt || !parseIsoDate(publishedAt)) return "近期发布";
    const m = String(publishedAt).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return "近期发布";
    if (compactDot) return `${m[2]}.${m[3]} 发布`;
    const todayYear = (dataset.todayBeijing || getTodayBeijing()).slice(0, 4);
    const yearPrefix = m[1] !== todayYear ? `${m[1]}年` : "";
    return `${yearPrefix}${Number(m[2])}月${Number(m[3])}日发布`;
  }

  function getWeekdayCn(dateStr) {
    const d = parseIsoDate(dateStr);
    return d ? WEEKDAYS_CN[d.getUTCDay()] : "";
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

  /* ------------------------------------------------------------------------
     Normalization & Enrichment Fallbacks
     ------------------------------------------------------------------------ */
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
    if (/收费|¥|元|票|付费|\$/.test(raw)) return "收费";
    return "待确认";
  }

  function inferSourceBadge(item, isOfficialEvent) {
    const ch = String(item.channel || "").toLowerCase();
    const sid = String(item.sourceId || "").toLowerCase();
    const sname = String(item.sourceName || "").toLowerCase();
    const url = String(item.url || "").toLowerCase();

    if (item.platformKey && PLATFORM_LABELS[item.platformKey] && !isOfficialEvent) {
      return {
        key: item.platformKey,
        label: (item.platformLabel && String(item.platformLabel).trim()) || PLATFORM_LABELS[item.platformKey]
      };
    }
    if (ch === "x" || sid === "x" || /x\.com|twitter\.com/.test(url)) {
      return { key: "x", label: "X" };
    }
    if (ch === "xiaohongshu" || sid === "xiaohongshu" || /xiaohongshu\.com|xhslink\.com/.test(url) || sname.includes("小红书")) {
      return { key: "xiaohongshu", label: "小红书" };
    }
    if (ch === "wechat" || sid === "wechat" || /mp\.weixin\.qq\.com/.test(url) || /公众号|微信/.test(sname)) {
      return { key: "wechat", label: "公众号" };
    }
    if (isOfficialEvent || ch === "official" || sid === "lianpu" || sid === "luma" || sid === "waytoagi" || sid === "official") {
      return { key: "official", label: "官方报名" };
    }
    if (ch === "media" || sid === "media" || /36kr|qbitai|jiqizhixin|huxiu|geekpark|news\./.test(url) || /36氪|量子位|机器之心|虎嗅|极客公园|科技媒体/.test(sname)) {
      return { key: "media", label: "科技媒体" };
    }
    return { key: "community", label: "本地社群" };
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
    return m ? m[1] : "活动日期待定";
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
        ? ev.summary.trim().slice(0, 110)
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
    const todayBeijing = getTodayBeijing();
    const dataDate = safeRaw.beijingDate || meta.beijingDate || "";
    const beijingDate = dataDate || todayBeijing;
    const staleDays = dataDate && parseIsoDate(dataDate) ? diffDays(todayBeijing, dataDate) : 0;
    const weekBuckets = getWeekBuckets(todayBeijing);
    const generatedAt = safeRaw.generatedAt || meta.generatedAt || "";
    const rules = safeRaw.rules || null;
    const funnel = safeRaw.funnel || meta.funnel || null;

    const merged = [];
    const seen = new Set();

    const pushList = (list, forcedType) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (!item || !item.title) continue;
        const id = item.id || `item-${merged.length}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const validStart = parseIsoDate(item.date) ? item.date : "";
        const validEnd = item.endDate && parseIsoDate(item.endDate) && (!validStart || item.endDate >= validStart)
          ? item.endDate
          : validStart;
        const channelLower = String(item.channel || "").toLowerCase();
        const isSocialChannel = SOCIAL_CHANNELS.has(channelLower);
        const isPastDated = Boolean(validStart && (validEnd || validStart) < todayBeijing);
        const isUpcomingDated = Boolean(validStart && (validEnd || validStart) >= todayBeijing);
        const isDatedSocial = isUpcomingDated && (isSocialChannel || forcedType === "lead" || item.leadKind === "dated_social");
        const isOfficialEvent = !isDatedSocial && Boolean(validStart) && forcedType !== "lead" && item.recordType !== "lead";
        const effectiveRecordType = isPastDated
          ? "event"
          : (isDatedSocial || !validStart || forcedType === "lead" || item.recordType === "lead" ? "lead" : "event");

        const hubZone = inferHubZone(item);
        const feeType = normalizeFeeType(item);
        const scores = fallbackDualScores(item);
        const badge = inferSourceBadge(item, isOfficialEvent);
        const leadKind = isDatedSocial
          ? "dated_social"
          : (!validStart ? (item.leadKind === "industry_news" ? "industry_news" : "upcoming_lead") : "");
        const cleanTitle = (item.cleanTitle && String(item.cleanTitle).trim()) || fallbackCleanTitle(item.title);
        const timeHint = inferTimeHint(item);
        const locationHint = inferLocationHint(item, hubZone);
        const publishedAt = parseIsoDate(item.publishedAt) ? String(item.publishedAt).slice(0, 10) : null;

        const normalized = {
          ...item,
          id,
          recordType: effectiveRecordType,
          isDatedSocial,
          isUndated: !validStart,
          isPast: isPastDated,
          hubZone,
          feeType,
          feeText: item.feeText || feeType,
          category: item.category || "跨界与学术沙龙",
          organizer: item.organizer || item.sourceName || "杭州本地社群",
          venue: item.venue || `${hubZone}（详见原文）`,
          sourceName: item.sourceName || "杭见采集",
          city: item.city || "杭州",
          tags: Array.isArray(item.tags) ? item.tags : [],
          effectiveEndDate: validEnd,
          sourceBadgeKey: badge.key,
          sourceBadgeLabel: badge.label,
          platformKey: badge.key,
          platformLabel: badge.label,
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
          normalized.sourceBadgeLabel,
          normalized.category,
          normalized.audienceHint,
          normalized.recommendReason,
          normalized.sourceName,
          ...(normalized.tags || []),
          ...(normalized.knowledgeTags || []),
          ...(normalized.collabTags || [])
        ].join(" ").toLowerCase();

        normalized._weekBucket = validStart
          ? computeWeekBucket(validStart, validEnd, weekBuckets, todayBeijing)
          : "tbd";

        merged.push(normalized);
      }
    };

    pushList(safeRaw.events, null);
    pushList(safeRaw.leads, "lead");

    const allActive = [];
    const past = [];
    const byId = new Map();

    for (const ev of merged) {
      byId.set(ev.id, ev);
      if (ev.isPast) {
        past.push(ev);
      } else {
        allActive.push(ev);
      }
    }

    // Build Featured pool: STRICTLY dated upcoming events only (never undated leads)
    const datedUpcoming = allActive.filter((ev) => !ev.isUndated && !ev.isPast && Boolean(parseIsoDate(ev.date)));
    const highScorePool = datedUpcoming.filter((ev) => ev.overallScore >= 72);
    let featured = highScorePool.length >= 3
      ? highScorePool.slice()
      : datedUpcoming.slice();
    featured.sort((a, b) => compareFeaturedSmart(a, b, todayBeijing));
    if (highScorePool.length < 3) {
      featured = featured.slice(0, 12);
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
      rules,
      funnel,
      allItems: merged,
      allActive,
      featured,
      past,
      circles,
      byId,
      circlesById
    };
  }

  /* ------------------------------------------------------------------------
     Filtering & Sorting
     ------------------------------------------------------------------------ */
  function getViewBaseList() {
    if (state.view === "featured") return dataset.featured;
    if (state.view === "all") return dataset.allActive;
    if (state.view === "past") return dataset.past;
    if (state.view === "saved") {
      const list = [];
      for (const id of savedIds) {
        const ev = dataset.byId.get(id);
        if (ev) list.push(ev);
      }
      return list;
    }
    return [];
  }

  function matchesEventFilters(ev, { ignoreCategory = false } = {}) {
    if (state.view !== "past" && state.timeFilter !== "all") {
      if (state.timeFilter === "tbd") {
        if (!ev.isUndated) return false;
      } else if (ev._weekBucket !== state.timeFilter) {
        return false;
      }
    }

    if (state.city !== "all" && (ev.city || "杭州") !== state.city) return false;
    if (state.fee !== "all" && ev.feeType !== state.fee) return false;
    if (!ignoreCategory && state.category !== "all" && ev.category !== state.category) return false;

    if (state.query) {
      const q = state.query.toLowerCase();
      if (!(ev._hay || "").includes(q)) return false;
    }

    return true;
  }

  function isWithinNext14Days(ev, todayStr) {
    if (!ev || ev.isUndated || !parseIsoDate(ev.date)) return false;
    const today = todayStr || dataset.todayBeijing || getTodayBeijing();
    if (ev.date < today && (ev.effectiveEndDate || ev.date) >= today) return true;
    const d = diffDays(ev.date, today);
    return d >= 0 && d <= 14;
  }

  function compareFeaturedSmart(a, b, todayStr) {
    const aNear = isWithinNext14Days(a, todayStr);
    const bNear = isWithinNext14Days(b, todayStr);
    if (aNear !== bNear) return aNear ? -1 : 1;
    return b.overallScore - a.overallScore ||
      (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
  }

  function sortEvents(items) {
    const list = items.slice();
    const mode = state.sort;
    const today = dataset.todayBeijing || getTodayBeijing();

    list.sort((a, b) => {
      if (mode === "knowledge") {
        return b.knowledgeScore - a.knowledgeScore || b.overallScore - a.overallScore;
      }
      if (mode === "collab") {
        return b.collabScore - a.collabScore || b.overallScore - a.overallScore;
      }
      if (mode === "overall") {
        if (state.view === "featured") {
          return compareFeaturedSmart(a, b, today);
        }
        return b.overallScore - a.overallScore ||
          (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
      }
      // mode === "date"
      if (state.view === "past") {
        return (b.date || "").localeCompare(a.date || "") || b.overallScore - a.overallScore;
      }
      const aDated = !a.isUndated;
      const bDated = !b.isUndated;
      if (aDated && !bDated) return -1;
      if (!aDated && bDated) return 1;
      if (aDated && bDated) {
        return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") || b.overallScore - a.overallScore;
      }
      return b.overallScore - a.overallScore || (b.publishedAt || "").localeCompare(a.publishedAt || "");
    });

    return list;
  }

  /* ------------------------------------------------------------------------
     ICS Calendar Generator & Clipboard Helpers
     ------------------------------------------------------------------------ */
  function escapeIcsText(text) {
    return String(text || "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function utf8ByteLength(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }

  function foldIcsLine(line) {
    const str = String(line || "");
    if (utf8ByteLength(str) <= 75) return str;
    const chunks = [];
    let current = "";
    let currentBytes = 0;
    for (const ch of str) {
      const chBytes = utf8ByteLength(ch);
      if (currentBytes + chBytes > 75 && current.length > 0) {
        chunks.push(current);
        current = " " + ch;
        currentBytes = 1 + chBytes;
      } else {
        current += ch;
        currentBytes += chBytes;
      }
    }
    if (current) chunks.push(current);
    return chunks.join("\r\n");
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
      showToast("该活动暂无确定日期，请点击原文核实时间");
      return;
    }

    const endIso = ev.effectiveEndDate && parseIsoDate(ev.effectiveEndDate) ? ev.effectiveEndDate : ev.date;
    const parsedTimes = hasKnownTime(ev) ? parseStartEndTimes(ev.timeText) : null;
    const dtStamp = formatUtcStamp(new Date());
    const uid = `${ev.id.replace(/[^a-zA-Z0-9_-]/g, "")}@aimeet.local`;
    const safeUrl = safeExternalUrl(ev.url);

    const descParts = [
      ev.recommendReason ? `亮点：${ev.recommendReason}` : "",
      `综合评分 ${ev.overallScore}（知识 ${ev.knowledgeScore} · 合作 ${ev.collabScore}）`,
      ev.organizer ? `主办方：${ev.organizer}` : "",
      safeUrl ? `原文：${safeUrl}` : ""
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

    lines.push("BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${dtStamp}`);

    if (parsedTimes) {
      const pad = (n) => String(n).padStart(2, "0");
      const dtStart = `${ev.date.replace(/-/g, "")}T${pad(parsedTimes.sh)}${pad(parsedTimes.sm)}00`;
      const dtEnd = `${endIso.replace(/-/g, "")}T${pad(parsedTimes.eh)}${pad(parsedTimes.em)}00`;
      lines.push(`DTSTART;TZID=Asia/Shanghai:${dtStart}`, `DTEND;TZID=Asia/Shanghai:${dtEnd}`);
    } else {
      const nextDayIso = addDaysIso(endIso, 1);
      lines.push(
        `DTSTART;VALUE=DATE:${ev.date.replace(/-/g, "")}`,
        `DTEND;VALUE=DATE:${nextDayIso.replace(/-/g, "")}`
      );
    }

    lines.push(
      `SUMMARY:${escapeIcsText(ev.cleanTitle || ev.title)}`,
      `LOCATION:${escapeIcsText(`${ev.hubZone} · ${ev.venue}`)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`
    );
    if (safeUrl) lines.push(`URL:${safeUrl}`);
    lines.push("END:VEVENT", "END:VCALENDAR");

    const blob = new Blob([lines.filter(Boolean).map(foldIcsLine).join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = (ev.cleanTitle || ev.title).replace(/[\\/:*?"<>|]/g, "").slice(0, 32) || "aimeet-event";
    a.href = url;
    a.download = `AIMEET-${ev.date}-${safeName}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(parsedTimes ? "已导出 .ics 日历文件" : "已导出全天 .ics 日历文件");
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

  function copyEventInfo(ev) {
    const timeRange = getEventTimeRange(ev);
    const dateRangeStr = ev.date && ev.effectiveEndDate && ev.effectiveEndDate > ev.date
      ? `${ev.date} 至 ${ev.effectiveEndDate}`
      : ev.date;
    const safeUrl = safeExternalUrl(ev.url);
    const lines = [
      `【AIMEET】${ev.cleanTitle || ev.title}`,
      ev.date ? `时间：${dateRangeStr} ${getWeekdayCn(ev.date)} ${timeRange}`.trim() : `时间：${ev.timeHint || "活动日期待定"}`,
      `地点：${ev.hubZone} · ${ev.venue}`,
      `主办：${ev.organizer} | 费用：${formatSafeFee(ev)}`,
      safeUrl ? `链接：${safeUrl}` : ""
    ].filter(Boolean).join("\n");
    copyPlainText(lines, "已复制活动信息");
  }

  function copyPastEventOrganizerInfo(ev) {
    const safeUrl = safeExternalUrl(ev.url);
    const lines = [
      `【AIMEET 近期回顾】${ev.cleanTitle || ev.title}`,
      ev.date ? `举办日期：${ev.date}` : "",
      `主办方：${ev.organizer}`,
      `地点：${ev.hubZone} · ${ev.venue}`,
      ev.recommendReason ? `亮点：${ev.recommendReason}` : "",
      safeUrl ? `原文：${safeUrl}` : ""
    ].filter(Boolean).join("\n");
    copyPlainText(lines, "已复制活动与主办方信息");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2200);
  }

  /* ------------------------------------------------------------------------
     SVG Icons & Shared Micro-Renderers
     ------------------------------------------------------------------------ */
  function renderChevronSvg(cls) {
    return `<svg class="${cls}" viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderClockSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.8" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8V8.2L10.3 9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderPinSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><path d="M8 13.8S12.5 9.8 12.5 6.4a4.5 4.5 0 1 0-9 0C3.5 9.8 8 13.8 8 13.8Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.4" r="1.4" fill="currentColor"/></svg>`;
  }

  function renderFeeSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.8" stroke="currentColor" stroke-width="1.35"/><path d="M6 6.2L8 8.3L10 6.2M5.8 9h4.4M8 8.3v3.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderUsersSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><circle cx="6.2" cy="5.5" r="2.2" stroke="currentColor" stroke-width="1.35"/><path d="M2.5 12.6c.4-2 1.8-3 3.7-3s3.3 1 3.7 3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><circle cx="11.2" cy="6.2" r="1.7" stroke="currentColor" stroke-width="1.3"/><path d="M10.8 9.9c1.3.2 2.3 1 2.7 2.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  }

  function renderBookmarkBtn(evId) {
    const saved = isSaved(evId);
    return `
      <button
        type="button"
        class="save-btn${saved ? " is-saved" : ""}"
        data-save-id="${escapeHtml(evId)}"
        data-stop-card="true"
        aria-pressed="${saved ? "true" : "false"}"
        aria-label="${saved ? "取消收藏" : "收藏活动"}"
        title="${saved ? "取消收藏" : "收藏活动"}"
      >
        <svg viewBox="0 0 18 18" width="14.5" height="14.5" fill="none" aria-hidden="true">
          <path d="M4.5 3.2A1.2 1.2 0 0 1 5.7 2h6.6a1.2 1.2 0 0 1 1.2 1.2v12.5L9 12.6l-4.5 3.1V3.2Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
      </button>
    `;
  }

  function renderSourceBadge(ev) {
    const key = PLATFORM_LABELS[ev.sourceBadgeKey] ? ev.sourceBadgeKey : "community";
    const label = ev.sourceBadgeLabel || PLATFORM_LABELS[key] || "本地社群";
    return `
      <span class="source-badge source-badge--${escapeHtml(key)}">
        <span class="source-dot source-dot--${escapeHtml(key)}" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
      </span>
    `;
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

  function getIntentTagMeta(ev, isLong = false) {
    if (ev.primaryIntent === "knowledge") {
      return { cls: "intent-tag intent-tag--knowledge", label: isLong ? "拓视野首选" : "拓视野" };
    }
    if (ev.primaryIntent === "collab") {
      return { cls: "intent-tag intent-tag--collab", label: isLong ? "找合作首选" : "找合作" };
    }
    return { cls: "intent-tag intent-tag--both", label: isLong ? "双高精选" : "双高" };
  }

  function formatConciseLocation(ev) {
    if (ev.isUndated) return ev.locationHint || "杭州·地点待核实";
    const venue = String(ev.venue || "").trim();
    if (venue && !/详见|待定|待核实|^杭州$/.test(venue)) {
      const cleanVenue = venue.length > 20 ? `${venue.slice(0, 19)}…` : venue;
      if (ev.hubZone && ev.hubZone !== "其他片区" && !cleanVenue.includes(ev.hubZone)) {
        return `${ev.hubZone} · ${cleanVenue}`;
      }
      return cleanVenue;
    }
    return ev.hubZone && ev.hubZone !== "其他片区" ? ev.hubZone : (ev.district || "杭州");
  }

  function formatSafeFee(ev) {
    const raw = String(ev.feeText || "").trim();
    if (raw && raw.length <= 16 && !/杭州|大厦|路\d|园区|公园|号/.test(raw)) {
      return raw;
    }
    if (ev.feeType === "免费") return "免费";
    if (ev.feeType === "收费") return "付费";
    return "待确认";
  }

  function formatFeeShort(ev) {
    const safe = formatSafeFee(ev);
    if (safe === "待确认") return "费用待确认";
    return safe;
  }

  function formatLeadSourceDisplay(ev) {
    const plat = String(ev.sourceBadgeLabel || "").trim();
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

  /* ------------------------------------------------------------------------
     Card & Row Renderers (AIHOT Bento Top-3 + Expanded Full-Info Rows)
     ------------------------------------------------------------------------ */
  function renderSourceInline(ev) {
    const tierLabel = ev.tierLabel || (ev.tier === "A" ? "官方" : ev.tier === "B" ? "社区" : ev.tier === "D" ? "社媒" : "媒体");
    const altCount = Array.isArray(ev.altSources) ? ev.altSources.length : 0;
    const multiText = altCount > 0 ? ` · ${altCount + 1}个来源` : "";
    return `<span class="source-inline-text">${escapeHtml(tierLabel)}${escapeHtml(multiText)}</span>`;
  }

  function renderScoreNumeral(score, isRow = false) {
    const highCls = score >= 85 ? " score-numeral--high" : "";
    const rowCls = isRow ? " score-numeral--row" : "";
    return `
      <span class="score-numeral${highCls}${rowCls}" title="综合推荐指数">
        <span class="score-numeral-val">${score}</span><span class="score-numeral-unit">${isRow ? "分" : "推荐指数"}</span>
      </span>
    `;
  }

  function renderBentoCard(ev, rankIdx) {
    const isHero = rankIdx === 0;
    const headline = ev.cleanTitle || ev.title;
    const summaryText = ev.recommendReason || ev.summary || ev.audienceHint || "";
    const safeUrl = safeExternalUrl(ev.url);
    const locText = formatConciseLocation(ev);
    const feeText = formatFeeShort(ev);
    const today = dataset.todayBeijing || getTodayBeijing();

    let dateBig = "";
    let dateWeek = "";
    let dayBadge = "";
    let timeLine = "";
    if (!ev.isUndated) {
      dateBig = formatDotDate(ev.date);
      dateWeek = getWeekdayCn(ev.date);
      const dDiff = diffDays(ev.date, today);
      const isOngoing = !ev.isPast && Boolean(ev.date < today && (ev.effectiveEndDate || ev.date) >= today);
      if (isOngoing) dayBadge = `<span class="ed-today-pill">进行中</span>`;
      else if (dDiff === 0) dayBadge = `<span class="ed-today-pill">今天</span>`;
      else if (dDiff === 1) dayBadge = `<span class="ed-today-pill">明天</span>`;
      const timeRange = getEventTimeRange(ev);
      timeLine = timeRange ? `时间：${timeRange}` : `时间：${formatMonthDayCn(ev.date)} ${dateWeek}`;
    } else {
      dateBig = "待定";
      dateWeek = formatCalendarPublishDate(ev.publishedAt, true);
      timeLine = `时间：${ev.timeHint || "活动日期待定"}`;
    }

    const ctaLabel = safeUrl && /lu\.ma|luma\.com/i.test(safeUrl) ? "Luma 报名 ↗" : "前往报名 ↗";
    const dualCaption = `知${ev.knowledgeScore} · 合${ev.collabScore}`;

    return `
      <article
        class="bento-card ed-card ${isHero ? "bento-card--hero ed-card--lead" : "bento-card--side"}"
        style="--stagger:${rankIdx}"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看精选活动：${escapeHtml(headline)}"
      >
        <div class="ed-card-top">
          <div class="bento-head ed-card-head">
            <div class="ed-date-block">
              <span class="ed-date-big">${escapeHtml(dateBig)}</span>
              <span class="ed-date-week">${escapeHtml(dateWeek)}</span>
              ${dayBadge}
            </div>
            <span class="bento-foot-cat">${escapeHtml(ev.category)}</span>
          </div>

          <div class="bento-body ed-card-body">
            <h3 class="bento-title">${escapeHtml(headline)}</h3>
            ${summaryText ? `<p class="bento-summary">${escapeHtml(summaryText)}</p>` : ""}
            <div class="ed-facts">
              <div class="ed-fact-line">${escapeHtml(timeLine)}</div>
              <div class="ed-fact-line" title="${escapeHtml(locText)} · ${escapeHtml(feeText)}">地点：${escapeHtml(locText)} · ${escapeHtml(feeText)}</div>
              <div class="ed-fact-line ed-fact-source">${renderSourceInline(ev)}</div>
            </div>
          </div>
        </div>

        <div class="bento-foot ed-card-foot">
          <div class="bento-foot-left">
            ${safeUrl ? `
              <a
                href="${escapeHtml(safeUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="ed-link-go"
                data-stop-card="true"
                aria-label="打开原文：${escapeHtml(headline)}"
              >${ctaLabel}</a>
            ` : ""}
            ${renderBookmarkBtn(ev.id)}
          </div>
          <div class="ed-score-box" title="综合推荐指数（知识密度 ${ev.knowledgeScore} / 合作机会 ${ev.collabScore}）">
            <div class="ed-score-num">${ev.overallScore}</div>
            <div class="ed-score-cap">${escapeHtml(dualCaption)}</div>
          </div>
        </div>
      </article>
    `;
  }

  function renderExpandedEventRow(ev, idx = 0) {
    const headline = ev.cleanTitle || ev.title;
    const summaryText = ev.recommendReason || ev.summary || ev.audienceHint || "";
    const safeUrl = safeExternalUrl(ev.url);
    const locText = formatConciseLocation(ev);
    const feeText = formatFeeShort(ev);
    const today = dataset.todayBeijing || getTodayBeijing();
    const isPastRow = ev.isPast;

    let timeColHtml = "";
    if (ev.isUndated) {
      const pubDot = formatCalendarPublishDate(ev.publishedAt, true);
      const tbdText = (!ev.timeHint || ev.timeHint === "时间待核实") ? "活动日期待定" : ev.timeHint;
      timeColHtml = `
        <span class="row-date-primary row-date-primary--tbd">${escapeHtml(pubDot)}</span>
        <span class="row-date-sub">${escapeHtml(tbdText)}</span>
      `;
    } else {
      const dDiff = diffDays(ev.date, today);
      const isOngoing = !isPastRow && Boolean(ev.date < today && (ev.effectiveEndDate || ev.date) >= today);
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
      const timeRange = getEventTimeRange(ev);
      const dateSub = `${getWeekdayCn(ev.date)}${timeRange ? " · " + timeRange : ""}`;
      timeColHtml = `
        <span class="row-date-primary"><span>${escapeHtml(dateLabel)}</span>${dayBadge}</span>
        <span class="row-date-sub">${escapeHtml(dateSub)}</span>
      `;
    }

    return `
      <article
        class="event-card-row${isPastRow ? " event-card-row--past" : ""}"
        style="--stagger:${idx}"
        data-event-id="${escapeHtml(ev.id)}"
        tabindex="0"
        role="button"
        aria-label="查看活动详情：${escapeHtml(headline)}"
      >
        <div class="row-time-col">
          ${timeColHtml}
        </div>

        <div class="row-main-col">
          <h4 class="row-title">${escapeHtml(headline)}</h4>
          ${summaryText ? `<p class="row-summary">${escapeHtml(summaryText)}</p>` : ""}
          <div class="row-meta-line">
            <span title="${escapeHtml(locText)}">${escapeHtml(locText)}</span>
            ${!isPastRow ? `<span class="meta-sep" aria-hidden="true">·</span><span>${escapeHtml(feeText)}</span>` : ""}
            <span class="meta-sep" aria-hidden="true">·</span>
            ${renderSourceInline(ev)}
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(ev.category)}</span>
          </div>
        </div>

        <div class="row-right-col">
          ${renderScoreNumeral(ev.overallScore, true)}
          ${renderBookmarkBtn(ev.id)}
          ${safeUrl ? `
            <a
              href="${escapeHtml(safeUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="ext-link-pill"
              data-stop-card="true"
              aria-label="打开原文：${escapeHtml(headline)}"
            >原文 ↗</a>
          ` : ""}
          ${renderChevronSvg("row-chevron")}
        </div>
      </article>
    `;
  }

  function renderCircleCard(c, idx = 0) {
    const safeUrl = safeExternalUrl(c.url);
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
          <span class="circle-hub-meta">${escapeHtml(c.hubZone)}</span>
        </div>

        <div class="circle-card-body">
          <h4 class="circle-name">${escapeHtml(c.name)}</h4>
          <p class="circle-collab-desc" title="${escapeHtml(c.collabAngle)}">${escapeHtml(c.collabAngle)}</p>
          <div class="row-meta-strip">
            <span class="meta-chip" title="人群：${escapeHtml(c.crowd)}">
              ${renderUsersSvg()}
              <span>${escapeHtml(c.crowd)}</span>
            </span>
            <span class="meta-chip" title="据点：${escapeHtml(c.coffeeSpots)}">
              ${renderPinSvg()}
              <span>${escapeHtml(c.coffeeSpots)}</span>
            </span>
          </div>
        </div>

        <div class="circle-foot">
          <span class="circle-type-label">${escapeHtml(c.type || c.platform)}</span>
          <div class="circle-foot-actions">
            <button type="button" class="circle-mini-btn" data-icebreaker-id="${escapeHtml(c.id)}" data-stop-card="true">复制破冰话术</button>
            ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="circle-mini-go" data-stop-card="true">去对接 ↗</a>` : ""}
            ${renderChevronSvg("row-chevron")}
          </div>
        </div>
      </article>
    `;
  }

  /* ------------------------------------------------------------------------
     Filter Bars, Pagination & Directory Render
     ------------------------------------------------------------------------ */
  function renderCategoryPills(baseList) {
    const container = document.getElementById("category-pills");
    if (!container) return;

    const filteredForCounts = baseList.filter((ev) => matchesEventFilters(ev, { ignoreCategory: true }));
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

    rolePillsEl.innerHTML = ["all", "ecosystem", "peer", "host"].map((r) => `
      <button
        type="button"
        class="eco-filter-pill eco-filter-pill--role ${state.circleRole === r ? "is-active" : ""}"
        data-role="${r}"
        aria-pressed="${state.circleRole === r ? "true" : "false"}"
      >
        ${r !== "all" ? `<span class="role-dot role-dot--${r}" aria-hidden="true"></span>` : ""}
        <span>${ROLE_LABELS[r]}</span>
        <span class="category-pill-count">${roleCounts[r]}</span>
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
        class="eco-filter-pill eco-filter-pill--hub ${state.circleHub === "all" ? "is-active" : ""}"
        data-hub="all"
        aria-pressed="${state.circleHub === "all" ? "true" : "false"}"
      >
        <span>全部片区</span>
        <span class="category-pill-count">${hubPool.length}</span>
      </button>`,
      ...dynamicHubs.map((h) => `
        <button
          type="button"
          class="eco-filter-pill eco-filter-pill--hub ${state.circleHub === h ? "is-active" : ""}"
          data-hub="${escapeHtml(h)}"
          aria-pressed="${state.circleHub === h ? "true" : "false"}"
        >
          <span>${escapeHtml(h)}</span>
          <span class="category-pill-count">${hubCounts.get(h) || 0}</span>
        </button>
      `)
    ].join("");
  }

  function renderPagination(totalItems, totalPages, startIdx, endIdx) {
    const bar = document.getElementById("pagination-bar");
    if (!bar) return;

    if (totalItems <= PAGE_SIZE || totalPages <= 1) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }

    const unit = state.view === "ecosystem" ? "家" : "场";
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

  function renderEmptyState(title, desc, buttonText, action = "reset-filters") {
    return `
      <div class="empty-state">
        <h3 class="empty-title">${escapeHtml(title)}</h3>
        <p class="empty-desc">${escapeHtml(desc)}</p>
        <button type="button" class="btn-secondary" data-action="${escapeHtml(action)}">${escapeHtml(buttonText)}</button>
      </div>
    `;
  }

  function syncToolbarPopoversUI() {
    const syncOne = (name, val, labels, defaultVal) => {
      const trigger = document.getElementById(`${name}-trigger`);
      const labelEl = document.getElementById(`${name}-trigger-label`);
      const menu = document.getElementById(`${name}-menu`);
      if (labelEl) labelEl.textContent = labels[val] || val;
      if (trigger) trigger.classList.toggle("is-filtered", val !== defaultVal);
      if (menu) {
        menu.querySelectorAll(".popover-option").forEach((opt) => {
          const selected = opt.dataset.value === val;
          opt.classList.toggle("is-selected", selected);
          opt.setAttribute("aria-selected", selected ? "true" : "false");
        });
      }
    };
    syncOne("time", state.timeFilter, TIME_FILTER_LABELS, "all");
    syncOne("fee", state.fee, FEE_FILTER_LABELS, "all");
    syncOne("sort", state.sort, SORT_LABELS, VIEW_META[state.view]?.defaultSort || "overall");
  }

  function closeAllPopovers() {
    document.querySelectorAll(".popover-wrap").forEach((wrap) => {
      const trigger = wrap.querySelector(".popover-trigger");
      const menu = wrap.querySelector(".popover-menu");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
      if (menu) menu.hidden = true;
    });
  }

  function renderDirectory() {
    const root = document.getElementById("timeline-root");
    const metaEl = document.getElementById("results-meta");
    const resetBtn = document.getElementById("reset-filters");
    const categoryPillsEl = document.getElementById("category-pills");
    const ecoFilterBarEl = document.getElementById("ecosystem-filter-bar");
    const timeWrap = document.getElementById("time-popover-wrap");
    const feeWrap = document.getElementById("fee-popover-wrap");
    const sortWrap = document.getElementById("sort-popover-wrap");
    const titleEl = document.getElementById("view-title");
    const subEl = document.getElementById("view-subtitle");
    if (!root) return;

    const viewInfo = VIEW_META[state.view] || VIEW_META.featured;
    if (titleEl) titleEl.textContent = viewInfo.title;
    if (subEl) subEl.textContent = viewInfo.subtitle;

    const isEcosystem = state.view === "ecosystem";
    const isPast = state.view === "past";
    const isScoring = state.view === "scoring";
    const searchPill = document.querySelector(".page-header-actions .search-pill");

    if (categoryPillsEl) categoryPillsEl.hidden = isEcosystem || isScoring;
    if (ecoFilterBarEl) ecoFilterBarEl.hidden = !isEcosystem;
    if (searchPill) searchPill.hidden = isScoring;
    if (timeWrap) timeWrap.hidden = isEcosystem || isPast || isScoring;
    if (feeWrap) feeWrap.hidden = isEcosystem || isScoring;
    if (sortWrap) sortWrap.hidden = isEcosystem || isScoring;

    // Live sidebar counts
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setText("count-featured", dataset.featured.length);
    setText("count-all", dataset.allActive.length);
    setText("count-past", dataset.past.length);
    setText("count-ecosystem", dataset.circles.length);
    updateSavedCountUI();
    syncToolbarPopoversUI();

    // Scoring Principles view (synced with crawler PIPELINE_RULES & live funnel)
    if (isScoring) {
      if (resetBtn) resetBtn.hidden = true;
      renderPagination(0, 1, 0, 0);
      const r = dataset.rules || {};
      const f = dataset.funnel || {};
      const featScore = r.featuredMinScore ?? 75;
      const featComp = r.featuredMinCompleteness ?? 4;
      const allComp = r.allMinCompleteness ?? 2;
      const tierDCap = r.tierDLowCompletenessCap ?? 70;
      const missingVenueCap = r.missingVenueCap ?? 78;
      const forumCap = r.traditionalForumCap ?? 74;
      const maxScore = r.maxScore ?? 96;
      const syncSlots = Array.isArray(r.syncHoursBj) && r.syncHoursBj.length
        ? r.syncHoursBj.join(" / ")
        : "00:00 / 04:00 / 08:00 / 12:00 / 16:00 / 20:00";

      if (metaEl) metaEl.textContent = "规则与采集引擎实时同步 · 每 4 小时更新";

      const funnelHtml = f.rawFetched
        ? `
          <div class="scoring-funnel">
            <div class="funnel-step"><span class="funnel-num">${f.rawFetched}</span><span class="funnel-label">原始抓取</span></div>
            <span class="funnel-arrow" aria-hidden="true">→</span>
            <div class="funnel-step"><span class="funnel-num">${f.afterL1HardFilter ?? 0}</span><span class="funnel-label">L1 硬过滤后</span></div>
            <span class="funnel-arrow" aria-hidden="true">→</span>
            <div class="funnel-step"><span class="funnel-num">${f.afterL3Dedup ?? 0}</span><span class="funnel-label">L3 去重合并后</span></div>
            <span class="funnel-arrow" aria-hidden="true">→</span>
            <div class="funnel-step funnel-step--final"><span class="funnel-num">${f.finalPublished ?? 0}</span><span class="funnel-label">最终入库（精选 ${f.featuredCount ?? 0}）</span></div>
          </div>
        `
        : "";

      root.innerHTML = `
        <section class="scoring-funnel-wrap" aria-label="本次采集漏斗">
          <div class="scoring-kicker">本次采集漏斗</div>
          ${funnelHtml || `<p class="scoring-desc">等待下一次自动采集生成漏斗统计。</p>`}
        </section>

        <section class="scoring-grid" aria-label="综合评分模型">
          <article class="scoring-card scoring-card--lead">
            <div class="scoring-kicker">01 · L0 信源分级与 L2 完整度</div>
            <h2 class="scoring-title">官方 / 社区 / 媒体 / 社媒（0–5 分）</h2>
            <p class="scoring-desc">每个信源按可信度分四级（A 官方报名页 · B 社区组织者 · C 媒体 RSS · D 社媒），并核查 5 项关键信息：日期、时间段、具体场地、费用、直达报名链接。</p>
            <ul class="scoring-list">
              <li><strong>完整度 ≥ ${allComp}/5</strong>：才可进入「全部活动」正式流；</li>
              <li>多源同场自动合并并保留全部来源链接，以最高分级源为主链接。</li>
            </ul>
          </article>

          <article class="scoring-card">
            <div class="scoring-kicker">02 · L5 精选准入</div>
            <h2 class="scoring-title">什么活动能登上「本周精选」？</h2>
            <p class="scoring-desc">精选严格只收录<strong>已明确具体日期、未结束</strong>的高价值线下现场，优先呈现未来 14 天。</p>
            <ul class="scoring-list">
              <li>信息完整度 ≥ <strong>${featComp}/5</strong>，综合评分 ≥ <strong>${featScore} 分</strong>；</li>
              <li>信源为官方/社区（A/B），或被 A/B 源交叉验证。</li>
            </ul>
          </article>

          <article class="scoring-card">
            <div class="scoring-kicker">03 · L4 防通胀封顶机制</div>
            <h2 class="scoring-title">最高 ${maxScore} 分，拉开真实区分度</h2>
            <p class="scoring-desc">针对信源可信度与信息缺项设置硬性上限，避免泛论坛与缺信息帖挤占排位。</p>
            <ul class="scoring-list">
              <li>缺少具体场地或媒体报道源（C）：上限 <strong>≤ ${missingVenueCap} 分</strong>；</li>
              <li>传统商业泛论坛 / 大型招商峰会：上限 <strong>≤ ${forumCap} 分</strong>；</li>
              <li>社媒源（D）且完整度 &lt; 3/5：上限 <strong>≤ ${tierDCap} 分</strong>；仅官方源 5/5 可超 90 分。</li>
            </ul>
          </article>

          <article class="scoring-card">
            <div class="scoring-kicker">04 · L1 过滤红线与更新节奏</div>
            <h2 class="scoring-title">自动拦截低质内容，每 4 小时刷新</h2>
            <p class="scoring-desc">全部剔除记录写入审计日志 <code>data/filter-audit.json</code>，每条均可追溯拦截层级与原因。</p>
            <ul class="scoring-list">
              <li><strong>硬性剔除</strong>：非目标城市、纯线上、卖课引流、闲聊打卡、已结束回顾、纯行业新闻；</li>
              <li><strong>自动同步</strong>：每日 ${escapeHtml(syncSlots)}（北京时间）。</li>
            </ul>
          </article>
        </section>
      `;
      return;
    }

    // Ecosystem view
    if (isEcosystem) {
      const hasEcoFilter = state.circleRole !== "all" || state.circleHub !== "all" || state.query !== "";
      if (resetBtn) resetBtn.hidden = !hasEcoFilter;

      const allCircles = dataset.circles || [];
      const q = state.query.toLowerCase();
      const queryMatched = q ? allCircles.filter((c) => (c._hay || "").includes(q)) : allCircles;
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
        metaEl.textContent = `共 ${totalItems} 家生态合作方与同频圈子${pageNote}`;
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
        <section class="list-section" aria-label="生态名录">
          <div class="circles-grid">
            ${pageItems.map((c, i) => renderCircleCard(c, i)).join("")}
          </div>
        </section>
      `;
      return;
    }

    // Event-based views: featured | all | past | saved
    const baseList = getViewBaseList();
    renderCategoryPills(baseList);

    const hasActiveFilter =
      (!isPast && state.timeFilter !== "all") ||
      state.fee !== "all" ||
      state.category !== "all" ||
      state.query !== "" ||
      (state.sort !== (VIEW_META[state.view]?.defaultSort || "overall"));
    if (resetBtn) resetBtn.hidden = !hasActiveFilter;

    const filtered = sortEvents(baseList.filter((ev) => matchesEventFilters(ev)));
    const totalItems = filtered.length;

    if (totalItems === 0) {
      renderPagination(0, 1, 0, 0);
      if (metaEl) metaEl.textContent = "共 0 场活动";
      if (state.view === "saved" && baseList.length === 0) {
        root.innerHTML = renderEmptyState(
          "还没有收藏任何活动",
          "在「精选」或「全部活动」中点击书签图标，即可把想去的现场存到这里。",
          "去逛逛精选活动",
          "go-featured"
        );
      } else {
        root.innerHTML = renderEmptyState(
          "当前筛选条件下暂无匹配活动",
          "可以尝试放宽左侧时间/费用筛选、切换活动类型，或清空搜索词。",
          "重置全部筛选"
        );
      }
      return;
    }

    // Featured View: Top 3 Bento + No.04+ Expanded Rows
    if (state.view === "featured") {
      renderPagination(0, 1, 0, 0);
      if (metaEl) {
        const md = dataset.beijingDate ? formatMonthDayCn(dataset.beijingDate) : "";
        const hhmm = formatBeijingTimeHHMM(dataset.generatedAt);
        const stamp = md ? `${md}${hhmm ? " " + hhmm : ""}更新 · ` : "";
        metaEl.textContent = `${stamp}按${SORT_LABELS[state.sort]}排序`;
      }

      if (totalItems >= 2) {
        const top3 = filtered.slice(0, Math.min(3, totalItems));
        const rest = filtered.slice(top3.length);
        const bentoHtml = `
          <section class="featured-bento featured-bento--n${top3.length}" aria-label="精选 Top ${top3.length}">
            ${top3.map((ev, i) => renderBentoCard(ev, i)).join("")}
          </section>
        `;
        const restHtml = rest.length
          ? `
            <section class="list-section" aria-label="更多精选活动">
              <div class="section-head-bar">
                <div class="section-head-title-wrap">
                  <h2 class="section-head-title">继续看 No.0${top3.length + 1}–${String(totalItems).padStart(2, "0")}</h2>
                  <span class="section-head-sub">完整时间、地点、费用与综合评分一屏直览</span>
                </div>
                <span class="section-head-count">${rest.length} 场</span>
              </div>
              <div class="event-rows-list">
                ${rest.map((ev, i) => renderExpandedEventRow(ev, i)).join("")}
              </div>
            </section>
          `
          : "";
        root.innerHTML = bentoHtml + restHtml;
      } else {
        root.innerHTML = `
          <section class="list-section">
            <div class="event-rows-list">
              ${filtered.map((ev, i) => renderExpandedEventRow(ev, i)).join("")}
            </div>
          </section>
        `;
      }
      return;
    }

    // All Events View: Natural 4-Section Chronological Grouping (本周 / 下周 / 后续日程 / 长期约局 · 日期待定)
    if (state.view === "all") {
      const buckets = dataset.weekBuckets.length ? dataset.weekBuckets : getWeekBuckets();
      const groupDefs = [
        ...buckets.map((b) => ({ key: b.key, title: b.title, range: b.range, items: [] })),
        { key: "tbd", title: "长期约局 · 日期待定", range: "来自社媒，时间地点待核实", items: [] }
      ];
      const byKey = new Map(groupDefs.map((g) => [g.key, g]));

      // Paginate only when > 40 items so natural week blocks are never awkwardly split
      const usePagination = totalItems > 40;
      const effectivePageSize = 40;
      const totalPages = usePagination ? Math.max(1, Math.ceil(totalItems / effectivePageSize)) : 1;
      if (state.page > totalPages) state.page = totalPages;
      if (state.page < 1) state.page = 1;
      const startIdx = usePagination ? (state.page - 1) * effectivePageSize : 0;
      const endIdx = usePagination ? Math.min(startIdx + effectivePageSize, totalItems) : totalItems;
      const visibleItems = usePagination ? filtered.slice(startIdx, endIdx) : filtered;

      for (const ev of visibleItems) {
        const key = ev.isUndated ? "tbd" : (byKey.has(ev._weekBucket) ? ev._weekBucket : "later");
        byKey.get(key).items.push(ev);
      }

      const activeGroups = groupDefs.filter((g) => g.items.length > 0);
      for (const g of activeGroups) {
        g.items = sortEvents(g.items);
      }

      if (metaEl) {
        const md = dataset.beijingDate ? formatMonthDayCn(dataset.beijingDate) : "";
        const hhmm = formatBeijingTimeHHMM(dataset.generatedAt);
        const stamp = md ? `${md}${hhmm ? " " + hhmm : ""}更新 · ` : "";
        const pageNote = usePagination ? ` · 第 ${state.page}/${totalPages} 页` : "";
        metaEl.textContent = `${stamp}共 ${totalItems} 场 · 按${SORT_LABELS[state.sort]}排序${pageNote}`;
      }

      if (usePagination) {
        renderPagination(totalItems, totalPages, startIdx, endIdx);
      } else {
        renderPagination(0, 1, 0, 0);
      }

      root.innerHTML = activeGroups.map((g) => `
        <section class="list-section" aria-label="${escapeHtml(g.title)}">
          <div class="schedule-group-head">
            <div class="section-head-title-wrap">
              <h2 class="section-head-title">${escapeHtml(g.title)}</h2>
              ${g.range ? `<span class="section-head-sub">${escapeHtml(g.range)}</span>` : ""}
            </div>
            <span class="section-head-count">${g.items.length} 场</span>
          </div>
          <div class="event-rows-list">
            ${g.items.map((ev, i) => renderExpandedEventRow(ev, i)).join("")}
          </div>
        </section>
      `).join("");
      return;
    }

    // Paginated expanded rows for past | saved
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const startIdx = (state.page - 1) * PAGE_SIZE;
    const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);
    const pageItems = filtered.slice(startIdx, endIdx);

    if (metaEl) {
      const md = dataset.beijingDate ? formatMonthDayCn(dataset.beijingDate) : "";
      const pageNote = totalItems > PAGE_SIZE ? ` · 第 ${state.page}/${totalPages} 页` : "";
      metaEl.textContent = `${md ? md + "更新 · " : ""}共 ${totalItems} 场 · 按${SORT_LABELS[state.sort]}排序${pageNote}`;
    }

    renderPagination(totalItems, totalPages, startIdx, endIdx);
    root.innerHTML = `
      <section class="list-section">
        <div class="event-rows-list">
          ${pageItems.map((ev, i) => renderExpandedEventRow(ev, i)).join("")}
        </div>
      </section>
    `;
  }

  /* ------------------------------------------------------------------------
     Unified 5-Part Right Detail Drawer (All Event Types + Ecosystem Circles)
     ------------------------------------------------------------------------ */
  function buildLeadSearchUrl(ev) {
    const headline = ev.cleanTitle || ev.title || "";
    return `https://www.bing.com/search?q=${encodeURIComponent(`${headline} 杭州 活动 时间 地点 报名`)}`;
  }

  function buildPastRecapSearchUrl(ev) {
    return `https://www.bing.com/search?q=${encodeURIComponent(`${ev.title || ""} 杭州 复盘 回顾 总结`)}`;
  }

  function buildLeadPromoteIssueUrl(ev) {
    const headline = ev.cleanTitle || ev.title || "杭州活动线索";
    const safeUrl = safeExternalUrl(ev.url);
    const loc = ev.locationHint || ev.venue || "杭州";
    const summarySnippet = String(ev.summary || ev.recommendReason || "").replace(/\s+/g, " ").trim().slice(0, 180);
    const params = new URLSearchParams({
      labels: "ingest-event",
      title: `[投喂] ${headline}`,
      body: [
        `链接: ${safeUrl || "（请补充活动原帖或报名链接）"}`,
        `标题: ${headline}`,
        `日期: `,
        `地点: ${loc}`,
        `费用: ${ev.feeText || "待确认"}`,
        `简介: ${summarySnippet}`
      ].join("\n")
    });
    return `${GITHUB_ISSUES_NEW_URL}?${params.toString()}`;
  }

  function openDrawer(eventId, { syncHash = true } = {}) {
    const ev = dataset.byId.get(eventId);
    if (!ev) return;

    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("detail-drawer");
    const badgesEl = document.getElementById("drawer-badges");
    const bodyEl = document.getElementById("drawer-body");
    const footerEl = document.getElementById("drawer-footer");
    const drawerSaveBtn = document.getElementById("drawer-save-btn");
    if (!backdrop || !drawer || !badgesEl || !bodyEl || !footerEl) return;

    if (!state.activeEventId && !state.activeCircleId && document.activeElement instanceof HTMLElement) {
      lastFocusedBeforeDrawer = document.activeElement;
    }

    state.activeEventId = eventId;
    state.activeCircleId = null;
    if (syncHash) syncHashFromState();

    if (drawerSaveBtn) {
      const saved = isSaved(ev.id);
      drawerSaveBtn.hidden = false;
      drawerSaveBtn.dataset.saveId = ev.id;
      drawerSaveBtn.classList.toggle("is-saved", saved);
      drawerSaveBtn.setAttribute("aria-pressed", saved ? "true" : "false");
      drawerSaveBtn.setAttribute("aria-label", saved ? "取消收藏" : "收藏活动");
    }

    const isPast = ev.isPast;
    const isUndated = !isPast && ev.isUndated;
    const isDatedSocial = !isPast && ev.isDatedSocial;
    const tag = getIntentTagMeta(ev, true);

    if (isPast) {
      badgesEl.innerHTML = `
        <span class="sheet-status-badge sheet-status-badge--past">已结束</span>
        ${renderSourceBadge(ev)}
        <span class="${tag.cls}">${tag.label}</span>
      `;
    } else {
      badgesEl.innerHTML = `
        ${renderSourceBadge(ev)}
        <span class="${tag.cls}">${tag.label}</span>
        <span class="meta-chip">推荐分 ${ev.overallScore}</span>
      `;
    }

    const timeRange = getEventTimeRange(ev);
    const timeDisplay = ev.timeKnown === false ? "时间待定" : timeRange;
    const dateSpan = ev.effectiveEndDate && ev.effectiveEndDate > ev.date
      ? `${ev.date} 至 ${ev.effectiveEndDate}`
      : `${ev.date} ${getWeekdayCn(ev.date)}`;
    const fullDateText = isUndated
      ? ((!ev.timeHint || ev.timeHint === "时间待核实") ? "活动日期待定" : ev.timeHint)
      : `${dateSpan}${timeDisplay ? " · " + timeDisplay : ""}`;

    const venueDisplay = ev.venue && ev.hubZone && ev.venue.startsWith(ev.hubZone)
      ? ev.venue
      : `${ev.hubZone} · ${ev.venue}`;
    const safeFeeDisplay = formatSafeFee(ev);
    const feeLine = isPast
      ? escapeHtml(safeFeeDisplay)
      : `${escapeHtml(safeFeeDisplay)}${ev.registrationStatus ? " · " + escapeHtml(ev.registrationStatus) : ""}`;
    const sourceDisplay = formatLeadSourceDisplay(ev);

    const factsHtml = isUndated
      ? `
        <div class="sheet-facts">
          <span class="sheet-fact-label">来源平台</span>
          <span class="sheet-fact-val">${escapeHtml(sourceDisplay)}</span>
          <span class="sheet-fact-label">发布时间</span>
          <span class="sheet-fact-val">${escapeHtml(formatCalendarPublishDate(ev.publishedAt))}</span>
          <span class="sheet-fact-label">时间线索</span>
          <span class="sheet-fact-val">${escapeHtml(fullDateText)}</span>
          <span class="sheet-fact-label">地点线索</span>
          <span class="sheet-fact-val">${escapeHtml(ev.locationHint || "杭州·地点待核实")}</span>
          <span class="sheet-fact-label">发布方</span>
          <span class="sheet-fact-val">${escapeHtml(ev.organizer)}</span>
        </div>
      `
      : `
        <div class="sheet-facts">
          <span class="sheet-fact-label">活动时间</span>
          <span class="sheet-fact-val">${escapeHtml(fullDateText)}</span>
          <span class="sheet-fact-label">地点</span>
          <span class="sheet-fact-val">${escapeHtml(venueDisplay)}</span>
          <span class="sheet-fact-label">主办方</span>
          <span class="sheet-fact-val">${escapeHtml(ev.organizer)}</span>
          ${isDatedSocial && ev.publishedAt ? `
            <span class="sheet-fact-label">发布时间</span>
            <span class="sheet-fact-val">${escapeHtml(formatCalendarPublishDate(ev.publishedAt))}</span>
          ` : ""}
          <span class="sheet-fact-label">费用</span>
          <span class="sheet-fact-val">${feeLine}</span>
        </div>
      `;

    const kTagsHtml = (ev.knowledgeTags || []).map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")
      || `<span class="mini-chip">主题分享</span>`;
    const cTagsHtml = (ev.collabTags || []).map((t) => `<span class="mini-chip">${escapeHtml(t)}</span>`).join("")
      || `<span class="mini-chip">线下交流</span>`;

    bodyEl.innerHTML = `
      <h2 class="sheet-title" id="drawer-title">${escapeHtml(ev.cleanTitle || ev.title)}</h2>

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
          <h3 class="sheet-block-title">${isUndated ? "线索原文摘要" : "活动简介"}</h3>
          <p class="sheet-summary">${escapeHtml(ev.summary)}</p>
        </div>
      ` : ""}

      <div class="sheet-source">
        <span>来源：${escapeHtml(sourceDisplay)}${ev.tierLabel ? `（${escapeHtml(ev.tierLabel)}）` : ""}</span>
        <span>${ev.enrichedBy === "llm" ? "AI 核验" : "规则引擎评分"}</span>
      </div>

      ${(typeof ev.completeness === "number" || ev.scoreCapped) ? `
        <div class="sheet-audit-box">
          ${typeof ev.completeness === "number" ? `
            <div class="sheet-audit-line">
              <strong>信息完整度 ${ev.completeness}/${ev.completenessMax || 5}</strong>
              ${Array.isArray(ev.completenessMissing) && ev.completenessMissing.length
                ? `：缺 ${escapeHtml(ev.completenessMissing.join("、"))}`
                : "：核心要素齐全"}
            </div>
          ` : ""}
          ${ev.scoreCapped && Array.isArray(ev.scoreCapReasons) && ev.scoreCapReasons.length ? `
            <div class="sheet-audit-line sheet-audit-line--warn">
              已触发防通胀封顶：${escapeHtml(ev.scoreCapReasons.join("；"))}
            </div>
          ` : ""}
        </div>
      ` : ""}

      ${Array.isArray(ev.altSources) && ev.altSources.length > 0 ? `
        <div class="sheet-alt-sources">
          <h3 class="sheet-block-title">其他来源（共 ${ev.altSources.length + 1} 个来源）</h3>
          <ul class="sheet-alt-list">
            ${ev.altSources.map((a) => {
              const u = safeExternalUrl(a.url);
              return u
                ? `<li><a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.sourceName || "其他来源")} ↗</a></li>`
                : "";
            }).join("")}
          </ul>
        </div>
      ` : ""}
    `;

    const safeUrl = safeExternalUrl(ev.url);
    if (isUndated) {
      footerEl.innerHTML = `
        ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">直达原帖核实 ↗</a>` : ""}
        <a href="${escapeHtml(buildLeadSearchUrl(ev))}" target="_blank" rel="noopener noreferrer" class="btn-secondary">全网查时间地点</a>
        <a href="${escapeHtml(buildLeadPromoteIssueUrl(ev))}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-secondary--accent">提交定档转正</a>
      `;
    } else if (isPast) {
      footerEl.innerHTML = `
        ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">查看活动原文 ↗</a>` : ""}
        <a href="${escapeHtml(buildPastRecapSearchUrl(ev))}" target="_blank" rel="noopener noreferrer" class="btn-secondary">搜现场复盘</a>
        <button type="button" class="btn-secondary" id="drawer-copy-past-btn">复制活动/主办方</button>
      `;
      const copyPastBtn = document.getElementById("drawer-copy-past-btn");
      if (copyPastBtn) copyPastBtn.addEventListener("click", () => copyPastEventOrganizerInfo(ev));
    } else {
      footerEl.innerHTML = `
        ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">${isDatedSocial ? "直达原帖 ↗" : "前往报名 / 原文 ↗"}</a>` : ""}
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
    const drawerSaveBtn = document.getElementById("drawer-save-btn");
    if (!backdrop || !drawer || !badgesEl || !bodyEl || !footerEl) return;

    if (!state.activeEventId && !state.activeCircleId && document.activeElement instanceof HTMLElement) {
      lastFocusedBeforeDrawer = document.activeElement;
    }

    state.activeEventId = null;
    state.activeCircleId = circleId;
    if (syncHash) syncHashFromState();
    if (drawerSaveBtn) drawerSaveBtn.hidden = true;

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
        <span>AIMEET 生态名录</span>
      </div>
    `;

    const safeUrl = safeExternalUrl(c.url);
    footerEl.innerHTML = `
      ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">去对接 ↗</a>` : ""}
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
        setView("all");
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
    if (!state.sidebarOpen) document.body.style.overflow = "";
    setTimeout(() => {
      if (!state.activeEventId && !state.activeCircleId) backdrop.hidden = true;
    }, 240);

    if (lastFocusedBeforeDrawer && lastFocusedBeforeDrawer.isConnected) {
      try { lastFocusedBeforeDrawer.focus(); } catch {}
    }
    lastFocusedBeforeDrawer = null;
  }

  /* ------------------------------------------------------------------------
     Mobile Sidebar Drawer, Theme, Hash Sync & Navigation
     ------------------------------------------------------------------------ */
  function setMobileSidebarOpen(open) {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const openBtn = document.getElementById("sidebar-open-btn");
    if (!sidebar || !backdrop) return;

    state.sidebarOpen = Boolean(open);
    if (openBtn) openBtn.setAttribute("aria-expanded", state.sidebarOpen ? "true" : "false");

    if (state.sidebarOpen) {
      backdrop.hidden = false;
      requestAnimationFrame(() => {
        backdrop.classList.add("is-open");
        sidebar.classList.add("is-open");
      });
      document.body.style.overflow = "hidden";
    } else {
      backdrop.classList.remove("is-open");
      sidebar.classList.remove("is-open");
      if (!state.activeEventId && !state.activeCircleId) document.body.style.overflow = "";
      setTimeout(() => {
        if (!state.sidebarOpen) backdrop.hidden = true;
      }, 220);
    }
  }

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem("hangjian-theme", t);
    } catch {}
  }

  function initTheme() {
    let saved = "";
    try {
      const stored = localStorage.getItem("hangjian-theme");
      if (stored === "dark" || stored === "light") saved = stored;
    } catch {}
    if (!saved) {
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      saved = prefersDark ? "dark" : "light";
    }
    document.documentElement.setAttribute("data-theme", saved);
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

  function syncHashFromState() {
    if (isApplyingHash) return;
    const params = new URLSearchParams();
    if (state.view !== "featured") params.set("view", state.view);
    if (state.view !== "ecosystem" && state.view !== "past" && state.timeFilter !== "all") params.set("time", state.timeFilter);
    if (state.view !== "ecosystem" && state.fee !== "all") params.set("fee", state.fee);
    if (state.view !== "ecosystem" && state.category !== "all") params.set("category", state.category);
    if (state.view !== "ecosystem" && state.sort !== (VIEW_META[state.view]?.defaultSort || "overall")) {
      params.set("sort", state.sort);
    }
    if (state.view === "ecosystem" && state.circleRole !== "all") params.set("role", state.circleRole);
    if (state.view === "ecosystem" && state.circleHub !== "all") params.set("hub", state.circleHub);
    if (state.query) params.set("q", state.query);
    if (state.activeEventId) params.set("e", state.activeEventId);
    else if (state.activeCircleId) params.set("c", state.activeCircleId);

    const qs = params.toString();
    const targetUrl = qs ? `#${qs}` : `${window.location.pathname}${window.location.search}`;
    try {
      window.history.replaceState(null, "", targetUrl);
    } catch {}
  }

  function applyStateFromHash({ fromHashChange = false } = {}) {
    const rawHash = (window.location.hash || "").replace(/^#/, "");
    if (rawHash === "top" || rawHash === "directory-section") return false;

    isApplyingHash = true;
    try {
      const params = new URLSearchParams(rawHash);
      const nextView = params.get("view");
      const mappedView = nextView === "schedule" || nextView === "leads" ? "all" : nextView;
      state.view = VALID_VIEWS.has(mappedView) ? mappedView : "featured";

      const nextTime = params.get("time");
      const nextFee = params.get("fee");
      const nextCat = params.get("category");
      const nextSort = params.get("sort");
      const nextRole = params.get("role");
      const nextHub = params.get("hub");
      const nextQuery = params.get("q");
      const nextEventId = params.get("e");
      const nextCircleId = params.get("c");

      state.timeFilter = VALID_TIME_FILTERS.has(nextTime) ? nextTime : "all";
      state.fee = VALID_FEES.has(nextFee) ? nextFee : "all";
      state.category = nextCat || "all";
      state.sort = VALID_SORTS.has(nextSort) ? nextSort : (VIEW_META[state.view]?.defaultSort || "overall");
      state.sortPinned = VALID_SORTS.has(nextSort);
      state.circleRole = VALID_ROLES.has(nextRole) ? nextRole : "all";
      state.circleHub = nextHub && HUB_ZONES.includes(nextHub) ? nextHub : "all";
      state.query = nextQuery ? nextQuery.trim() : "";
      state.page = 1;

      syncSearchUI();
      document.querySelectorAll(".sidebar-nav-item").forEach((tab) => {
        const active = tab.dataset.view === state.view;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.setAttribute("tabindex", active ? "0" : "-1");
      });

      renderDirectory();

      if (nextEventId && dataset.byId.has(nextEventId)) {
        if (state.activeEventId !== nextEventId) openDrawer(nextEventId, { syncHash: false });
      } else if (nextCircleId && dataset.circlesById.has(nextCircleId)) {
        if (state.activeCircleId !== nextCircleId) openCircleDrawer(nextCircleId, { syncHash: false });
      } else if (fromHashChange && (state.activeEventId || state.activeCircleId)) {
        closeDrawer({ syncHash: false });
      }
      return true;
    } finally {
      isApplyingHash = false;
    }
  }

  function setView(view, { syncHash = true } = {}) {
    const valid = VALID_VIEWS.has(view) ? view : "featured";
    state.view = valid;
    state.page = 1;
    if (!state.sortPinned) {
      state.sort = VIEW_META[valid]?.defaultSort || "overall";
    }
    closeAllPopovers();
    setMobileSidebarOpen(false);

    document.querySelectorAll(".sidebar-nav-item").forEach((tab) => {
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
    state.timeFilter = "all";
    state.fee = "all";
    state.category = "all";
    state.query = "";
    state.sortPinned = false;
    state.sort = VIEW_META[state.view]?.defaultSort || "overall";
    state.circleRole = "all";
    state.circleHub = "all";
    state.page = 1;

    syncSearchUI();
    closeAllPopovers();
    renderDirectory();
    syncHashFromState();
  }

  function getFocusableInDrawer(drawer) {
    return Array.from(
      drawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }

  /* ------------------------------------------------------------------------
     Event Binding & Boot
     ------------------------------------------------------------------------ */
  function bindEvents() {
    const toggleTheme = () => {
      const current = document.documentElement.getAttribute("data-theme");
      applyTheme(current === "dark" ? "light" : "dark");
    };
    document.getElementById("theme-toggle")?.addEventListener("click", toggleTheme);
    document.getElementById("mobile-theme-toggle")?.addEventListener("click", toggleTheme);

    document.getElementById("sidebar-open-btn")?.addEventListener("click", () => setMobileSidebarOpen(true));
    document.getElementById("sidebar-close-btn")?.addEventListener("click", () => setMobileSidebarOpen(false));
    document.getElementById("sidebar-backdrop")?.addEventListener("click", () => setMobileSidebarOpen(false));

    document.querySelectorAll("[data-brand-home]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        setView("featured");
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    const freshnessClose = document.getElementById("freshness-close");
    const freshnessBanner = document.getElementById("freshness-banner");
    if (freshnessClose && freshnessBanner) {
      freshnessClose.addEventListener("click", () => { freshnessBanner.hidden = true; });
    }

    // Sidebar primary nav tabs
    document.querySelectorAll(".sidebar-nav-item").forEach((tab) => {
      tab.addEventListener("click", () => setView(tab.dataset.view || "featured"));
    });

    // Category pills
    document.getElementById("category-pills")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".category-pill");
      if (!btn) return;
      state.category = btn.dataset.category || "all";
      state.page = 1;
      renderDirectory();
      syncHashFromState();
    });

    // Ecosystem filter bar
    document.getElementById("ecosystem-filter-bar")?.addEventListener("click", (e) => {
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

    // Toolbar custom popovers (Time, Fee, Sort)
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
        if (name === "time" && VALID_TIME_FILTERS.has(val)) {
          state.timeFilter = val;
        } else if (name === "fee" && VALID_FEES.has(val)) {
          state.fee = val;
        } else if (name === "sort" && VALID_SORTS.has(val)) {
          state.sort = val;
          state.sortPinned = true;
        } else {
          return;
        }
        state.page = 1;
        closeAllPopovers();
        renderDirectory();
        syncHashFromState();
      });
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".popover-wrap")) closeAllPopovers();
    });

    document.getElementById("reset-filters")?.addEventListener("click", resetAllFilters);

    // Search input (debounced 150ms)
    const searchInput = document.getElementById("search-input");
    const searchClear = document.getElementById("search-clear");
    const kbd = document.getElementById("command-kbd");
    searchInput?.addEventListener("input", () => {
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
    searchClear?.addEventListener("click", () => {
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

    // Pagination
    document.getElementById("pagination-bar")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-page]");
      if (!btn || btn.disabled) return;
      const nextPage = Number(btn.dataset.page);
      if (!Number.isFinite(nextPage) || nextPage === state.page) return;
      state.page = nextPage;
      renderDirectory();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Main content root clicks & keyboard
    const timelineRoot = document.getElementById("timeline-root");
    if (timelineRoot) {
      timelineRoot.addEventListener("click", (e) => {
        const saveBtn = e.target.closest("[data-save-id]");
        if (saveBtn) {
          e.stopPropagation();
          toggleSaved(saveBtn.dataset.saveId);
          return;
        }
        const iceBtn = e.target.closest("[data-icebreaker-id]");
        if (iceBtn) {
          e.stopPropagation();
          const circle = dataset.circlesById.get(iceBtn.dataset.icebreakerId);
          if (circle) copyPlainText(circle.icebreaker, `已复制「${circle.name}」破冰话术`);
          return;
        }
        if (e.target.closest("a[data-stop-card], a")) {
          e.stopPropagation();
          return;
        }
        const actionBtn = e.target.closest("[data-action]");
        if (actionBtn) {
          if (actionBtn.dataset.action === "reset-filters") resetAllFilters();
          else if (actionBtn.dataset.action === "go-featured") setView("featured");
          return;
        }
        const circleCard = e.target.closest("[data-circle-id]");
        if (circleCard) {
          openCircleDrawer(circleCard.dataset.circleId);
          return;
        }
        const eventCard = e.target.closest("[data-event-id]");
        if (eventCard) openDrawer(eventCard.dataset.eventId);
      });

      timelineRoot.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        if (e.target.closest("button, a")) return;
        const circleCard = e.target.closest("[data-circle-id]");
        if (circleCard) {
          e.preventDefault();
          openCircleDrawer(circleCard.dataset.circleId);
          return;
        }
        const eventCard = e.target.closest("[data-event-id]");
        if (eventCard) {
          e.preventDefault();
          openDrawer(eventCard.dataset.eventId);
        }
      });
    }

    // Drawer save & close
    document.getElementById("drawer-save-btn")?.addEventListener("click", () => {
      if (state.activeEventId) toggleSaved(state.activeEventId);
    });
    document.getElementById("drawer-close")?.addEventListener("click", () => closeDrawer());
    document.getElementById("drawer-backdrop")?.addEventListener("click", () => closeDrawer());

    // Back-to-top
    const backTop = document.getElementById("back-to-top");
    if (backTop) {
      const onScroll = () => backTop.classList.toggle("is-visible", window.scrollY > 300);
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
      backTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    }

    window.addEventListener("hashchange", () => applyStateFromHash({ fromHashChange: true }));

    // Keyboard shortcuts & focus trap
    document.addEventListener("keydown", (e) => {
      const isDrawerOpen = Boolean(state.activeEventId || state.activeCircleId);
      if (e.key === "Tab" && isDrawerOpen) {
        const drawer = document.getElementById("detail-drawer");
        if (drawer) {
          const focusables = getFocusableInDrawer(drawer);
          if (!focusables.length) {
            e.preventDefault();
            drawer.focus();
            return;
          }
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === drawer || !drawer.contains(document.activeElement))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) {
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
        } else if (state.sidebarOpen) {
          setMobileSidebarOpen(false);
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

  function formatBeijingTimeHHMM(isoStr) {
    if (!isoStr || typeof isoStr !== "string") return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Shanghai",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(d);
      const hh = parts.find((p) => p.type === "hour")?.value || "";
      const mm = parts.find((p) => p.type === "minute")?.value || "";
      return hh && mm ? `${hh === "24" ? "00" : hh}:${mm}` : "";
    } catch {
      return "";
    }
  }

  function hydrateMeta() {
    const navMeta = document.getElementById("nav-meta");
    const footerMeta = document.getElementById("footer-meta");
    const freshnessBanner = document.getElementById("freshness-banner");
    const freshnessText = document.getElementById("freshness-text");

    const shortDate = dataset.beijingDate ? dataset.beijingDate.slice(5) : "--";
    const hhmm = formatBeijingTimeHHMM(dataset.generatedAt);
    const shortStamp = hhmm ? `${shortDate} ${hhmm}` : shortDate;
    const fullStamp = hhmm ? `${dataset.beijingDate} ${hhmm}` : dataset.beijingDate;
    if (navMeta) {
      navMeta.textContent = `更新于 ${shortStamp}`;
      navMeta.title = "每 4 小时自动同步（00:00 / 04:00 / 08:00 / 12:00 / 16:00 / 20:00）";
    }
    if (footerMeta) {
      footerMeta.textContent = `更新于 ${fullStamp} · 每 4 小时自动同步（00/04/08/12/16/20点）· 支持一键导出 .ics 日历`;
    }

    if (freshnessBanner && freshnessText) {
      if (dataset.dataDate && dataset.staleDays > 2) {
        freshnessText.textContent = `数据快照更新于 ${dataset.dataDate}（距今已 ${dataset.staleDays} 天），已按今日北京时间（${dataset.todayBeijing}）自动过滤过期场次，具体时间请以原文为准。`;
        freshnessBanner.hidden = false;
      } else {
        freshnessBanner.hidden = true;
      }
    }
  }

  function boot() {
    initTheme();
    savedIds = loadSavedIds();
    const raw = window.__HANGJIAN_LIVE__ && typeof window.__HANGJIAN_LIVE__ === "object"
      ? window.__HANGJIAN_LIVE__
      : {};
    dataset = normalizeDataset(raw);

    hydrateMeta();
    bindEvents();

    const appliedHash = applyStateFromHash({ fromHashChange: false });
    if (!appliedHash) {
      setView("featured", { syncHash: false });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
