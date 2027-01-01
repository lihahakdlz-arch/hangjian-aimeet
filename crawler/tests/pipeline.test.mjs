import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PIPELINE_RULES,
  applyFeaturedCuration,
  resolveSourceTier,
  computeCompleteness,
  evaluateL1HardFilter,
  calibrateWithTier,
  classifyPublishBucket
} from "../lib/pipeline.mjs";
import { deduplicateEvents, normalizeEvent, computeDualScore, detectCategory, classifyCircleBuilding } from "../lib/normalize.mjs";
import { TRADITIONAL_OLD_GUARD_RE, isPureLiteraryClub } from "../sources/_filters.mjs";
import { fetchExtraPlatforms } from "../sources/extra-platforms.mjs";

const TODAY = "2026-12-22";
const TODAY_MS = new Date(`${TODAY}T00:00:00+08:00`).getTime();
const CTX = {
  todayStr: TODAY,
  todayMs: TODAY_MS,
  minMs: TODAY_MS - 2 * 86400000,
  maxMs: TODAY_MS + 90 * 86400000,
  minLeadMs: TODAY_MS - 25 * 86400000
};

test("L0: resolveSourceTier assigns A/B/C/D accurately", () => {
  assert.equal(resolveSourceTier({ sourceId: "luma", url: "https://lu.ma/abc" }), "A");
  assert.equal(resolveSourceTier({ sourceId: "modelscope", url: "https://modelscope.cn/events" }), "A");
  assert.equal(resolveSourceTier({ sourceId: "cifnews", url: "https://www.cifnews.com/activity/1" }), "A");
  assert.equal(resolveSourceTier({ sourceId: "baijing", url: "https://www.baijing.cn/activity/1" }), "A");
  assert.equal(resolveSourceTier({ sourceId: "hz-venues", url: "https://example.com/venue/1" }), "A");
  assert.equal(resolveSourceTier({ sourceId: "douban-hz", url: "https://www.douban.com/event/1" }), "B");
  assert.equal(resolveSourceTier({ sourceId: "waytoagi", url: "https://events.waytoagi.com" }), "B");
  assert.equal(resolveSourceTier({ sourceId: "news", channel: "news" }), "C");
  assert.equal(resolveSourceTier({ sourceId: "xiaohongshu", url: "https://www.xiaohongshu.com/explore/1" }), "D");
});

test("L1: hard filter rejects non-Hangzhou cities", () => {
  const res = evaluateL1HardFilter(
    { title: "全球首届 Personal Agent 线下大会，深圳见！", venue: "深圳湾", summary: "12月25日深圳", tags: ["AI"] },
    CTX
  );
  assert.equal(res.pass, false);
  assert.equal(res.reason, "非杭州城市");
});

test("L1: hard filter rejects marketing / course-selling bait", () => {
  const res = evaluateL1HardFilter(
    { title: "7天免费听｜AI漫剧短视频变现训练营", venue: "杭州", summary: "扫码领资料包教包会", tags: ["AI"] },
    CTX
  );
  assert.equal(res.pass, false);
  assert.equal(res.reason, "营销引流/卖课");
});

test("L1: hard filter rejects past recap posts", () => {
  const res = evaluateL1HardFilter(
    { title: "2026杭州AI黑客松圆满落幕，精彩回顾", venue: "杭州西湖区", summary: "现场花絮与总结", tags: ["AI"] },
    CTX
  );
  assert.equal(res.pass, false);
  assert.equal(res.reason, "已结束回顾");
});

test("L2: computeCompleteness scores 0-5 and lists missing fields", () => {
  const full = computeCompleteness({
    date: "2026-12-27",
    timeText: "13:00-16:00",
    venue: "杭州市上城区水墩北路1号 首章新所",
    feeType: "免费",
    url: "https://luma.com/6ibdt82f"
  });
  assert.equal(full.score, 5);
  assert.deepEqual(full.missing, []);

  const partial = computeCompleteness({
    date: "2026-12-27",
    venue: "杭州（详见原文）",
    feeType: "待确认",
    url: "https://news.google.com/rss/articles/xyz"
  });
  assert.equal(partial.score, 1);
  assert.ok(partial.missing.includes("具体场地"));
  assert.ok(partial.missing.includes("费用"));
  assert.ok(partial.missing.includes("直达报名链接"));
});

test("L3: deduplicateEvents merges duplicate events and preserves altSources", () => {
  const merged = deduplicateEvents([
    {
      title: "谷歌 Antigravity（反重力）开发者大会·杭州站",
      date: "2026-12-27",
      venue: "杭州市上城区水墩北路1号 首章新所",
      url: "https://luma.com/6ibdt82f",
      sourceId: "luma",
      sourceName: "Luma · 培风社",
      overallScore: 91,
      knowledgeScore: 94,
      collabScore: 83
    },
    {
      title: "老叶将在杭州 Antigravity 开发者大会分享",
      date: null,
      venue: "杭州",
      url: "https://x.com/cgnot996/status/123",
      sourceId: "x",
      sourceName: "X · 杭州 AI 情报",
      overallScore: 70,
      knowledgeScore: 70,
      collabScore: 70
    }
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].sourceId, "luma");
  assert.equal(merged[0].altSources.length, 1);
});

test("L4: tier D with low completeness is capped at <= 70; only tier A 5/5 can exceed 90", () => {
  const dLow = calibrateWithTier({
    title: "杭州AI沙龙约局",
    sourceId: "x",
    url: "https://x.com/foo/status/1",
    venue: "杭州",
    feeType: "待确认",
    overallScore: 88,
    knowledgeScore: 85,
    collabScore: 88
  });
  assert.equal(dLow.tier, "D");
  assert.ok(dLow.overallScore <= 70);
  assert.equal(dLow.scoreCapped, true);

  const aFull = calibrateWithTier({
    title: "谷歌 Antigravity 开发者大会·杭州站",
    sourceId: "luma",
    date: "2026-12-27",
    timeText: "13:00-16:00",
    venue: "杭州市上城区水墩北路1号 首章新所",
    feeType: "免费",
    url: "https://luma.com/6ibdt82f",
    overallScore: 94,
    knowledgeScore: 94,
    collabScore: 86,
    _scoreCalibrated: true
  });
  assert.equal(aFull.tier, "A");
  assert.equal(aFull.completeness, 5);
  assert.ok(aFull.overallScore > 90);
});

test("L5: classifyPublishBucket enforces featured criteria and undated social lead routing", () => {
  const featured = classifyPublishBucket(
    {
      date: "2026-12-27",
      timeText: "13:00-16:00",
      venue: "杭州市上城区水墩北路1号 首章新所",
      feeType: "免费",
      url: "https://luma.com/6ibdt82f",
      tier: "A",
      completeness: 5,
      overallScore: 89
    },
    TODAY
  );
  assert.equal(featured, "featured");

  const lead = classifyPublishBucket(
    {
      date: null,
      tier: "D",
      sourceId: "xiaohongshu",
      completeness: 1,
      overallScore: 65
    },
    TODAY
  );
  assert.equal(lead, "lead");

  const dropped = classifyPublishBucket(
    {
      date: null,
      tier: "C",
      completeness: 1,
      overallScore: 55
    },
    TODAY
  );
  assert.equal(dropped, "drop");
});

test("regression #4: TRADITIONAL_OLD_GUARD_RE caps <= 66 and excludes featured; 3/5 core young business/AI event enters featured only with verified organizer & score >= 80", () => {
  assert.equal(PIPELINE_RULES.featuredMinScore, 70);
  assert.equal(PIPELINE_RULES.featuredMinScoreIncomplete, 80);
  assert.equal(PIPELINE_RULES.featuredMinCompleteness, 3);
  assert.equal(PIPELINE_RULES.traditionalForumCap, 66);

  // Must not falsely match young startup / AI summits / founder / robot conferences
  assert.equal(TRADITIONAL_OLD_GUARD_RE.test("杭州青年创业大会"), false);
  assert.equal(TRADITIONAL_OLD_GUARD_RE.test("2027 AI 商业峰会"), false);
  assert.equal(TRADITIONAL_OLD_GUARD_RE.test("AI 创始人大会"), false);
  assert.equal(TRADITIONAL_OLD_GUARD_RE.test("具身机器人大会"), false);

  const oldGuardRaw = {
    title: "2026浙江省商会年会暨年度颁奖盛典",
    summary: "行业协会领导讲话与表彰大会，回顾老字号发展历程",
    sourceId: "huodongxing",
    date: "2026-12-28",
    timeText: "14:00-17:00",
    venue: "杭州市西湖区黄龙饭店宴会厅",
    feeType: "免费",
    url: "https://www.huodongxing.com/event/old-guard-1",
    overallScore: 85,
    knowledgeScore: 82,
    collabScore: 85
  };
  const oldGuardCal = calibrateWithTier({ ...oldGuardRaw, _scoreCalibrated: true });
  assert.ok(oldGuardCal.overallScore <= 66, `expected <= 66, got ${oldGuardCal.overallScore}`);
  assert.ok(oldGuardCal.knowledgeScore <= 66);
  assert.ok(oldGuardCal.collabScore <= 66);
  assert.equal(classifyPublishBucket({ ...oldGuardRaw, ...oldGuardCal }, TODAY), "all");

  // Also verify computeDualScore penalizes old-guard
  const oldGuardScored = computeDualScore(oldGuardRaw);
  assert.ok(oldGuardScored.overallScore <= 66);

  // 3/5 with core (date, venue, url), verified organizer, and score >= 80 enters featured
  const youngBiz = normalizeEvent({
    title: "杭州 90后跨境电商 DTC 品牌增长破冰小局",
    summary: "聚焦 TikTok 出海与独立站增长黑客实战，年轻创始人资源对接与主题饭局交流",
    organizer: "雨果跨境",
    sourceId: "cifnews",
    date: "2026-12-29",
    venue: "杭州市西湖区天目里3号楼",
    url: "https://www.cifnews.com/activity/young-biz-1"
  });
  const youngCal = calibrateWithTier({ ...youngBiz, _scoreCalibrated: true });
  assert.equal(youngCal.tier, "A");
  assert.equal(youngCal.completeness, 3);
  assert.equal(youngCal.completenessFields.date, true);
  assert.equal(youngCal.completenessFields.venue, true);
  assert.equal(youngCal.completenessFields.url, true);
  assert.ok(youngCal.overallScore >= 80, `expected >= 80, got ${youngCal.overallScore}`);
  assert.equal(classifyPublishBucket({ ...youngBiz, ...youngCal }, TODAY), "featured");

  // 3/5 with unverified organizer stays in "all" even with high score
  const unverifiedOrgBiz = { ...youngBiz, ...youngCal, organizer: "主办方待核实" };
  assert.equal(classifyPublishBucket(unverifiedOrgBiz, TODAY), "all");

  // Missing core url (Google News redirect) must NOT enter featured even with 4/5 or high score
  const missingDirectUrl = {
    title: "杭州 AI Agent 实操工作坊",
    sourceId: "luma",
    date: "2026-12-29",
    timeText: "14:00-17:00",
    venue: "杭州市余杭区梦想小镇",
    feeType: "免费",
    url: "https://news.google.com/rss/articles/abc123",
    tier: "A",
    completeness: 4,
    overallScore: 86
  };
  assert.equal(classifyPublishBucket(missingDirectUrl, TODAY), "all");
});

test("regression #5: same-source FDE industry workshops (manufacturing vs e-commerce) are NOT merged by dedup", () => {
  const merged = deduplicateEvents([
    {
      id: "hdx-1",
      sourceId: "huodongxing",
      sourceName: "活动行",
      title: "制造业FDE落地研讨会",
      date: "2026-12-28",
      venue: "杭州市滨江区物联网街",
      url: "https://www.huodongxing.com/event/10001",
      overallScore: 76
    },
    {
      id: "hdx-2",
      sourceId: "huodongxing",
      sourceName: "活动行",
      title: "电商行业FDE落地研讨会",
      date: "2026-12-28",
      venue: "杭州市滨江区物联网街",
      url: "https://www.huodongxing.com/event/10002",
      overallScore: 75
    }
  ]);
  assert.equal(merged.length, 2);
});

test("regression #6: registrationStatus '报名已满' stays in 'all' and cannot enter 'featured'", () => {
  const soldOut = {
    title: "杭州 AI Agent 实操工作坊",
    sourceId: "luma",
    tier: "A",
    date: "2026-12-29",
    timeText: "14:00-17:00",
    venue: "杭州市西湖区云谷中心A座",
    feeType: "免费",
    url: "https://luma.com/soldout-test",
    registrationStatus: "报名已满",
    completeness: 5,
    overallScore: 92
  };
  assert.equal(classifyPublishBucket(soldOut, TODAY), "all");
});

test("regression #7: pure literary book clubs stay in 'all' as 跨界与学术沙龙 while founder/biz dinners enter 'featured'", () => {
  const bookClub = normalizeEvent({
    title: "走进书店的人：阮夕清《鲸歌》新书分享会",
    summary: "新书分享与读者交流，含商业出版主题对谈",
    sourceId: "douban-hz",
    date: "2026-12-29",
    timeText: "15:00-17:00",
    venue: "杭州西湖区尤利西斯书店",
    feeText: "免费",
    organizer: "尤利西斯书店",
    url: "https://www.douban.com/event/38253453/"
  });
  assert.equal(isPureLiteraryClub(bookClub.title, bookClub.summary), true);
  assert.equal(detectCategory(bookClub.title, bookClub.summary), "跨界与学术沙龙");
  const bookCal = calibrateWithTier({ ...bookClub, _scoreCalibrated: true });
  assert.ok(bookCal.overallScore <= PIPELINE_RULES.literaryClubCap, `expected <= 66, got ${bookCal.overallScore}`);
  assert.equal(classifyPublishBucket({ ...bookClub, ...bookCal }, TODAY), "all");

  const philClub = normalizeEvent({
    title: "读书会 | 刺猬的优雅",
    summary: "主理人发起的周末小聚围炉共读",
    sourceId: "douban-hz",
    date: "2026-12-29",
    timeText: "10:30-12:30",
    venue: "杭州拱墅区某咖啡馆",
    feeText: "30元",
    organizer: "去之、彧之",
    url: "https://www.douban.com/event/99900001/"
  });
  assert.equal(detectCategory(philClub.title, philClub.summary), "跨界与学术沙龙");
  const philCal = calibrateWithTier({ ...philClub, _scoreCalibrated: true });
  assert.ok(philCal.overallScore <= 66);
  assert.equal(classifyPublishBucket({ ...philClub, ...philCal }, TODAY), "all");

  const bizDinner = normalizeEvent({
    title: "进化论·私董饭局 | 创业者聚会 拓展人脉 链接资源！",
    summary: "年轻创业者与管理层深度社交饭局",
    sourceId: "douban-hz",
    date: "2026-12-29",
    timeText: "18:30-21:30",
    venue: "杭州钱江新城来福士中心",
    feeText: "199元",
    organizer: "进化论增值俱乐部",
    url: "https://www.douban.com/event/99900002/"
  });
  const bizCal = calibrateWithTier({ ...bizDinner, _scoreCalibrated: true });
  assert.ok(bizCal.overallScore >= PIPELINE_RULES.featuredMinScore);
  assert.equal(classifyPublishBucket({ ...bizDinner, ...bizCal }, TODAY), "featured");
});

test("regression #8: L1 hard filter blocks non-Hangzhou venue requests and recruiter job posts", () => {
  const bjVenue = evaluateL1HardFilter(
    {
      title: "求助一下各位 北京有什么地方是适合举办线下100人左右大课的，节后还会到杭州",
      venue: "杭州（详见 X 原帖）",
      summary: "求推荐性价比高的场地",
      tags: ["AI"]
    },
    CTX
  );
  assert.equal(bjVenue.pass, false);

  const szRecruit = evaluateL1HardFilter(
    {
      title: "平时在帮几家 AI 公司招人，在招 AI 产品管培生，深圳线下，也开放实习机会",
      venue: "杭州（详见 X 原帖）",
      summary: "看到你在做 AI Agent 应用开发",
      tags: ["AI"]
    },
    CTX
  );
  assert.equal(szRecruit.pass, false);
});

test("regression #9: extra-platforms respects explicit empty rssQueries array without fallback", async () => {
  const res = await fetchExtraPlatforms({
    enabled: true,
    juejin: { enabled: false },
    eventbrite: { enabled: false },
    mediaRss: { enabled: false },
    expoAndLabs: { enabled: false },
    jike: { enabled: false },
    embodiedHardware: { enabled: false },
    vcIndustry: { enabled: false },
    nicheCommunities: {
      enabled: true,
      bonjourDirect: false,
      eleduckApiUrl: "",
      v2exApiUrl: "",
      rssQueries: []
    }
  });
  assert.equal(res.events.length, 0);
  assert.deepEqual(res.stats.errors, []);
});

test("regression #10: featured horizon, long-span, series dedup, organizer cap & global cap of 10", () => {
  const mk = (overrides = {}) => ({
    tier: "A",
    date: "2026-12-28",
    endDate: "2026-12-28",
    timeText: "14:00-17:00",
    venue: "杭州市西湖区云谷中心A座",
    feeType: "免费",
    url: "https://lianpu.com/event/test",
    organizer: "测试主办方",
    completeness: 5,
    overallScore: 86,
    ...overrides
  });

  // 1) Far-future (>30d) demoted to "all"
  const farFuture = mk({ date: "2027-03-16", endDate: "2027-03-18" });
  assert.equal(classifyPublishBucket(farFuture, TODAY), "all");

  // 2) Long-span (>30d) evergreen listing demoted to "all"
  const longSpan = mk({ date: "2026-12-19", endDate: "2027-03-14" });
  assert.equal(classifyPublishBucket(longSpan, TODAY), "all");

  // 3) Lead-gen title noise demoted to "all"
  const leadGen = mk({ title: "光年AI·AI智能体获客实战工作坊" });
  assert.equal(classifyPublishBucket(leadGen, TODAY), "all");

  // 4) Series dedup keeps only 1 (earliest upcoming on tie)
  const s3 = { ...mk({ title: "Codex 实战 第三期：一个下午学会 AI 自动剪辑", date: "2026-12-26", endDate: "2026-12-26", organizer: "上桌！" }), publishBucket: "featured" };
  const s4 = { ...mk({ title: "Codex 实战 第四期 ：一个下午学会 AI 自动剪辑", date: "2027-01-02", endDate: "2027-01-02", organizer: "上桌！" }), publishBucket: "featured" };
  const curatedSeries = applyFeaturedCuration([s4, s3], TODAY);
  assert.equal(curatedSeries.filter((x) => x.publishBucket === "featured").length, 1);
  assert.equal(curatedSeries[1].publishBucket, "featured"); // s3 earliest date wins
  assert.equal(curatedSeries[0].publishBucket, "all");

  // 5) Organizer cap max 2
  const orgItems = [1, 2, 3].map((i) => ({
    ...mk({ title: `跨境出海专题 ${i}`, organizer: "雨果跨境", date: `2026-12-2${i + 3}`, endDate: `2026-12-2${i + 3}`, overallScore: 90 - i }),
    publishBucket: "featured"
  }));
  const curatedOrg = applyFeaturedCuration(orgItems, TODAY);
  assert.equal(curatedOrg.filter((x) => x.publishBucket === "featured").length, 2);
  assert.equal(curatedOrg.filter((x) => x.publishBucket === "all").length, 1);

  // 6) Global cap <= 10 across 15 valid items (none dropped)
  const fifteen = Array.from({ length: 15 }, (_, i) => ({
    ...mk({
      title: `杭州独立专题局 ${String.fromCharCode(65 + i)}`,
      organizer: `主办方${i}`,
      overallScore: 95 - i
    }),
    publishBucket: "featured"
  }));
  const curatedAll = applyFeaturedCuration(fifteen, TODAY);
  assert.equal(curatedAll.length, 15);
  assert.equal(curatedAll.filter((x) => x.publishBucket === "featured").length, 10);
  assert.equal(curatedAll.filter((x) => x.publishBucket === "all").length, 5);
});

test("regression #11: classifyCircleBuilding accurately routes 4 circle scenes and excludes book clubs, tool-only classes, stock talks & sold-out events", () => {
  // founder
  for (const t of [
    "登月计划 S8 早期 AI 创业团队招募",
    "进化论·私董饭局 | 创业者聚会 拓展人脉 链接资源！",
    "AI 中国行 2027 企业 AI 落地实战营"
  ]) {
    const res = classifyCircleBuilding({ title: t, category: "创始人·主理人局" });
    assert.equal(res.circleFit, true, `expected founder fit: ${t}`);
    assert.equal(res.circleScene, "founder", `expected founder scene: ${t}`);
    assert.ok(res.circleHint.length > 0);
  }

  // growth
  for (const t of [
    "独立站开年旺季增长峰会——跨境市场拓展与本土经营实战",
    "独立站旺季流量增长孵化营——年度预算分配与获客节奏实战"
  ]) {
    const res = classifyCircleBuilding({ title: t, category: "产业与商业峰会" });
    assert.equal(res.circleFit, true, `expected growth fit: ${t}`);
    assert.equal(res.circleScene, "growth", `expected growth scene: ${t}`);
  }

  // industry
  for (const t of [
    "2027第十三届杭州网红品牌博览会",
    "物理AI（机器人）产业对接大会——连接机器人产业链"
  ]) {
    const res = classifyCircleBuilding({ title: t, category: "产业与商业峰会" });
    assert.equal(res.circleFit, true, `expected industry fit: ${t}`);
    assert.equal(res.circleScene, "industry", `expected industry scene: ${t}`);
  }

  // co-build
  for (const t of [
    "AI PLAY 72H 互动影游全球化黑客松",
    "杭州 AI 线下元旦工作坊 ｜3 小时手搓赛博木鱼"
  ]) {
    const res = classifyCircleBuilding({ title: t, category: "跨界与学术沙龙" });
    assert.equal(res.circleFit, true, `expected co-build fit: ${t}`);
    assert.equal(res.circleScene, "co-build", `expected co-build scene: ${t}`);
  }

  // exclusions
  const excluded = [
    { title: "走进书店的人：阮夕清《鲸歌》新书分享会", category: "跨界与学术沙龙" },
    { title: "读书会 | 刺猬的优雅", category: "跨界与学术沙龙" },
    { title: "Codex 实战 第三期：一个下午学会 AI 自动剪辑", category: "实操工作坊" },
    { title: "机器人产业链深度拆解：板块波动加大，机会在哪？", category: "跨界与学术沙龙" },
    { title: "登月计划 S8 早期 AI 创业团队招募", category: "创始人·主理人局", registrationStatus: "报名已满" },
    { title: "2026浙江省商会年会暨年度颁奖盛典", category: "产业与商业峰会" }
  ];
  for (const item of excluded) {
    const res = classifyCircleBuilding(item);
    assert.equal(res.circleFit, false, `expected excluded: ${item.title}`);
    assert.equal(res.circleScene, null);
  }
});
