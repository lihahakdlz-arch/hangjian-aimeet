import { fetchJson, mapPool } from "../lib/http.mjs";
import { normalizeEvent, isHangzhouRelated } from "../lib/normalize.mjs";
import { isBroadTargetEvent } from "./_filters.mjs";

function mapLumaEntry(entry, sourceName = "Luma · 杭州") {
  const ev = entry.event || entry;
  if (!ev || !ev.name) return null;

  const geo = ev.geo_address_info || {};
  const venueParts = [geo.address, geo.city_state || geo.city, geo.full_address].filter(Boolean);
  const venue = venueParts[0] || "杭州（Luma 报名后可见地址）";
  const hosts = (entry.hosts || []).map((h) => h.name).filter(Boolean).join(" / ");
  const calName = entry.calendar?.name || "";
  const organizer = hosts || calName || "Luma 主理人";

  const ticket = entry.ticket_info || {};
  let feeText = "待确认";
  if (ticket.is_free === true) {
    feeText = "免费";
  } else if (ticket.price?.cents > 0) {
    const amt = (ticket.price.cents / 100).toFixed(0);
    const cur = ticket.price.currency === "cny" ? "¥" : "$";
    feeText = `${cur}${amt}`;
  }

  let regStatus = "报名开放";
  if (ticket.is_sold_out) regStatus = "已报满";
  else if (ticket.require_approval) regStatus = "需审核";

  const startDate = ev.start_at ? new Date(ev.start_at) : null;
  let timeText = "";
  if (startDate && !Number.isNaN(startDate.getTime())) {
    const bj = new Date(startDate.getTime() + 8 * 3600 * 1000);
    timeText = bj.toISOString().slice(11, 16);
  }

  return normalizeEvent({
    id: `luma-${ev.api_id || ev.url}`,
    title: ev.name,
    summary: entry.description_mirror?.content?.[0]?.content?.[0]?.text || `${organizer} 发起的杭州线下活动`,
    startAt: ev.start_at,
    endAt: ev.end_at,
    timeText,
    venue,
    feeText,
    registrationStatus: regStatus,
    organizer,
    coverUrl: ev.cover_url || "",
    url: `https://lu.ma/${ev.url}`,
    sourceId: "luma",
    sourceName,
    trustLevel: "official",
    tags: ["Luma", "AI"]
  });
}

export async function fetchLumaBySlug(slug, sourceName = "Luma") {
  const clean = String(slug)
    .replace(/^https?:\/\/(?:www\.)?(?:lu\.ma|luma\.com)\//i, "")
    .replace(/[/?#].*$/, "")
    .trim();
  if (!clean) return null;
  const res = await fetchJson(`https://api2.luma.com/url?url=${encodeURIComponent(clean)}`, { timeoutMs: 10000 });
  if (!res.ok || !res.data) return null;
  if (res.data.kind === "event" && res.data.data) {
    return mapLumaEntry(res.data.data, sourceName);
  }
  return null;
}

export async function crawlLuma(cfg, extraSlugs = []) {
  if (!cfg?.enabled) return { source: "luma", events: [], stats: { skipped: true } };
  const events = [];
  const errors = [];

  // 1. Geo discover around Hangzhou
  const { latitude = 30.2741, longitude = 120.1551, limit = 50 } = cfg.geo || {};
  const disc = await fetchJson(
    `https://api2.luma.com/discover/get-paginated-events?latitude=${latitude}&longitude=${longitude}&pagination_limit=${limit}`
  );
  if (disc.ok && Array.isArray(disc.data?.entries)) {
    for (const entry of disc.data.entries) {
      const mapped = mapLumaEntry(entry, "Luma · 杭州发现");
      if (mapped && (isHangzhouRelated(`${mapped.title} ${mapped.venue}`) || true)) {
        events.push(mapped);
      }
    }
  } else if (!disc.ok) {
    errors.push(`discover: HTTP ${disc.status}`);
  }

  // 2. Community calendars
  const calSlugs = cfg.calendarSlugs || [];
  await mapPool(calSlugs, 3, async (slug) => {
    const info = await fetchJson(`https://api2.luma.com/url?url=${encodeURIComponent(slug)}`, { timeoutMs: 10000 });
    const calId = info.data?.data?.calendar?.api_id;
    if (!calId) return;
    const items = await fetchJson(
      `https://api2.luma.com/calendar/get-items?calendar_api_id=${encodeURIComponent(calId)}&period=future`,
      { timeoutMs: 10000 }
    );
    for (const entry of items.data?.entries || []) {
      const ev = entry.event || entry;
      const geo = ev?.geo_address_info || {};
      const rawPlace = `${ev?.name || ""} ${geo.city || ""} ${geo.city_state || ""} ${geo.address || ""} ${geo.full_address || ""}`;
      if (!isHangzhouRelated(rawPlace)) continue;
      const mapped = mapLumaEntry(entry, `Luma · ${slug}`);
      if (mapped) {
        events.push(mapped);
      }
    }
  });

  // 3. Known + externally discovered slugs (e.g. from X tweets)
  const allSlugs = [...new Set([...(cfg.knownEventSlugs || []), ...extraSlugs])];
  await mapPool(allSlugs, 4, async (slug) => {
    const mapped = await fetchLumaBySlug(slug, "Luma · 定向直达");
    if (mapped && isBroadTargetEvent(mapped.title, mapped.summary, mapped.tags)) {
      events.push(mapped);
    }
  });

  return {
    source: "luma",
    events,
    stats: { fetched: events.length, errors }
  };
}
