import { fetchJson, fetchText } from "../lib/http.mjs";
import { normalizeEvent, stripTags, isHangzhouRelated, isAiRelated, toIsoDate, extractEventDate } from "../lib/normalize.mjs";

export async function crawlOfficialCn(cfg) {
  if (!cfg?.enabled) return { source: "official", events: [], stats: { skipped: true } };
  const events = [];
  const errors = [];

  // 1. TRAE official Discourse forum (JSON)
  if (cfg.traeForumCategoryJson) {
    const res = await fetchJson(cfg.traeForumCategoryJson, { timeoutMs: 12000 });
    if (res.ok && Array.isArray(res.data?.topic_list?.topics)) {
      for (const t of res.data.topic_list.topics) {
        const title = t.title || "";
        if (!/杭州|杭城|全国|巡回/i.test(title)) continue;
        if (/回顾|总结|复盘/.test(title)) continue;
        const date = toIsoDate(title) || toIsoDate(t.created_at);
        events.push(
          normalizeEvent({
            id: `trae-${t.id}`,
            title,
            summary: `TRAE 官方社区线下活动通知（发帖时间：${(t.created_at || "").slice(0, 10)}）`,
            date,
            venue: "杭州（详见 TRAE 社区原帖）",
            organizer: "TRAE 官方社区",
            feeText: "免费",
            url: `https://forum.trae.cn/t/${t.slug || "topic"}/${t.id}`,
            sourceId: "official",
            sourceName: "TRAE 官方社区",
            trustLevel: "official",
            tags: ["TRAE", "AI 编程"]
          })
        );
      }
    } else if (!res.ok) {
      errors.push(`TRAE: HTTP ${res.status}`);
    }
  }

  // 2. SegmentFault Events
  if (cfg.segmentfaultUrl) {
    const res = await fetchText(cfg.segmentfaultUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const cards = [...res.text.matchAll(/<a[^>]+href="(\/e\/\d+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const seen = new Set();
      for (const m of cards) {
        const url = `https://segmentfault.com${m[1]}`;
        if (seen.has(url)) continue;
        const txt = stripTags(m[2]);
        if (!isHangzhouRelated(txt) || !isAiRelated(txt)) continue;
        seen.add(url);
        const dm = txt.match(/(202\d[-/.年]\d{1,2}[-/.月]\d{1,2})/);
        events.push(
          normalizeEvent({
            title: txt.slice(0, 80),
            summary: txt,
            date: dm ? toIsoDate(dm[1]) : null,
            venue: "杭州（详见思否活动页）",
            organizer: "SegmentFault 思否",
            url,
            sourceId: "official",
            sourceName: "SegmentFault 思否",
            trustLevel: "official",
            tags: ["开发者", "AI"]
          })
        );
      }
    } else {
      errors.push(`SegmentFault: HTTP ${res.status}`);
    }
  }

  // 3. Qishifu DemoDay (local Hangzhou organizer)
  if (cfg.qishifuUrl) {
    const res = await fetchText(cfg.qishifuUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const text = stripTags(res.text);
      const dm = text.match(/(202\d[年\-/.]\d{1,2}[月\-/.]\d{1,2})/);
      if (dm && isHangzhouRelated(text)) {
        events.push(
          normalizeEvent({
            id: `qishifu-${toIsoDate(dm[1])}`,
            title: "启师傅 AI Demo Day · 杭州站",
            summary: text.slice(0, 180),
            date: toIsoDate(dm[1]),
            venue: "杭州（详见启师傅 Demo Day 官网）",
            organizer: "启师傅 · AI Builder",
            feeText: "待确认",
            url: cfg.qishifuUrl,
            sourceId: "official",
            sourceName: "启师傅 Demo Day",
            trustLevel: "official",
            category: "黑客松·Demo",
            tags: ["Demo Day", "主理人", "AI"]
          })
        );
      }
    } else {
      errors.push(`Qishifu: HTTP ${res.status}`);
    }
  }

  // 4. ModelScope 魔搭社区线下活动
  if (cfg.modelscopeUrl) {
    const res = await fetchText(cfg.modelscopeUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const hzHits = [...res.text.matchAll(/杭州[^"\\<]{2,50}/g)];
      const seenMs = new Set();
      for (const m of hzHits) {
        const snippet = m[0].replace(/\\n|\\t|"/g, " ").trim();
        if (!isAiRelated(snippet) && !/大会|生态|沙龙|黑客松|开源|训练营|活动/.test(snippet)) continue;
        const eventDate = extractEventDate(snippet);
        if (!eventDate) continue;
        const cleanTitle = snippet.replace(/[（(][^）)]*[）)]/g, "").trim();
        if (cleanTitle.length < 5 || seenMs.has(cleanTitle)) continue;
        seenMs.add(cleanTitle);
        events.push(
          normalizeEvent({
            id: `modelscope-${eventDate}-${cleanTitle.slice(0, 12)}`,
            title: cleanTitle,
            summary: `阿里魔搭开发者社区（ModelScope）官方线下活动：${snippet}，点击前往魔搭活动页查看详情与报名。`,
            date: eventDate,
            dateConfirmed: true,
            venue: "杭州 · 云谷魔搭开发者中心（详见魔搭活动页）",
            organizer: "魔搭 ModelScope 社区",
            feeText: "免费",
            url: cfg.modelscopeUrl,
            sourceId: "official",
            sourceName: "魔搭 ModelScope",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["魔搭", "开源", "AI"]
          })
        );
      }
    } else {
      errors.push(`ModelScope: HTTP ${res.status}`);
    }
  }

  return {
    source: "official",
    events,
    stats: { fetched: events.length, errors }
  };
}
