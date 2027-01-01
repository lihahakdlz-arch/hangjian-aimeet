/* ==========================================================================
   杭见 · AIMEET — 宋瓷光影 × 钱塘夜潮 交互引擎 (Zero-build Vanilla JS)
   Works on https:// GitHub Pages, http:// local server, and file://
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
    date: "时间先后",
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
      title: "在杭州，遇见值得亲临的 AI\u00A0现场",
      subtitle: "每 4 小时多源交叉核验 · 精选来自官方与核心社区的高分线下活动",
      defaultSort: "overall"
    },
    network: {
      title: "圈子构建 · 商务拓展与高互动现场",
      subtitle: "专为拓展杭州同龄人圈子与商业合作筛选 · 覆盖创始人局、跨境增长、产业大展与组队共创",
      defaultSort: "date"
    },
    all: {
      title: "全部日程",
      subtitle: "官方报名页、社媒定档活动与未定档线索统一流，按时间脉络展开",
      defaultSort: "date"
    },
    past: {
      title: "近期回顾",
      subtitle: "近期已结束的线下活动档案，点击可查复盘与主办方信息",
      defaultSort: "date"
    },
    ecosystem: {
      title: "杭州生态",
      subtitle: "直连生态合作方、同频共创人与活跃社区主理人，点击星图按片区筛选",
      defaultSort: "overall"
    },
    saved: {
      title: "我的收藏",
      subtitle: "保存在当前浏览器的关注清单，随时回看、导出日历或前往报名",
      defaultSort: "overall"
    },
    scoring: {
      title: "评分机制",
      subtitle: "四道青瓷信号漏斗 · 防通胀封顶与过滤红线完全透明",
      defaultSort: "overall"
    }
  };

  const CIRCLE_SCENE_META = [
    { key: "all", label: "全部" },
    { key: "founder", label: "创始人与小局" },
    { key: "growth", label: "跨境与品牌增长" },
    { key: "industry", label: "产业与大展" },
    { key: "co-build", label: "组队共创" }
  ];

  const VALID_VIEWS = new Set(["featured", "network", "all", "past", "ecosystem", "saved", "scoring"]);
  const VALID_CIRCLE_SCENES = new Set(["all", "founder", "growth", "industry", "co-build"]);
  const VALID_TIME_FILTERS = new Set(["all", "this-week", "next-week", "tbd"]);
  const VALID_FEES = new Set(["all", "免费", "收费"]);
  const VALID_SORTS = new Set(["overall", "date", "knowledge", "collab"]);
  const VALID_ROLES = new Set(["all", "ecosystem", "peer", "host"]);
  const VALID_INTENTS = new Set(["all", "knowledge", "collab"]);

  const state = {
    view: "featured",       // featured | all | past | ecosystem | saved | scoring
    city: "all",            // reserved for future multi-city support
    hub: "all",             // all | HUB_ZONES...
    intent: "all",          // all | knowledge | collab
    intentPreset: "all",    // all | week-free | knowledge | collab | closed
    timeFilter: "all",      // all | this-week | next-week | tbd
    fee: "all",             // all | 免费 | 收费
    category: "all",
    circleScene: "all",     // all | founder | growth | industry | co-build
    sort: "overall",        // overall | date | knowledge | collab
    sortPinned: false,
    query: "",
    page: 1,
    circleRole: "all",      // all | ecosystem | peer | host
    activeEventId: null,
    activeCircleId: null,
    mobileNavOpen: false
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
  let petWhisperTimer = null;
  let conciergeOpen = false;
  let conciergeScenario = "free";
  let searchDebounceTimer = null;
  let lastFocusedBeforeDrawer = null;
  let isApplyingHash = false;
  const prefersReducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const PET_HUB_ANCHORS = {
    all: { left: 86, top: 72, faceLeft: true },
    良渚: { left: 52, top: 19, faceLeft: true },
    未来科技城: { left: 36, top: 68, faceLeft: true },
    "云谷·西湖": { left: 66, top: 53, faceLeft: true },
    钱江新城: { left: 85, top: 63, faceLeft: false },
    滨江高新: { left: 42, top: 82, faceLeft: false },
    其他片区: { left: 40, top: 82, faceLeft: true }
  };

  function getMascotAssetSrc() {
    if (typeof window.__HANGJIAN_MASCOT__ === "string" && window.__HANGJIAN_MASCOT__) {
      return window.__HANGJIAN_MASCOT__;
    }
    return "./assets/mascot-xiaochao.png";
  }

  function resolveEventCover(ev) {
    const manifest = window.__HANGJIAN_COVERS__ && typeof window.__HANGJIAN_COVERS__ === "object"
      ? window.__HANGJIAN_COVERS__
      : null;
    const localSrc = manifest && ev && ev.id && typeof manifest[ev.id] === "string"
      ? manifest[ev.id]
      : "";
    const extSrc = safeExternalUrl(ev?.coverUrl);
    if (localSrc) {
      return { primary: localSrc, fallback: extSrc && extSrc !== localSrc ? extSrc : "" };
    }
    return { primary: extSrc, fallback: "" };
  }

  function renderCategoryIconSvg(category, size = 13) {
    const cat = String(category || "");
    let inner = '<circle cx="8" cy="8" r="4.8" stroke="currentColor" stroke-width="1.45"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/>';
    if (cat.includes("实操") || cat.includes("工作坊")) {
      inner = '<path d="M3.2 5L6.6 8L3.2 11M8.2 11H12.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (cat.includes("黑客松") || cat.includes("Demo")) {
      inner = '<path d="M9.1 1.9L4.1 8.8H8L6.9 14.1L11.9 7.2H8L9.1 1.9Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>';
    } else if (cat.includes("创始人") || cat.includes("主理人")) {
      inner = '<circle cx="6" cy="8" r="3.4" stroke="currentColor" stroke-width="1.4"/><circle cx="10" cy="8" r="3.4" stroke="currentColor" stroke-width="1.4"/>';
    } else if (cat.includes("峰会") || cat.includes("产业") || cat.includes("商业")) {
      inner = '<path d="M2.5 13H13.5M4 13V8.2M8 13V4.4M12 13V6.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
    } else if (cat.includes("沙龙") || cat.includes("学术") || cat.includes("跨界")) {
      inner = '<path d="M2.8 4.2H13.2V10.6H7.2L4 13V10.6H2.8V4.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>';
    }
    return `<svg class="cat-mini-ico" viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" aria-hidden="true">${inner}</svg>`;
  }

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
    } catch {}
    return new Set();
  }

  function persistSavedIds() {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(Array.from(savedIds)));
    } catch {}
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
    if (next) {
      document.querySelectorAll(`[data-save-id]`).forEach((btn) => {
        if (btn.dataset.saveId === id) {
          btn.classList.remove("is-popping");
          void btn.offsetWidth;
          btn.classList.add("is-popping");
          setTimeout(() => btn.classList.remove("is-popping"), 460);
        }
      });
      triggerPetReaction("happy", "已帮你收进「我的收藏」啦～", true);
    }
    if (state.view === "saved") {
      renderDirectory();
    }
    return next;
  }

  function updateSavedCountUI() {
    let validCount = 0;
    for (const id of savedIds) {
      if (dataset.byId.has(id)) validCount++;
    }
    const countEl = document.getElementById("count-saved");
    if (countEl) countEl.textContent = String(validCount);
    document.querySelectorAll('[data-mirror-count="saved"]').forEach((el) => {
      el.textContent = String(validCount);
    });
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
        ? "关注前沿技术与一线实操的开发者与产品实践者"
        : primaryIntent === "collab"
          ? "寻找业务合作、项目对接与同行人脉的创业者与主理人"
          : "兼顾认知拓展与杭州本地圈层链接的科技与创业从业者"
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

    // SINGLE SOURCE OF TRUTH: publishBucket === "featured"
    const featured = allActive
      .filter((ev) => !ev.isPast && ev.publishBucket === "featured")
      .sort((a, b) => compareFeaturedSmart(a, b, todayBeijing));

    const network = allActive.filter((ev) => !ev.isPast && Boolean(ev.circleFit));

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
        icebreaker: c.icebreaker || `哈喽！在杭见看到「${c.name || "你们的圈子"}」，我目前也在杭州关注 AI 与生态合作，有空方便约杯咖啡认识一下吗？`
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
      network,
      past,
      circles,
      byId,
      circlesById
    };
  }

  /* ------------------------------------------------------------------------
     Filtering, Intent Presets & Sorting
     ------------------------------------------------------------------------ */
  function getViewBaseList() {
    if (state.view === "featured") return dataset.featured;
    if (state.view === "network") return dataset.network || [];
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

  function matchesEventFilters(ev, { ignoreCategory = false, ignoreHub = false, ignoreScene = false } = {}) {
    if (state.view !== "past" && state.timeFilter !== "all") {
      if (state.timeFilter === "tbd") {
        if (!ev.isUndated) return false;
      } else if (ev._weekBucket !== state.timeFilter) {
        return false;
      }
    }

    if (state.city !== "all" && (ev.city || "杭州") !== state.city) return false;
    if (!ignoreHub && state.hub !== "all" && ev.hubZone !== state.hub) return false;
    if (state.fee !== "all" && ev.feeType !== state.fee) return false;

    if (state.intent === "knowledge" && ev.primaryIntent === "collab" && ev.knowledgeScore < 72) return false;
    if (state.intent === "collab" && ev.primaryIntent === "knowledge" && ev.collabScore < 72) return false;

    if (state.view === "network") {
      if (!ignoreScene && state.circleScene !== "all" && ev.circleScene !== state.circleScene) return false;
    } else if (!ignoreCategory && state.category !== "all" && ev.category !== state.category) {
      return false;
    }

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

  function applyIntentPreset(preset) {
    state.intentPreset = preset || "all";
    state.page = 1;
    if (preset === "week-free") {
      state.timeFilter = "this-week";
      state.fee = "免费";
      state.intent = "all";
      state.category = "all";
      state.sort = "overall";
      state.sortPinned = false;
    } else if (preset === "knowledge") {
      state.timeFilter = "all";
      state.fee = "all";
      state.intent = "knowledge";
      state.category = "all";
      state.sort = "knowledge";
      state.sortPinned = true;
    } else if (preset === "collab") {
      state.timeFilter = "all";
      state.fee = "all";
      state.intent = "collab";
      state.category = "all";
      state.sort = "collab";
      state.sortPinned = true;
    } else if (preset === "closed") {
      state.timeFilter = "all";
      state.fee = "all";
      state.intent = "all";
      state.category = "创始人·主理人局";
      state.sort = "overall";
      state.sortPinned = false;
      if (state.view === "featured") {
        const hasInFeatured = dataset.featured.some((e) => e.category === "创始人·主理人局");
        if (!hasInFeatured) {
          state.view = "all";
          syncNavTabsUI();
          showToast("已为你切至「全部日程」查看主理人·闭门局");
        }
      }
    } else {
      state.intentPreset = "all";
      state.timeFilter = "all";
      state.fee = "all";
      state.intent = "all";
      state.category = "all";
      state.sortPinned = false;
      state.sort = VIEW_META[state.view]?.defaultSort || "overall";
    }
    syncIntentChipsUI();
    renderDirectory();
    syncHashFromState();
  }

  function syncIntentChipsUI() {
    document.querySelectorAll("[data-intent-preset]").forEach((btn) => {
      const active = btn.dataset.intentPreset === state.intentPreset;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  /* ------------------------------------------------------------------------
     Hangzhou 6-Hub Constellation Map Sync & Hover Bridge
     ------------------------------------------------------------------------ */
  function renderHangzhouMapCounts(pool) {
    const counts = new Map(HUB_ZONES.map((h) => [h, 0]));
    for (const item of pool) {
      const h = HUB_ZONES.includes(item.hubZone) ? item.hubZone : "其他片区";
      counts.set(h, (counts.get(h) || 0) + 1);
    }

    document.querySelectorAll("[data-hub-count]").forEach((el) => {
      const h = el.dataset.hubCount;
      el.textContent = String(counts.get(h) || 0);
    });

    document.querySelectorAll("[data-map-hub]").forEach((btn) => {
      const hub = btn.dataset.mapHub;
      const isActive = state.hub === hub;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
      if (hub !== "all") {
        btn.classList.toggle("is-empty", (counts.get(hub) || 0) === 0 && !isActive);
      }
    });

    const labelEl = document.getElementById("map-active-label");
    if (labelEl) {
      if (state.hub === "all") {
        const activeZones = HUB_ZONES.filter((h) => (counts.get(h) || 0) > 0).length;
        labelEl.textContent = `全城 ${activeZones || HUB_ZONES.length} 片区 · ${pool.length}`;
      } else {
        labelEl.textContent = `已选：${state.hub}（${counts.get(state.hub) || 0}）`;
      }
    }

    movePetToHub(state.hub, { hop: false });
    updateConciergeNearbyLabel();
  }

  function highlightMapHub(hubZone, on) {
    document.querySelectorAll("[data-map-hub]").forEach((btn) => {
      if (btn.dataset.mapHub === hubZone && hubZone !== "all") {
        btn.classList.toggle("is-hover-pulse", Boolean(on));
      } else if (!on) {
        btn.classList.remove("is-hover-pulse");
      }
    });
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
    const uid = `${ev.id.replace(/[^a-zA-Z0-9_-]/g, "")}@hangjian.local`;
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
      "PRODID:-//Hangjian AIMEET//Hangzhou Events//ZH",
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
    const safeName = (ev.cleanTitle || ev.title).replace(/[\\/:*?"<>|]/g, "").slice(0, 32) || "hangjian-event";
    a.href = url;
    a.download = `杭见-${ev.date}-${safeName}.ics`;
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
      `【杭见 · AIMEET】${ev.cleanTitle || ev.title}`,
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
      `【杭见 · 近期回顾】${ev.cleanTitle || ev.title}`,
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
     SVG Micro-Renderers & Procedural Celadon/Night-Tide Cover Art
     ------------------------------------------------------------------------ */
  function renderChevronSvg(cls) {
    return `<svg class="${cls}" viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderClockSvg() {
    return `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.45"/><path d="M8 4.8V8.1L10.3 9.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderPinSvg() {
    return `<svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" aria-hidden="true"><path d="M8 13.8S12.5 9.8 12.5 6.4a4.5 4.5 0 1 0-9 0C3.5 9.8 8 13.8 8 13.8Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.4" r="1.4" fill="currentColor"/></svg>`;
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
        <span class="source-dot" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  function renderRoleBadge(roleType) {
    const key = ["ecosystem", "peer", "host"].includes(roleType) ? roleType : "host";
    const label = ROLE_LABELS[key] || "社区主理人";
    return `
      <span class="role-badge">
        <span class="role-dot role-dot--${key}" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
      </span>
    `;
  }

  function getIntentTagMeta(ev, isLong = false) {
    if (ev.primaryIntent === "knowledge") {
      return { cls: "intent-tag", label: isLong ? "拓视野首选" : "拓视野" };
    }
    if (ev.primaryIntent === "collab") {
      return { cls: "intent-tag", label: isLong ? "找合作首选" : "找合作" };
    }
    return { cls: "intent-tag", label: isLong ? "双高精选" : "双高" };
  }

  function pickArtPalette(ev) {
    const hub = ev.hubZone || "";
    const cat = ev.category || "";
    if (hub === "云谷·西湖") return "lake";
    if (hub === "良渚") return "jade";
    if (hub === "滨江高新") return "celadon";
    if (hub === "未来科技城") return "ink";
    if (cat === "创始人·主理人局") return "dusk";
    return "celadon";
  }

  function renderProceduralArtCover(ev) {
    const palette = pickArtPalette(ev);
    const bigDate = ev.isUndated ? "待定" : formatDotDate(ev.date);
    const hubText = ev.hubZone || "杭州";
    return `
      <div class="poster-art poster-art--${palette}" aria-hidden="true">
        <svg class="poster-art-arc" viewBox="0 0 220 120" fill="none">
          <path d="M12 106C62 18 158 18 208 106" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" />
          <path d="M0 108H220" stroke="#FFFFFF" stroke-width="1" opacity="0.45" />
          <circle cx="110" cy="84" r="5.5" fill="#FFFFFF" opacity="0.72" />
        </svg>
        <span class="poster-art-hub">${escapeHtml(hubText)}</span>
        <span class="poster-art-date">${escapeHtml(bigDate)}</span>
        <span class="poster-art-icon-badge">${renderCategoryIconSvg(ev.category, 20)}</span>
      </div>
    `;
  }

  function renderEventMedia(ev, { compact = false, sheet = false, eager = false, overlayHtml = "" } = {}) {
    const { primary, fallback } = resolveEventCover(ev);
    const cls = compact
      ? "poster-media poster-media--thumb"
      : sheet
        ? "poster-media poster-media--sheet"
        : "poster-media";
    const isHttpPrimary = /^https?:\/\//i.test(primary);
    const refAttr = isHttpPrimary ? ` referrerpolicy="no-referrer"` : "";
    const fallbackAttr = fallback ? ` data-fallback-src="${escapeHtml(fallback)}"` : "";
    const loadAttrs = eager ? `loading="eager" fetchpriority="high" decoding="async"` : `loading="lazy" decoding="async"`;
    return `
      <div class="${cls}">
        ${renderProceduralArtCover(ev)}
        ${primary ? `<img class="poster-img" src="${escapeHtml(primary)}" alt="" ${loadAttrs}${refAttr}${fallbackAttr} />` : ""}
        ${overlayHtml}
      </div>
    `;
  }

  function hydratePosterImages(container) {
    if (!container) return;
    container.querySelectorAll(".poster-img").forEach((img) => {
      if (img.dataset.bound === "1") return;
      img.dataset.bound = "1";
      const markLoaded = () => {
        img.classList.add("is-loaded");
        img.closest(".poster-media")?.classList.add("has-img");
      };
      const onLoad = () => {
        if (img.naturalWidth > 0) {
          markLoaded();
        } else {
          onError();
        }
      };
      const onError = () => {
        const fb = img.dataset.fallbackSrc || "";
        if (fb && img.dataset.triedFallback !== "1") {
          img.dataset.triedFallback = "1";
          img.removeAttribute("data-fallback-src");
          img.referrerPolicy = "no-referrer";
          img.src = fb;
          return;
        }
        img.remove();
      };
      img.addEventListener("load", onLoad);
      img.addEventListener("error", onError);
      if (img.complete) {
        if (img.naturalWidth > 0) {
          markLoaded();
        } else if (/^data:/i.test(img.getAttribute("src") || "")) {
          onError();
        } else if (typeof img.decode === "function") {
          img.decode().then(markLoaded).catch(onError);
        }
      }
    });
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

  function renderTrustLabel(ev) {
    const tierLabel = ev.tierLabel || (ev.tier === "A" ? "官方" : ev.tier === "B" ? "社区" : ev.tier === "D" ? "社媒" : "媒体");
    const altCount = Array.isArray(ev.altSources) ? ev.altSources.length : 0;
    return altCount > 0 ? `${tierLabel} · ${altCount + 1}源核验` : `${tierLabel}信源`;
  }

  /* ------------------------------------------------------------------------
     Card & Row Renderers (Clean Text-Only Preview Cards + Timeline Rows)
     ------------------------------------------------------------------------ */
  function renderPosterCard(ev, rankIdx) {
    const isLead = rankIdx === 0;
    const headline = ev.cleanTitle || ev.title;
    const summaryText = ev.summary || ev.recommendReason || ev.audienceHint || "";
    const locText = formatConciseLocation(ev);
    const today = dataset.todayBeijing || getTodayBeijing();
    const dDiff = !ev.isUndated ? diffDays(ev.date, today) : 999;
    const isOngoing = !ev.isPast && !ev.isUndated && ev.date < today && (ev.effectiveEndDate || ev.date) >= today;

    let sealHtml = "";
    if (isOngoing) sealHtml = `<span class="seal-pill">进行中</span>`;
    else if (dDiff === 0) sealHtml = `<span class="seal-pill">今天</span>`;
    else if (isLead) sealHtml = `<span class="seal-pill">NO.01</span>`;

    const timeRange = getEventTimeRange(ev);
    const dateRangeLabel = ev.effectiveEndDate && ev.effectiveEndDate > ev.date
      ? `${formatDotDate(ev.date)}–${formatDotDate(ev.effectiveEndDate)}`
      : formatDotDate(ev.date);
    const dateSpan = ev.isUndated
      ? (ev.timeHint || "日期待定")
      : `${dateRangeLabel} ${getWeekdayCn(ev.date)}${timeRange ? " · " + timeRange : ""}`;

    return `
      <article
        class="poster-card${isLead ? " poster-card--lead" : ""}"
        style="--stagger:${rankIdx}"
        data-event-id="${escapeHtml(ev.id)}"
        data-hub-zone="${escapeHtml(ev.hubZone)}"
        tabindex="0"
        role="button"
        aria-label="查看精选活动详情：${escapeHtml(headline)}"
      >
        <div class="poster-card-head">
          <div class="poster-tags-left">
            ${sealHtml}
            <span class="poster-cat-pill">${renderCategoryIconSvg(ev.category, 12)}<span>${escapeHtml(ev.category)}</span></span>
          </div>
          <div class="poster-head-right">
            <span class="poster-score-pill" title="综合推荐分">${ev.overallScore} 分</span>
            ${renderBookmarkBtn(ev.id)}
          </div>
        </div>

        <h3 class="poster-title">${escapeHtml(headline)}</h3>
        ${summaryText ? `<p class="poster-desc">${escapeHtml(summaryText)}</p>` : ""}

        <div class="poster-facts">
          <div class="poster-fact-row poster-fact-row--time">${renderClockSvg()}<span>${escapeHtml(dateSpan)}</span></div>
          <div class="poster-fact-row" title="${escapeHtml(locText)}">${renderPinSvg()}<span>${escapeHtml(locText)}</span></div>
        </div>

        <div class="poster-foot">
          <span class="poster-trust">${escapeHtml(renderTrustLabel(ev))}</span>
          <span class="poster-more-hint">查看详情与报名通道 →</span>
        </div>
      </article>
    `;
  }

  function renderExpandedEventRow(ev, idx = 0) {
    const headline = ev.cleanTitle || ev.title;
    const summaryText = ev.summary || ev.recommendReason || ev.audienceHint || "";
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

    const highCls = ev.overallScore >= 85 ? " score-numeral--high" : "";

    return `
      <article
        class="event-card-row${isPastRow ? " event-card-row--past" : ""}"
        style="--stagger:${idx}"
        data-event-id="${escapeHtml(ev.id)}"
        data-hub-zone="${escapeHtml(ev.hubZone)}"
        tabindex="0"
        role="button"
        aria-label="查看活动详情：${escapeHtml(headline)}"
      >
        <div class="row-time-col">${timeColHtml}</div>

        <div class="row-main-col">
          <h4 class="row-title">${escapeHtml(headline)}</h4>
          ${summaryText ? `<p class="row-summary">${escapeHtml(summaryText)}</p>` : ""}
          <div class="row-meta-line">
            <span title="${escapeHtml(locText)}">${escapeHtml(locText)}</span>
            ${!isPastRow ? `<span class="meta-sep" aria-hidden="true">·</span><span>${escapeHtml(feeText)}</span>` : ""}
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(renderTrustLabel(ev))}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="row-cat-chip">${renderCategoryIconSvg(ev.category, 12)}<span>${escapeHtml(ev.category)}</span></span>
            ${state.view === "network" && ev.circleHint ? `<span class="circle-fit-chip">${escapeHtml(ev.circleHint)}</span>` : ""}
          </div>
        </div>

        <div class="row-right-col">
          <span class="score-numeral--row${highCls}" title="综合推荐分">
            <span class="score-numeral-val">${ev.overallScore}</span>
            <span class="score-numeral-unit">分</span>
          </span>
          ${renderBookmarkBtn(ev.id)}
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
        data-hub-zone="${escapeHtml(c.hubZone)}"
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
            <span class="meta-chip" title="人群：${escapeHtml(c.crowd)}">${renderUsersSvg()}<span>${escapeHtml(c.crowd)}</span></span>
            <span class="meta-chip" title="据点：${escapeHtml(c.coffeeSpots)}">${renderPinSvg()}<span>${escapeHtml(c.coffeeSpots)}</span></span>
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
     Filter Bars, Pagination & Main Directory Render
     ------------------------------------------------------------------------ */
  function renderCategoryPills(baseList) {
    const container = document.getElementById("category-pills");
    if (!container) return;

    if (state.view === "network") {
      const filteredForCounts = baseList.filter((ev) => matchesEventFilters(ev, { ignoreScene: true }));
      const counts = new Map();
      for (const ev of filteredForCounts) {
        if (ev.circleScene) counts.set(ev.circleScene, (counts.get(ev.circleScene) || 0) + 1);
      }
      container.innerHTML = CIRCLE_SCENE_META.map((sc) => {
        const count = sc.key === "all" ? filteredForCounts.length : (counts.get(sc.key) || 0);
        const active = state.circleScene === sc.key;
        return `
          <button
            type="button"
            class="category-pill${active ? " is-active" : ""}"
            data-circle-scene="${escapeHtml(sc.key)}"
            aria-pressed="${active ? "true" : "false"}"
          >
            <span>${escapeHtml(sc.label)}</span>
            <span class="category-pill-count">${count}</span>
          </button>
        `;
      }).join("");
      return;
    }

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
        class="category-pill${state.category === p.key ? " is-active" : ""}"
        data-category="${escapeHtml(p.key)}"
        aria-pressed="${state.category === p.key ? "true" : "false"}"
      >
        <span>${escapeHtml(p.label)}</span>
        <span class="category-pill-count">${p.count}</span>
      </button>
    `).join("");
  }

  function renderEcosystemRoleBar(queryMatched) {
    const rolePillsEl = document.getElementById("role-pills");
    if (!rolePillsEl) return;

    const rolePool = state.hub === "all"
      ? queryMatched
      : queryMatched.filter((c) => c.hubZone === state.hub);
    const roleCounts = { all: rolePool.length, ecosystem: 0, peer: 0, host: 0 };
    for (const c of rolePool) {
      if (roleCounts[c.roleType] != null) roleCounts[c.roleType]++;
    }

    rolePillsEl.innerHTML = ["all", "ecosystem", "peer", "host"].map((r) => `
      <button
        type="button"
        class="eco-filter-pill${state.circleRole === r ? " is-active" : ""}"
        data-role="${r}"
        aria-pressed="${state.circleRole === r ? "true" : "false"}"
      >
        ${r !== "all" ? `<span class="role-dot role-dot--${r}" aria-hidden="true"></span>` : ""}
        <span>${ROLE_LABELS[r]}</span>
        <span>${roleCounts[r]}</span>
      </button>
    `).join("");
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
        <div class="empty-mascot-wrap" aria-hidden="true">
          <img class="empty-mascot-img" src="${escapeHtml(getMascotAssetSrc())}" alt="" width="72" height="72" />
        </div>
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
      if (menu && !menu.hidden) {
        menu.classList.remove("is-open");
        if (prefersReducedMotion()) {
          menu.hidden = true;
        } else {
          setTimeout(() => {
            if (!menu.classList.contains("is-open")) menu.hidden = true;
          }, 135);
        }
      }
    });
  }

  function updateNavGlider() {
    const list = document.querySelector(".island-nav-list");
    const glider = document.getElementById("island-nav-glider");
    const activeTab = list?.querySelector(".island-nav-item.is-active");
    if (!list || !glider || !activeTab) return;
    const listRect = list.getBoundingClientRect();
    if (listRect.width === 0) return;
    const tabRect = activeTab.getBoundingClientRect();
    const x = tabRect.left - listRect.left;
    glider.style.width = `${tabRect.width}px`;
    glider.style.transform = `translateX(${x}px)`;
    glider.classList.add("is-ready");
  }

  function syncNavTabsUI() {
    document.querySelectorAll(".island-nav-item").forEach((tab) => {
      const active = tab.dataset.view === state.view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
    document.querySelectorAll(".mobile-nav-item").forEach((tab) => {
      tab.classList.toggle("is-active", tab.dataset.view === state.view);
    });
    requestAnimationFrame(updateNavGlider);
  }

  /* ------------------------------------------------------------------------
     Star-Map Mascot Cruising (青瓷小潮鲸 · 小潮) & Smart Concierge Popover
     ------------------------------------------------------------------------ */
  function hydrateMascotImages() {
    const src = getMascotAssetSrc();
    document.querySelectorAll("img[data-mascot-asset]").forEach((img) => {
      if (img.getAttribute("src") !== src) img.src = src;
    });
  }

  function showPetWhisper(text, durationMs = 3200) {
    const el = document.getElementById("hz-pet-whisper");
    const textEl = document.getElementById("hz-pet-whisper-text");
    if (!el || !textEl || !text || conciergeOpen) return;
    textEl.textContent = text;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("is-open"));
    clearTimeout(petWhisperTimer);
    petWhisperTimer = setTimeout(() => {
      el.classList.remove("is-open");
      setTimeout(() => {
        if (!el.classList.contains("is-open")) el.hidden = true;
      }, 170);
    }, durationMs);
  }

  function movePetToHub(hub, { hop = true } = {}) {
    const cruiser = document.getElementById("hz-pet-cruiser");
    if (!cruiser) return;
    const anchor = PET_HUB_ANCHORS[hub] || PET_HUB_ANCHORS.all;
    cruiser.style.left = `${anchor.left}%`;
    cruiser.style.top = `${anchor.top}%`;
    cruiser.classList.toggle("is-facing-left", Boolean(anchor.faceLeft));
    if (hop && !prefersReducedMotion()) {
      cruiser.classList.remove("is-hopping");
      void cruiser.offsetWidth;
      cruiser.classList.add("is-hopping");
      setTimeout(() => cruiser.classList.remove("is-hopping"), 680);
    }
  }

  function triggerPetReaction(kind = "happy", msg = "", forceMsg = false) {
    const cruiser = document.getElementById("hz-pet-cruiser");
    if (cruiser && !prefersReducedMotion()) {
      cruiser.classList.remove("is-hopping");
      void cruiser.offsetWidth;
      cruiser.classList.add("is-hopping");
      setTimeout(() => cruiser.classList.remove("is-hopping"), 680);
    }
    if (msg && (forceMsg || !conciergeOpen)) {
      showPetWhisper(msg);
    }
  }

  function spawnMapSonar(btn) {
    if (!btn || prefersReducedMotion()) return;
    const stage = btn.closest(".hz-map-stage");
    if (!stage || stage.scrollWidth > stage.clientWidth + 4) return;
    const ring = document.createElement("span");
    ring.className = "hz-sonar-ring";
    ring.style.left = btn.style.left || getComputedStyle(btn).left;
    ring.style.top = btn.style.top || getComputedStyle(btn).top;
    stage.appendChild(ring);
    setTimeout(() => ring.remove(), 700);
  }

  function updateConciergeNearbyLabel() {
    const tab = document.getElementById("concierge-tab-nearby");
    if (!tab) return;
    tab.textContent = state.hub !== "all" ? `就在${state.hub}` : "最快开场";
  }

  function getConciergeMatches(scenario) {
    const pool = dataset.allActive || [];
    if (scenario === "free") {
      return pool
        .filter((ev) => ev.feeType === "免费")
        .sort((a, b) => {
          const aw = a.weekBucket === "this-week" ? 1 : 0;
          const bw = b.weekBucket === "this-week" ? 1 : 0;
          if (bw !== aw) return bw - aw;
          const af = a.publishBucket === "featured" ? 1 : 0;
          const bf = b.publishBucket === "featured" ? 1 : 0;
          if (bf !== af) return bf - af;
          return (b.overallScore || 0) - (a.overallScore || 0);
        })
        .slice(0, 3);
    }
    if (scenario === "hands-on") {
      return pool
        .filter((ev) => ev.category === "实操工作坊" || ev.category === "黑客松·Demo")
        .sort((a, b) => ((b.knowledgeScore || 0) * 0.6 + (b.overallScore || 0) * 0.4) - ((a.knowledgeScore || 0) * 0.6 + (a.overallScore || 0) * 0.4))
        .slice(0, 3);
    }
    if (scenario === "collab") {
      return [...pool]
        .sort((a, b) => (b.collabScore || 0) - (a.collabScore || 0) || (b.overallScore || 0) - (a.overallScore || 0))
        .slice(0, 3);
    }
    // nearby / soonest
    if (state.hub !== "all") {
      return pool
        .filter((ev) => ev.hubZone === state.hub)
        .sort((a, b) => (b.overallScore || 0) - (a.overallScore || 0))
        .slice(0, 3);
    }
    return pool
      .filter((ev) => !ev.isUndated)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (b.overallScore || 0) - (a.overallScore || 0))
      .slice(0, 3);
  }

  function renderConcierge(scenario = conciergeScenario) {
    conciergeScenario = scenario;
    updateConciergeNearbyLabel();

    const today = dataset.todayBeijing || getTodayBeijing();
    const todayOrOngoing = (dataset.allActive || []).filter((ev) => {
      if (ev.isUndated) return false;
      const d = diffDays(ev.date, today);
      const ongoing = ev.date < today && (ev.effectiveEndDate || ev.date) >= today;
      return ongoing || d === 0;
    });
    const tomorrow = (dataset.allActive || []).filter((ev) => !ev.isUndated && diffDays(ev.date, today) === 1);
    const statusEl = document.getElementById("concierge-status");
    if (statusEl) {
      statusEl.textContent = todayOrOngoing.length
        ? `今日/进行中 ${todayOrOngoing.length} 场 · 精选 ${dataset.featured.length} 场`
        : tomorrow.length
          ? `明日 ${tomorrow.length} 场开场 · 精选 ${dataset.featured.length} 场`
          : `当前未结束精选 ${dataset.featured.length} 场 · 全部 ${dataset.allActive.length} 场`;
    }

    document.querySelectorAll("#concierge-scenarios .concierge-tab").forEach((tab) => {
      const active = tab.dataset.scenario === scenario;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });

    const listEl = document.getElementById("concierge-list");
    if (listEl) {
      const matches = getConciergeMatches(scenario);
      if (!matches.length) {
        listEl.innerHTML = `<div class="concierge-empty">当前筛选下暂无匹配场次，点下方「同步到主列表」浏览全城活动。</div>`;
      } else {
        listEl.innerHTML = matches.map((ev) => {
          const headline = ev.cleanTitle || ev.title;
          const dateTxt = ev.isUndated ? "日期待定" : `${formatDotDate(ev.date)} ${getWeekdayCn(ev.date)}`;
          const feeTxt = formatSafeFee(ev);
          const metaLine = `${dateTxt} · ${ev.hubZone || "杭州"} · ${feeTxt}`;
          return `
            <button type="button" class="concierge-item" data-concierge-event-id="${escapeHtml(ev.id)}">
              <span class="concierge-item-body">
                <span class="concierge-item-title">${escapeHtml(headline)}</span>
                <span class="concierge-item-meta">${escapeHtml(metaLine)}</span>
              </span>
              <span class="concierge-item-score">${ev.overallScore}分</span>
            </button>
          `;
        }).join("");
      }
    }

    const remBtn = document.getElementById("concierge-reminder");
    if (remBtn) {
      let validSaved = 0;
      for (const id of savedIds) {
        if (dataset.byId.has(id)) validSaved++;
      }
      if (validSaved > 0) {
        remBtn.textContent = `已收藏 ${validSaved} 场 · 去查看 / 导出 .ics`;
        remBtn.dataset.reminderAction = "saved";
        remBtn.dataset.reminderEventId = "";
      } else if (todayOrOngoing.length > 0) {
        remBtn.textContent = `提醒：今日 ${todayOrOngoing.length} 场进行中 · 看第一场`;
        remBtn.dataset.reminderAction = "event";
        remBtn.dataset.reminderEventId = todayOrOngoing[0].id;
      } else if (tomorrow.length > 0) {
        remBtn.textContent = `提醒：明日 ${tomorrow.length} 场开场 · 先看这场`;
        remBtn.dataset.reminderAction = "event";
        remBtn.dataset.reminderEventId = tomorrow[0].id;
      } else {
        remBtn.textContent = `查看全部 ${dataset.allActive.length} 场日程`;
        remBtn.dataset.reminderAction = "all";
        remBtn.dataset.reminderEventId = "";
      }
    }
  }

  function syncConciergeTriggersUI(open) {
    ["hz-pet-cruiser", "hz-ask-pill"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function openConcierge() {
    const pop = document.getElementById("concierge-popover");
    if (!pop) return;
    closeAllPopovers();
    const whisper = document.getElementById("hz-pet-whisper");
    if (whisper) {
      whisper.classList.remove("is-open");
      whisper.hidden = true;
    }
    conciergeOpen = true;
    renderConcierge(conciergeScenario);
    pop.hidden = false;
    syncConciergeTriggersUI(true);
    requestAnimationFrame(() => pop.classList.add("is-open"));
    triggerPetReaction("happy", "", false);
  }

  function closeConcierge() {
    const pop = document.getElementById("concierge-popover");
    if (!pop || !conciergeOpen) return;
    conciergeOpen = false;
    syncConciergeTriggersUI(false);
    pop.classList.remove("is-open");
    if (prefersReducedMotion()) {
      pop.hidden = true;
    } else {
      setTimeout(() => {
        if (!conciergeOpen) pop.hidden = true;
      }, 155);
    }
  }

  function applyConciergeScenarioToMain(scenario) {
    state.intentPreset = "all";
    state.intent = "all";
    state.timeFilter = "all";
    state.fee = "all";
    state.category = "all";
    state.sortPinned = false;
    if (scenario === "free") {
      state.view = "all";
      state.fee = "免费";
      state.sort = "overall";
      state.sortPinned = true;
    } else if (scenario === "hands-on") {
      state.view = "all";
      state.category = "实操工作坊";
      state.sort = "knowledge";
      state.sortPinned = true;
    } else if (scenario === "collab") {
      state.view = "all";
      state.sort = "collab";
      state.sortPinned = true;
    } else {
      state.view = "all";
      state.sort = state.hub !== "all" ? "overall" : "date";
      state.sortPinned = true;
    }
    state.page = 1;
    closeConcierge();
    syncNavTabsUI();
    renderDirectory();
    syncHashFromState();
    document.getElementById("timeline-root")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function initXiaojianPet() {
    hydrateMascotImages();
    movePetToHub(state.hub || "all", { hop: false });

    const toggleConcierge = (e) => {
      e.stopPropagation();
      if (conciergeOpen) closeConcierge();
      else openConcierge();
    };
    document.getElementById("hz-pet-cruiser")?.addEventListener("click", toggleConcierge);
    document.getElementById("hz-ask-pill")?.addEventListener("click", toggleConcierge);
    document.getElementById("concierge-close")?.addEventListener("click", () => closeConcierge());

    document.getElementById("concierge-scenarios")?.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-scenario]");
      if (!tab) return;
      renderConcierge(tab.dataset.scenario || "free");
    });

    document.getElementById("concierge-list")?.addEventListener("click", (e) => {
      const item = e.target.closest("[data-concierge-event-id]");
      if (!item) return;
      const evId = item.dataset.conciergeEventId;
      closeConcierge();
      openDrawer(evId);
    });

    document.getElementById("concierge-reminder")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const action = btn.dataset.reminderAction;
      closeConcierge();
      if (action === "saved") {
        setView("saved");
      } else if (action === "event" && btn.dataset.reminderEventId) {
        openDrawer(btn.dataset.reminderEventId);
      } else {
        setView("all");
      }
    });

    document.getElementById("concierge-apply-btn")?.addEventListener("click", () => {
      applyConciergeScenarioToMain(conciergeScenario);
    });
  }

  function renderDirectory() {
    const root = document.getElementById("timeline-root");
    const metaEl = document.getElementById("results-meta");
    const resetBtn = document.getElementById("reset-filters");
    const commandDock = document.getElementById("command-dock");
    const intentChipsEl = document.getElementById("intent-chips");
    const categoryPillsEl = document.getElementById("category-pills");
    const ecoFilterBarEl = document.getElementById("ecosystem-filter-bar");
    const filterStrip = document.getElementById("filter-strip");
    const timeWrap = document.getElementById("time-popover-wrap");
    const feeWrap = document.getElementById("fee-popover-wrap");
    const sortWrap = document.getElementById("sort-popover-wrap");
    const dockSep = commandDock?.querySelector(".dock-sep");
    const titleEl = document.getElementById("view-title");
    const subEl = document.getElementById("view-subtitle");
    if (!root) return;

    const viewInfo = VIEW_META[state.view] || VIEW_META.featured;
    if (titleEl) titleEl.textContent = viewInfo.title;
    if (subEl) subEl.textContent = viewInfo.subtitle;

    const isEcosystem = state.view === "ecosystem";
    const isPast = state.view === "past";
    const isScoring = state.view === "scoring";

    if (commandDock) commandDock.hidden = isScoring;
    if (intentChipsEl) intentChipsEl.hidden = isEcosystem || isPast || isScoring;
    if (categoryPillsEl) categoryPillsEl.hidden = isEcosystem || isScoring;
    if (ecoFilterBarEl) ecoFilterBarEl.hidden = !isEcosystem;
    if (filterStrip) filterStrip.hidden = isScoring;
    if (dockSep) dockSep.hidden = isEcosystem || isScoring;
    if (timeWrap) timeWrap.hidden = isEcosystem || isPast || isScoring;
    if (feeWrap) feeWrap.hidden = isEcosystem || isScoring;
    if (sortWrap) sortWrap.hidden = isEcosystem || isScoring;

    const setCount = (key, val) => {
      const el = document.getElementById(`count-${key}`);
      if (el) el.textContent = String(val);
      document.querySelectorAll(`[data-mirror-count="${key}"]`).forEach((m) => {
        m.textContent = String(val);
      });
    };
    setCount("featured", dataset.featured.length);
    setCount("network", (dataset.network || []).length);
    setCount("all", dataset.allActive.length);
    setCount("past", dataset.past.length);
    setCount("ecosystem", dataset.circles.length);
    updateSavedCountUI();
    syncToolbarPopoversUI();
    syncIntentChipsUI();

    // Scoring Principles View (4-stage Celadon Signal Funnel synced with live rules)
    if (isScoring) {
      if (resetBtn) resetBtn.hidden = true;
      renderPagination(0, 1, 0, 0);
      renderHangzhouMapCounts(dataset.allActive);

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

      const funnelFeaturedCount = f.featuredCount != null ? f.featuredCount : dataset.featured.length;
      const activeFeaturedDiff = funnelFeaturedCount !== dataset.featured.length
        ? `（当前未结束 ${dataset.featured.length} 场）`
        : "";
      if (metaEl) metaEl.textContent = `规则与采集引擎实时同步 · 本轮精选 ${funnelFeaturedCount} 场${activeFeaturedDiff}`;

      root.innerHTML = `
        <section class="celadon-funnel-sec" aria-label="四道青瓷信号漏斗">
          <div class="celadon-funnel">
            <article class="funnel-card">
              <div class="funnel-card-top">
                <span class="funnel-idx">01</span>
                <span class="funnel-num">${f.rawFetched ?? 0}</span>
              </div>
              <h3>多源全天候抓取</h3>
              <p>每 4 小时自动同步 Luma、联谱、活动行、魔搭与杭州核心社区。</p>
            </article>

            <article class="funnel-card">
              <div class="funnel-card-top">
                <span class="funnel-idx">02</span>
                <span class="funnel-num">${f.afterL1HardFilter ?? 0}</span>
              </div>
              <h3>L1 硬红线去噪</h3>
              <p>自动拦截纯线上直播、广告引流与非杭州记录（本轮过滤 ${f.droppedL1 ?? 0} 条）。</p>
            </article>

            <article class="funnel-card">
              <div class="funnel-card-top">
                <span class="funnel-idx">03</span>
                <span class="funnel-num">${f.afterL3Dedup ?? 0}</span>
              </div>
              <h3>L3 去重交叉核验</h3>
              <p>合并同场多源记录（合并 ${f.droppedDedup ?? 0} 条），保留全部核验来源链。</p>
            </article>

            <article class="funnel-card funnel-card--final">
              <div class="funnel-card-top">
                <span class="funnel-idx">04</span>
                <span class="funnel-num">${funnelFeaturedCount}</span>
              </div>
              <h3>精选现场发布</h3>
              <p>仅综合 ≥${featScore} 分、完整度 ≥${featComp}/5 且属官方/社区（A/B）源入精选。</p>
            </article>
          </div>
        </section>

        <section class="scoring-grid" aria-label="综合评分模型">
          <article class="scoring-card">
            <div class="scoring-kicker">01 · L0 信源分级与 L2 完整度</div>
            <h2 class="scoring-title">官方 / 社区 / 媒体 / 社媒（0–5 分）</h2>
            <p class="scoring-desc">按信源可信度分四级（A 官方报名页 · B 社区组织者 · C 媒体 RSS · D 社媒），并核查日期、时间段、具体场地、费用与直达报名链接 5 项核心要素。</p>
            <ul class="scoring-list">
              <li><strong>完整度 ≥ ${allComp}/5</strong>：才可进入「全部日程」正式流；</li>
              <li>多源同场自动合并并保留全部链接，以最高分级源为主入口。</li>
            </ul>
          </article>

          <article class="scoring-card">
            <div class="scoring-kicker">02 · L5 精选准入</div>
            <h2 class="scoring-title">什么活动能登上「精选现场」？</h2>
            <p class="scoring-desc">精选池严格只读取 <code>publishBucket === "featured"</code> 单一事实源，确保顶栏、首页与漏斗三处数量完全一致。</p>
            <ul class="scoring-list">
              <li>信息完整度 ≥ <strong>${featComp}/5</strong>，综合评分 ≥ <strong>${featScore} 分</strong>；</li>
              <li>信源为官方/社区（A/B），优先呈现未来 14 天内的线下现场。</li>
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

    // Ecosystem View (linked with Hangzhou 6-Hub Star Map)
    if (isEcosystem) {
      const hasEcoFilter = state.circleRole !== "all" || state.hub !== "all" || state.query !== "";
      if (resetBtn) resetBtn.hidden = !hasEcoFilter;

      const allCircles = dataset.circles || [];
      const q = state.query.toLowerCase();
      const queryMatched = q ? allCircles.filter((c) => (c._hay || "").includes(q)) : allCircles;
      const hubCountPool = state.circleRole === "all"
        ? queryMatched
        : queryMatched.filter((c) => c.roleType === state.circleRole);
      renderHangzhouMapCounts(hubCountPool);
      renderEcosystemRoleBar(queryMatched);

      const filteredCircles = queryMatched.filter((c) => {
        if (state.circleRole !== "all" && c.roleType !== state.circleRole) return false;
        if (state.hub !== "all" && c.hubZone !== state.hub) return false;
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
        metaEl.textContent = `共 ${totalItems} 家杭州生态伙伴${pageNote}`;
      }

      if (totalItems === 0) {
        renderPagination(0, 1, 0, 0);
        root.innerHTML = renderEmptyState(
          "当前筛选条件下暂无匹配的生态伙伴",
          "可以尝试在星图切换片区、更换角色，或清空搜索词。",
          "重置筛选"
        );
        return;
      }

      renderPagination(totalItems, totalPages, startIdx, endIdx);
      const pageItems = filteredCircles.slice(startIdx, endIdx);
      root.innerHTML = `
        <section class="list-section" aria-label="杭州生态名录">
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
    renderHangzhouMapCounts(baseList.filter((ev) => matchesEventFilters(ev, { ignoreHub: true })));

    const hasActiveFilter =
      (!isPast && state.timeFilter !== "all") ||
      state.hub !== "all" ||
      state.intent !== "all" ||
      state.fee !== "all" ||
      (state.view === "network" ? state.circleScene !== "all" : state.category !== "all") ||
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
          "在「精选现场」或「全部日程」中点击书签图标，即可把想去的杭州现场存到这里。",
          "去逛逛精选现场",
          "go-featured"
        );
      } else {
        root.innerHTML = renderEmptyState(
          "当前筛选条件下暂无匹配活动",
          "可以在杭州星图切回「全部片区」、放宽意图或时间筛选后重试。",
          "重置全部筛选"
        );
      }
      return;
    }

    // Featured View: Asymmetric Top-3 Poster Gallery + No.04+ Timeline Rows
    if (state.view === "featured") {
      renderPagination(0, 1, 0, 0);
      if (metaEl) {
        const md = dataset.beijingDate ? formatMonthDayCn(dataset.beijingDate) : "";
        const hhmm = formatBeijingTimeHHMM(dataset.generatedAt);
        const stamp = md ? `${md}${hhmm ? " " + hhmm : ""}更新 · ` : "";
        metaEl.textContent = `${stamp}${totalItems} 场精选 · 按${SORT_LABELS[state.sort]}`;
      }

      if (totalItems >= 1) {
        const top3 = filtered.slice(0, Math.min(3, totalItems));
        const rest = filtered.slice(top3.length);
        const galleryCls = top3.length === 1 ? "poster-gallery poster-gallery--n1"
          : top3.length === 2 ? "poster-gallery poster-gallery--n2"
          : "poster-gallery";
        const galleryHtml = `
          <section class="${galleryCls}" aria-label="精选活动预览">
            ${top3.map((ev, i) => renderPosterCard(ev, i)).join("")}
          </section>
        `;
        const restHtml = rest.length
          ? `
            <section class="list-section" aria-label="更多精选活动">
              <div class="section-head-bar">
                <div class="section-head-title-wrap">
                  <h2 class="section-head-title">继续探索 No.0${top3.length + 1}–${String(totalItems).padStart(2, "0")}</h2>
                  <span class="section-head-sub">完整时间、片区、费用与核验来源一屏直览</span>
                </div>
                <span class="section-head-count">${rest.length} 场</span>
              </div>
              <div class="event-rows-list">
                ${rest.map((ev, i) => renderExpandedEventRow(ev, i)).join("")}
              </div>
            </section>
          `
          : "";
        root.innerHTML = galleryHtml + restHtml;
      }
      return;
    }

    // All Events & Network Views: Natural Chronological Grouping
    if (state.view === "all" || state.view === "network") {
      const buckets = dataset.weekBuckets.length ? dataset.weekBuckets : getWeekBuckets();
      const groupDefs = [
        ...buckets.map((b) => ({ key: b.key, title: b.title, range: b.range, items: [] })),
        { key: "tbd", title: "长期约局 · 日期待定", range: "来自社媒，时间地点待核实", items: [] }
      ];
      const byKey = new Map(groupDefs.map((g) => [g.key, g]));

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
        metaEl.textContent = `${stamp}共 ${totalItems} 场 · 按${SORT_LABELS[state.sort]}${pageNote}`;
      }

      if (usePagination) renderPagination(totalItems, totalPages, startIdx, endIdx);
      else renderPagination(0, 1, 0, 0);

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

    // Past & Saved Views
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const startIdx = (state.page - 1) * PAGE_SIZE;
    const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);
    const pageItems = filtered.slice(startIdx, endIdx);

    if (metaEl) {
      const md = dataset.beijingDate ? formatMonthDayCn(dataset.beijingDate) : "";
      const pageNote = totalItems > PAGE_SIZE ? ` · 第 ${state.page}/${totalPages} 页` : "";
      metaEl.textContent = `${md ? md + "更新 · " : ""}共 ${totalItems} 场 · 按${SORT_LABELS[state.sort]}${pageNote}`;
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
     Layer 4: DeepSeek-Style Transparent Scoring Reasoning Drawer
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

  function renderCompletenessMeter(ev) {
    const fields = ev.completenessFields || {
      date: !ev.isUndated,
      time: hasKnownTime(ev),
      venue: Boolean(ev.venue && !/详见|待定|待核实/.test(ev.venue)),
      fee: ev.feeType !== "待确认",
      url: Boolean(safeExternalUrl(ev.url))
    };
    const score = typeof ev.completeness === "number"
      ? ev.completeness
      : Object.values(fields).filter(Boolean).length;
    const max = ev.completenessMax || 5;
    const missingText = Array.isArray(ev.completenessMissing) && ev.completenessMissing.length
      ? `缺 ${escapeHtml(ev.completenessMissing.join("、"))}`
      : "核心要素齐全";

    const items = [
      { key: "date", label: "日期" },
      { key: "time", label: "时间" },
      { key: "venue", label: "场地" },
      { key: "fee", label: "费用" },
      { key: "url", label: "链接" }
    ];

    return `
      <div class="completeness-block">
        <div class="completeness-head">
          <span><strong>信息完整度 ${score}/${max}</strong></span>
          <span>${missingText}</span>
        </div>
        <div class="completeness-meter" aria-label="信息完整度五项刻度">
          ${items.map((it) => `
            <div class="cm-cell${fields[it.key] ? " is-ok" : ""}">
              <span class="cm-bar" aria-hidden="true"></span>
              <span>${it.label}</span>
            </div>
          `).join("")}
        </div>
      </div>
    `;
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

    badgesEl.innerHTML = isPast
      ? `<span class="sheet-status-badge--past">已结束</span>${renderSourceBadge(ev)}<span class="${tag.cls}">${tag.label}</span>`
      : `${renderSourceBadge(ev)}<span class="${tag.cls}">${tag.label}</span>`;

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
    const feeNorm = safeFeeDisplay.replace(/[()（）\s]/g, "");
    const statusNorm = String(ev.registrationStatus || "").replace(/[()（）\s]/g, "");
    const showRegStatus = Boolean(ev.registrationStatus && statusNorm && statusNorm !== feeNorm && !feeNorm.includes(statusNorm));
    const feeLine = isPast
      ? escapeHtml(safeFeeDisplay)
      : `${escapeHtml(safeFeeDisplay)}${showRegStatus ? " · " + escapeHtml(ev.registrationStatus) : ""}`;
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

    const capHtml = ev.scoreCapped && Array.isArray(ev.scoreCapReasons) && ev.scoreCapReasons.length
      ? `<div class="sheet-cap-note">已触发防通胀封顶：${escapeHtml(ev.scoreCapReasons.join("；"))}</div>`
      : "";

    bodyEl.innerHTML = `
      <h2 class="sheet-title" id="drawer-title">${escapeHtml(ev.cleanTitle || ev.title)}</h2>

      ${factsHtml}

      ${ev.summary ? `
        <div>
          <h3 class="sheet-block-title">${isUndated ? "线索原文摘要" : "活动简介"}</h3>
          <p class="sheet-summary">${escapeHtml(ev.summary)}</p>
        </div>
      ` : ""}

      <section class="reasoning-panel" aria-label="杭见评分推理">
        <div class="reasoning-head">
          <div class="reasoning-title-wrap">
            <span class="reasoning-dot" aria-hidden="true"></span>
            <h3 class="reasoning-title">杭见评分推理 · 为什么推荐这场？</h3>
          </div>
          <div class="reasoning-score-box">
            <span class="reasoning-score-num">${ev.overallScore}</span>
            <span class="reasoning-score-label">综合分</span>
          </div>
        </div>

        <p class="reasoning-quote">${escapeHtml(ev.recommendReason)}</p>
        <p class="reasoning-audience"><strong>适合谁去：</strong>${escapeHtml(ev.audienceHint)}</p>

        <div class="dual-axis-bars">
          <div class="axis-row">
            <div class="axis-head">
              <span class="axis-label">知识密度</span>
              <span class="axis-num">${ev.knowledgeScore} / 100</span>
            </div>
            <div class="axis-track"><div class="axis-fill is-pre" style="--bar-scale:${(ev.knowledgeScore / 100).toFixed(3)}"></div></div>
            <div class="axis-tags">${kTagsHtml}</div>
          </div>
          <div class="axis-row">
            <div class="axis-head">
              <span class="axis-label">合作机会</span>
              <span class="axis-num axis-num--collab">${ev.collabScore} / 100</span>
            </div>
            <div class="axis-track"><div class="axis-fill axis-fill--collab is-pre" style="--bar-scale:${(ev.collabScore / 100).toFixed(3)}"></div></div>
            <div class="axis-tags">${cTagsHtml}</div>
          </div>
        </div>

        ${renderCompletenessMeter(ev)}
        ${capHtml}
      </section>

      ${Array.isArray(ev.altSources) && ev.altSources.length > 0 ? `
        <div>
          <h3 class="sheet-block-title">多源交叉核验（共 ${ev.altSources.length + 1} 个来源）</h3>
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

      <div class="sheet-source">
        <span>主来源：${escapeHtml(sourceDisplay)}${ev.tierLabel ? `（${escapeHtml(ev.tierLabel)}）` : ""}</span>
        <span>${ev.enrichedBy === "llm" ? "AI 核验" : "规则引擎评分"}</span>
      </div>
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
      document.getElementById("drawer-copy-past-btn")?.addEventListener("click", () => copyPastEventOrganizerInfo(ev));
    } else {
      footerEl.innerHTML = `
        ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">${isDatedSocial ? "直达原帖 ↗" : "前往报名 / 直达信息源 ↗"}</a>` : ""}
        <button type="button" class="btn-secondary" id="drawer-ics-btn">导出日历 (.ics)</button>
        <button type="button" class="btn-secondary" id="drawer-copy-btn">复制信息</button>
      `;
      document.getElementById("drawer-ics-btn")?.addEventListener("click", () => downloadICS(ev));
      document.getElementById("drawer-copy-btn")?.addEventListener("click", () => copyEventInfo(ev));
    }

    backdrop.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
      drawer.classList.add("is-open");
      bodyEl.querySelectorAll(".axis-fill.is-pre").forEach((bar) => {
        bar.classList.remove("is-pre");
      });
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

    badgesEl.innerHTML = `${renderRoleBadge(c.roleType)}<span class="meta-chip">${escapeHtml(c.hubZone)}${c.type ? " · " + escapeHtml(c.type) : ""}</span>`;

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
        ${c.vibe ? `<p class="sheet-audience"><strong>现场氛围：</strong>${escapeHtml(c.vibe)}</p>` : ""}
        <p class="sheet-summary">${escapeHtml(c.desc)}</p>
        ${tagsHtml}
      </div>

      <div>
        <h3 class="sheet-block-title">破冰话术参考</h3>
        <blockquote class="sheet-icebreaker-box">${escapeHtml(c.icebreaker)}</blockquote>
      </div>

      <div class="sheet-source">
        <span>渠道：${escapeHtml(c.platform)}</span>
        <span>杭见 · 生态名录</span>
      </div>
    `;

    const safeUrl = safeExternalUrl(c.url);
    footerEl.innerHTML = `
      ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">去对接 ↗</a>` : ""}
      <button type="button" class="btn-secondary" id="drawer-circle-copy-btn">复制破冰话术</button>
      <button type="button" class="btn-secondary btn-secondary--accent" id="drawer-circle-search-btn">搜 TA 近期活动</button>
    `;

    document.getElementById("drawer-circle-copy-btn")?.addEventListener("click", () => {
      copyPlainText(c.icebreaker, `已复制「${c.name}」破冰话术`);
    });
    document.getElementById("drawer-circle-search-btn")?.addEventListener("click", () => {
      const kw = (c.keyword || c.name || "").trim();
      closeDrawer({ syncHash: false });
      state.query = kw;
      state.hub = "all";
      state.page = 1;
      syncSearchUI();
      setView("all");
    });

    backdrop.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
      drawer.classList.add("is-open");
      bodyEl.querySelectorAll(".axis-fill.is-pre").forEach((bar) => {
        bar.classList.remove("is-pre");
      });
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
    if (!state.mobileNavOpen) document.body.style.overflow = "";
    setTimeout(() => {
      if (!state.activeEventId && !state.activeCircleId) backdrop.hidden = true;
    }, 260);

    if (lastFocusedBeforeDrawer && lastFocusedBeforeDrawer.isConnected) {
      try { lastFocusedBeforeDrawer.focus(); } catch {}
    }
    lastFocusedBeforeDrawer = null;
  }

  /* ------------------------------------------------------------------------
     Mobile Nav Sheet, Theme, Hash Sync & Event Binding
     ------------------------------------------------------------------------ */
  function setMobileNavOpen(open) {
    const sheet = document.getElementById("mobile-nav-sheet");
    const backdrop = document.getElementById("mobile-nav-backdrop");
    const openBtn = document.getElementById("mobile-nav-open");
    if (!sheet || !backdrop) return;

    state.mobileNavOpen = Boolean(open);
    if (openBtn) openBtn.setAttribute("aria-expanded", state.mobileNavOpen ? "true" : "false");

    if (state.mobileNavOpen) {
      backdrop.hidden = false;
      sheet.setAttribute("aria-hidden", "false");
      requestAnimationFrame(() => {
        backdrop.classList.add("is-open");
        sheet.classList.add("is-open");
      });
      document.body.style.overflow = "hidden";
    } else {
      backdrop.classList.remove("is-open");
      sheet.classList.remove("is-open");
      sheet.setAttribute("aria-hidden", "true");
      if (!state.activeEventId && !state.activeCircleId) document.body.style.overflow = "";
      setTimeout(() => {
        if (!state.mobileNavOpen) backdrop.hidden = true;
      }, 240);
    }
  }

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("hangjian-theme", t); } catch {}
  }

  function initTheme() {
    let saved = "";
    try {
      const stored = localStorage.getItem("hangjian-theme");
      if (stored === "dark" || stored === "light") saved = stored;
    } catch {}
    document.documentElement.setAttribute("data-theme", saved || "light");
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
    if (state.hub !== "all") params.set("hub", state.hub);
    if (state.view !== "ecosystem" && state.intent !== "all") params.set("intent", state.intent);
    if (state.view !== "ecosystem" && state.view !== "past" && state.timeFilter !== "all") params.set("time", state.timeFilter);
    if (state.view !== "ecosystem" && state.fee !== "all") params.set("fee", state.fee);
    if (state.view !== "ecosystem" && state.view !== "network" && state.category !== "all") params.set("category", state.category);
    if (state.view === "network" && state.circleScene !== "all") params.set("scene", state.circleScene);
    if (state.view !== "ecosystem" && state.sort !== (VIEW_META[state.view]?.defaultSort || "overall")) {
      params.set("sort", state.sort);
    }
    if (state.view === "ecosystem" && state.circleRole !== "all") params.set("role", state.circleRole);
    if (state.query) params.set("q", state.query);
    if (state.activeEventId) params.set("e", state.activeEventId);
    else if (state.activeCircleId) params.set("c", state.activeCircleId);

    const qs = params.toString();
    const targetUrl = qs ? `#${qs}` : `${window.location.pathname}${window.location.search}`;
    try { window.history.replaceState(null, "", targetUrl); } catch {}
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

      const nextHub = params.get("hub");
      const nextIntent = params.get("intent");
      const nextTime = params.get("time");
      const nextFee = params.get("fee");
      const nextCat = params.get("category");
      const nextScene = params.get("scene");
      const nextSort = params.get("sort");
      const nextRole = params.get("role");
      const nextQuery = params.get("q");
      const nextEventId = params.get("e");
      const nextCircleId = params.get("c");

      state.hub = nextHub && HUB_ZONES.includes(nextHub) ? nextHub : "all";
      state.intent = VALID_INTENTS.has(nextIntent) ? nextIntent : "all";
      state.timeFilter = VALID_TIME_FILTERS.has(nextTime) ? nextTime : "all";
      state.fee = VALID_FEES.has(nextFee) ? nextFee : "all";
      state.category = nextCat || "all";
      state.circleScene = VALID_CIRCLE_SCENES.has(nextScene) ? nextScene : "all";
      state.sort = VALID_SORTS.has(nextSort) ? nextSort : (VIEW_META[state.view]?.defaultSort || "overall");
      state.sortPinned = VALID_SORTS.has(nextSort);
      state.circleRole = VALID_ROLES.has(nextRole) ? nextRole : "all";
      state.query = nextQuery ? nextQuery.trim() : "";
      state.page = 1;

      if (state.intent === "knowledge") state.intentPreset = "knowledge";
      else if (state.intent === "collab") state.intentPreset = "collab";
      else if (state.timeFilter === "this-week" && state.fee === "免费") state.intentPreset = "week-free";
      else if (state.category === "创始人·主理人局") state.intentPreset = "closed";
      else state.intentPreset = "all";

      syncSearchUI();
      syncNavTabsUI();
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
    if (valid !== "network") state.circleScene = "all";
    if (!state.sortPinned) {
      state.sort = VIEW_META[valid]?.defaultSort || "overall";
    }
    closeAllPopovers();
    setMobileNavOpen(false);
    syncNavTabsUI();
    renderDirectory();
    if (syncHash) syncHashFromState();
  }

  function resetAllFilters() {
    clearTimeout(searchDebounceTimer);
    state.hub = "all";
    state.intent = "all";
    state.intentPreset = "all";
    state.timeFilter = "all";
    state.fee = "all";
    state.category = "all";
    state.circleScene = "all";
    state.query = "";
    state.sortPinned = false;
    state.sort = VIEW_META[state.view]?.defaultSort || "overall";
    state.circleRole = "all";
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

  function bindEvents() {
    const toggleTheme = () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      triggerPetReaction(
        "ping",
        next === "dark" ? "已切入钱塘夜潮 · 夜巡模式" : "雨过天青 · 日间素瓷模式",
        true
      );
    };
    document.getElementById("theme-toggle")?.addEventListener("click", toggleTheme);

    // Porcelain glaze sheen on poster cards
    const rootForSheen = document.getElementById("timeline-root");
    if (rootForSheen && !prefersReducedMotion()) {
      rootForSheen.addEventListener("pointermove", (e) => {
        const card = e.target.closest(".poster-card");
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
        card.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
      }, { passive: true });
    }
    window.addEventListener("resize", () => requestAnimationFrame(updateNavGlider), { passive: true });

    document.getElementById("mobile-nav-open")?.addEventListener("click", () => setMobileNavOpen(true));
    document.getElementById("mobile-nav-close")?.addEventListener("click", () => setMobileNavOpen(false));
    document.getElementById("mobile-nav-backdrop")?.addEventListener("click", () => setMobileNavOpen(false));

    document.querySelectorAll("[data-brand-home]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        resetAllFilters();
        setView("featured");
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    const freshnessClose = document.getElementById("freshness-close");
    const freshnessBanner = document.getElementById("freshness-banner");
    if (freshnessClose && freshnessBanner) {
      freshnessClose.addEventListener("click", () => { freshnessBanner.hidden = true; });
    }

    // Desktop & Mobile view tabs
    document.querySelectorAll(".island-nav-item, .mobile-nav-item").forEach((tab) => {
      tab.addEventListener("click", () => setView(tab.dataset.view || "featured"));
    });

    // Quick Intent Chips
    document.getElementById("intent-chips")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-intent-preset]");
      if (!btn) return;
      applyIntentPreset(btn.dataset.intentPreset || "all");
    });

    // Hangzhou 6-Hub Star Map Clicks
    document.getElementById("hangzhou-map-card")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-map-hub]");
      if (!btn) return;
      const nextHub = btn.dataset.mapHub || "all";
      if (nextHub === "all") {
        state.hub = "all";
        triggerPetReaction("ping", "已恢复全城 6 片区视野", true);
      } else if (HUB_ZONES.includes(nextHub)) {
        state.hub = state.hub === nextHub ? "all" : nextHub;
        spawnMapSonar(btn);
        triggerPetReaction(
          "ping",
          state.hub === "all" ? "已恢复全城 6 片区视野" : `雷达已锁定「${state.hub}」现场`,
          true
        );
      }
      state.page = 1;
      if (state.view === "scoring") {
        setView("featured");
      } else {
        renderDirectory();
        syncHashFromState();
      }
      if (conciergeOpen) renderConcierge(conciergeScenario);
    });

    // Category & Circle Scene pills
    document.getElementById("category-pills")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".category-pill");
      if (!btn) return;
      if (btn.dataset.circleScene !== undefined) {
        state.circleScene = btn.dataset.circleScene || "all";
        state.page = 1;
        renderDirectory();
        syncHashFromState();
        return;
      }
      state.category = btn.dataset.category || "all";
      if (state.category !== "创始人·主理人局" && state.intentPreset === "closed") {
        state.intentPreset = "all";
      }
      state.page = 1;
      renderDirectory();
      syncHashFromState();
    });

    // Ecosystem role pills
    document.getElementById("role-pills")?.addEventListener("click", (e) => {
      const roleBtn = e.target.closest("[data-role]");
      if (!roleBtn) return;
      state.circleRole = roleBtn.dataset.role || "all";
      state.page = 1;
      renderDirectory();
      syncHashFromState();
    });

    // Command Dock Popovers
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
          requestAnimationFrame(() => menu.classList.add("is-open"));
        }
      });

      menu.addEventListener("click", (e) => {
        const opt = e.target.closest(".popover-option");
        if (!opt) return;
        const val = opt.dataset.value;
        if (name === "time" && VALID_TIME_FILTERS.has(val)) {
          state.timeFilter = val;
          state.intentPreset = "all";
        } else if (name === "fee" && VALID_FEES.has(val)) {
          state.fee = val;
          state.intentPreset = "all";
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
      if (conciergeOpen && !e.target.closest("#concierge-popover, #hz-pet-cruiser, #hz-ask-pill")) {
        closeConcierge();
      }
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

    // Main content root: clicks, keyboard, AND card <-> map hover bridge
    const timelineRoot = document.getElementById("timeline-root");
    if (timelineRoot) {
      timelineRoot.addEventListener("mouseover", (e) => {
        const card = e.target.closest("[data-hub-zone]");
        if (card) highlightMapHub(card.dataset.hubZone, true);
      });
      timelineRoot.addEventListener("mouseout", (e) => {
        const card = e.target.closest("[data-hub-zone]");
        if (card && !card.contains(e.relatedTarget)) {
          highlightMapHub(card.dataset.hubZone, false);
        }
      });
      timelineRoot.addEventListener("focusin", (e) => {
        const card = e.target.closest("[data-hub-zone]");
        if (card) highlightMapHub(card.dataset.hubZone, true);
      });
      timelineRoot.addEventListener("focusout", (e) => {
        const card = e.target.closest("[data-hub-zone]");
        if (card && !card.contains(e.relatedTarget)) {
          highlightMapHub(card.dataset.hubZone, false);
        }
      });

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
        if (conciergeOpen) {
          closeConcierge();
        } else if (isDrawerOpen) {
          closeDrawer();
        } else if (state.mobileNavOpen) {
          setMobileNavOpen(false);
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
    const mobileMeta = document.getElementById("mobile-nav-meta");
    const footerMeta = document.getElementById("footer-meta");
    const freshnessBanner = document.getElementById("freshness-banner");
    const freshnessText = document.getElementById("freshness-text");

    const shortDate = dataset.beijingDate ? dataset.beijingDate.slice(5) : "--";
    const hhmm = formatBeijingTimeHHMM(dataset.generatedAt);
    const shortStamp = hhmm ? `${shortDate} ${hhmm}` : shortDate;
    const fullStamp = hhmm ? `${dataset.beijingDate} ${hhmm}` : dataset.beijingDate;

    if (navMeta) {
      const syncText = navMeta.querySelector(".sync-text");
      if (syncText) syncText.textContent = shortStamp;
      else navMeta.textContent = shortStamp;
    }
    if (mobileMeta) mobileMeta.textContent = `更新于 ${shortStamp}（每 4 小时自动同步）`;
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
    initXiaojianPet();

    const appliedHash = applyStateFromHash({ fromHashChange: false });
    if (!appliedHash) {
      setView("featured", { syncHash: false });
    }
    requestAnimationFrame(() => {
      updateNavGlider();
      setTimeout(() => document.body.classList.add("has-entered"), 760);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
