import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resolveSourceTier,
  computeCompleteness,
  evaluateL1HardFilter,
  calibrateWithTier,
  classifyPublishBucket
} from "../lib/pipeline.mjs";
import { deduplicateEvents } from "../lib/normalize.mjs";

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
