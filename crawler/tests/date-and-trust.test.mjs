import { test } from "node:test";
import assert from "node:assert/strict";
import { toIsoDate, parseDateRangeFromTimeText } from "../lib/normalize.mjs";
import {
  validateEventTrustworthiness,
  sanitizeEventTrustworthiness,
  isLikelyCrawlTimestamp
} from "../lib/pipeline.mjs";

const REF_DATE = "2026-12-22";

test("toIsoDate table-driven tests (Z, +08:00, pure date, Chinese date, invalid)", () => {
  const cases = [
    // UTC Z strings -> Asia/Shanghai (+08:00)
    ["2026-12-21T16:00:00.000Z", "2026-12-22"],
    ["2026-12-21T15:59:59.000Z", "2026-12-21"],
    ["2026-12-31T16:00:00Z", "2027-01-01"],
    // Explicit +08:00 / offset strings
    ["2026-12-22T00:00:00+08:00", "2026-12-22"],
    ["2026-12-22T23:59:59+08:00", "2026-12-22"],
    ["2026-12-21 16:00:00 UTC", "2026-12-22"],
    // Pure ISO dates
    ["2026-12-27", "2026-12-27"],
    ["2027-01-08", "2027-01-08"],
    // Chinese dates (with & without year)
    ["2026年12月27日", "2026-12-27"],
    ["2026年1月8日", "2026-01-08"],
    ["12月27日", "2026-12-27"],
    ["1月8日", "2027-01-08"],
    // Slash / dot dates
    ["2027.03.25", "2027-03-25"],
    ["2026/12/22", "2026-12-22"],
    // Invalid inputs
    ["", null],
    [null, null],
    [undefined, null],
    ["not-a-date", null],
    ["2026-13-45", null],
    ["2026-02-30", null],
    ["12345", null]
  ];

  for (const [input, expected] of cases) {
    assert.equal(
      toIsoDate(input, REF_DATE),
      expected,
      `toIsoDate(${JSON.stringify(input)}) should equal ${JSON.stringify(expected)}`
    );
  }
});

test("parseDateRangeFromTimeText derives start & end dates including cross-year ranges", () => {
  assert.deepEqual(
    parseDateRangeFromTimeText("12月22日 18:00 - 21:30", REF_DATE),
    { date: "2026-12-22", endDate: "2026-12-22" }
  );
  assert.deepEqual(
    parseDateRangeFromTimeText("1月8日 00:00 - 1月10日 23:59", REF_DATE),
    { date: "2027-01-08", endDate: "2027-01-10" }
  );
  assert.deepEqual(
    parseDateRangeFromTimeText("12月26日 09:00 - 12月27日 18:00", REF_DATE),
    { date: "2026-12-26", endDate: "2026-12-27" }
  );
  assert.deepEqual(
    parseDateRangeFromTimeText("12月31日 20:00 - 1月2日 18:00", REF_DATE),
    { date: "2026-12-31", endDate: "2027-01-02" }
  );
});

test("validateEventTrustworthiness catches speculative reason, platform organizer, crawl timestamp, and date mismatch", () => {
  const fixedNowMs = Date.parse("2026-12-22T16:43:00+08:00");

  // 1. Low completeness / social tier with speculative reason
  const badReason = validateEventTrustworthiness({
    title: "杭州AI小局",
    tier: "D",
    completeness: 2,
    organizer: "小王",
    recommendReason: "主理人闭门交流，适合带项目现场对接"
  });
  assert.equal(badReason.ok, false);
  assert.ok(badReason.errors.some((e) => e.startsWith("speculative_reason_on_low_trust")));

  // 2. Platform name used as organizer (Douban / 活动行)
  for (const badOrg of ["Douban", "活动行", "活动行主办方", "豆瓣同城"]) {
    const res = validateEventTrustworthiness({
      title: "杭州线下沙龙",
      tier: "A",
      completeness: 5,
      organizer: badOrg,
      recommendReason: "主题分享"
    });
    assert.equal(res.ok, false, `Organizer "${badOrg}" must fail validation`);
    assert.ok(res.errors.some((e) => e.startsWith("platform_as_organizer")));
  }

  // 3. Crawl timestamp in timeText
  assert.equal(isLikelyCrawlTimestamp("2026-12-22 16:43", fixedNowMs), true);
  assert.equal(isLikelyCrawlTimestamp("2026-12-27 13:00", fixedNowMs), false);

  // 4. Date contradicts timeText
  const mismatch = validateEventTrustworthiness({
    title: "AI for Science",
    tier: "A",
    completeness: 5,
    date: "2026-12-22",
    timeText: "12月23日 14:00 - 18:00",
    organizer: "西湖大学",
    recommendReason: "学术交流"
  });
  assert.equal(mismatch.ok, false);
  assert.ok(mismatch.errors.some((e) => e.startsWith("date_timeText_mismatch")));

  // 5. sanitizeEventTrustworthiness fixes all of the above cleanly
  const cleaned = sanitizeEventTrustworthiness(
    {
      title: "AI 线下局",
      sourceId: "xiaohongshu",
      sourceName: "小红书",
      tier: "D",
      completeness: 2,
      organizer: "Douban",
      timeText: "2026-12-22 16:43",
      recommendReason: "适合带项目现场交流，主理人闭门"
    },
    { todayStr: REF_DATE, nowMs: fixedNowMs }
  );
  assert.equal(cleaned.organizer, "主办方待核实");
  assert.equal(cleaned.timeText, "");
  assert.equal(validateEventTrustworthiness(cleaned, { nowMs: fixedNowMs }).ok, true);
});
