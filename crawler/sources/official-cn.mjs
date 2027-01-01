import { fetchJson, fetchText } from "../lib/http.mjs";
import { decodeHtml, normalizeEvent, stripTags, isHangzhouRelated, toIsoDate, extractEventDate } from "../lib/normalize.mjs";
import { isBroadTargetEvent, PAST_RECAP_RE, FETCH_NOISE_RE } from "./_filters.mjs";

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
        const pubDate = toIsoDate(t.created_at);
        const date = extractEventDate(title, pubDate);
        events.push(
          normalizeEvent({
            id: `trae-${t.id}`,
            title,
            summary: `TRAE 官方社区线下活动通知，点击前往原帖查看时间与报名方式。`,
            date,
            dateConfirmed: Boolean(date),
            publishedAt: pubDate,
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

  // 2. SegmentFault Events (overseas CI runners occasionally time out; treat status 0 as soft skip)
  if (cfg.segmentfaultUrl) {
    const res = await fetchText(cfg.segmentfaultUrl, { timeoutMs: 18000, retries: 1 });
    if (res.ok) {
      const cards = [...res.text.matchAll(/<a[^>]+href="(\/e\/\d+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const seen = new Set();
      for (const m of cards) {
        const url = `https://segmentfault.com${m[1]}`;
        if (seen.has(url)) continue;
        const txt = stripTags(m[2]);
        if (!isHangzhouRelated(txt) || !isBroadTargetEvent(txt) || FETCH_NOISE_RE.test(txt)) continue;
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
            tags: ["开发者", "科技"]
          })
        );
      }
    } else if (res.status > 0) {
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
        if (!isBroadTargetEvent(snippet) && !/大会|生态|沙龙|黑客松|开源|训练营|活动/.test(snippet)) continue;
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

  // 5. Tencent Cloud Developer Salon (Hangzhou city=1098)
  if (cfg.tencentSalonUrl) {
    const res = await fetchText(cfg.tencentSalonUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const cardRe =
        /<a[^>]+href="(https:\/\/cloud\.tencent\.com\/developer\/salon\/[^"]+)"[^>]*class="[^"]*com-2-activity-panel[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
      const seenTc = new Set();
      for (const m of res.text.matchAll(cardRe)) {
        const url = m[1];
        const block = m[2];
        if (seenTc.has(url)) continue;
        const title = decodeHtml((block.match(/com-2-activity-panel-title">([\s\S]*?)<\/h3>/i)?.[1] || "").trim());
        if (!title) continue;
        const infos = [...block.matchAll(/com-2-activity-panel-info">([\s\S]*?)<\/span>/gi)].map((x) =>
          stripTags(x[1]).trim()
        );
        const date = toIsoDate(infos[0] || "");
        const city = infos[1] || "";
        const status = stripTags(block.match(/mark-cnt">([\s\S]*?)<\/span>/i)?.[1] || "") || "报名开放";
        if (city && !/杭州/.test(city) && !isHangzhouRelated(title)) continue;
        if (!isBroadTargetEvent(title) && !/WorkBuddy|FDE|架构师|开发者|智能|模型|Agent|云原生|出海|安全|架构/i.test(title)) continue;
        const cover = block.match(/background-image:url\(([^)]+)\)/i)?.[1]?.replace(/["']/g, "") || "";
        seenTc.add(url);
        events.push(
          normalizeEvent({
            id: `tencent-${url.split("/").pop()}`,
            title,
            summary: `腾讯云开发者社区杭州线下技术沙龙（状态：${status}），点击直达腾讯云官方页面报名。`,
            date,
            dateConfirmed: Boolean(date),
            venue: "杭州（详见腾讯云开发者沙龙页）",
            organizer: "腾讯云开发者社区",
            feeText: "免费",
            registrationStatus: status,
            coverUrl: cover,
            url,
            sourceId: "official",
            sourceName: "腾讯云开发者沙龙",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["腾讯云", "开发者", "AI"]
          })
        );
      }
    } else {
      errors.push(`TencentSalon: HTTP ${res.status}`);
    }
  }

  // 6. CCF YOCSEF 杭州
  if (cfg.ccfYocsefUrl) {
    const res = await fetchText(cfg.ccfYocsefUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const linkRe = /<a[^>]+href="([^"]*\/YOCSEF\/Branches\/Hangzhou\/News\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const seenCcf = new Set();
      for (const m of res.text.matchAll(linkRe)) {
        const rawHref = m[1];
        const title = decodeHtml(stripTags(m[2])).trim();
        if (!title || title.length < 6) continue;
        const url = rawHref.startsWith("http") ? rawHref : `https://www.ccf.org.cn${rawHref}`;
        if (seenCcf.has(url)) continue;
        if (PAST_RECAP_RE.test(title)) continue;
        if (!isBroadTargetEvent(title) && !/OPC|智能|大模型|算法|算力|机器人|AI|学术|论坛|科技|产业/i.test(title)) continue;
        const dm = rawHref.match(/(\d{4}-\d{2}-\d{2})/);
        const pubDate = dm ? dm[1] : null;
        const eventDate = extractEventDate(title, pubDate);
        seenCcf.add(url);
        events.push(
          normalizeEvent({
            id: `ccf-hz-${url.split("/").pop().replace(/\..*$/, "")}`,
            title,
            summary: `CCF YOCSEF 杭州技术论坛与观点论坛，点击查看官方公告。`,
            date: eventDate,
            dateConfirmed: Boolean(eventDate),
            publishedAt: pubDate,
            venue: "杭州（详见 CCF YOCSEF 杭州公告）",
            organizer: "CCF YOCSEF 杭州",
            feeText: "免费",
            registrationStatus: "官方公告",
            url,
            sourceId: "official",
            sourceName: "CCF YOCSEF 杭州",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["CCF", "学术论坛", "AI"]
          })
        );
      }
    } else {
      errors.push(`CCF-YOCSEF: HTTP ${res.status}`);
    }
  }

  // 7. Meetup Hangzhou AI (__NEXT_DATA__ __APOLLO_STATE__)
  if (cfg.meetupUrl) {
    const res = await fetchText(cfg.meetupUrl, { timeoutMs: 14000 });
    if (res.ok) {
      const nm = res.text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (nm) {
        try {
          const nextData = JSON.parse(nm[1]);
          const apollo = nextData?.props?.pageProps?.__APOLLO_STATE__ || {};
          const seenMu = new Set();
          for (const val of Object.values(apollo)) {
            if (!val || val.__typename !== "Event" || !val.title || !val.eventUrl) continue;
            if (seenMu.has(val.eventUrl)) continue;
            const venueObj = val.venue?.__ref ? apollo[val.venue.__ref] : val.venue;
            const venueStr = [venueObj?.name, venueObj?.city, venueObj?.address].filter(Boolean).join(" · ");
            const hay = `${val.title} ${venueStr}`;
            if (!isBroadTargetEvent(hay)) continue;
            if (val.isOnline || !isHangzhouRelated(hay)) continue;
            seenMu.add(val.eventUrl);
            const date = val.dateTime ? toIsoDate(val.dateTime) : null;
            events.push(
              normalizeEvent({
                id: `meetup-${val.id || seenMu.size}`,
                title: val.title,
                summary: `Meetup 杭州国际化 AI 社群活动，点击前往 Meetup 官方页面查看详情与 RSVP。`,
                startAt: val.dateTime || null,
                date,
                dateConfirmed: Boolean(date),
                venue: venueStr || "杭州（详见 Meetup 页面）",
                organizer: "Meetup · Hangzhou",
                feeText: "待确认",
                registrationStatus: "RSVP 开放",
                url: val.eventUrl,
                sourceId: "official",
                sourceName: "Meetup · 杭州",
                channel: "official",
                contentType: "event",
                trustLevel: "official",
                tags: ["Meetup", "国际化", "AI"]
              })
            );
          }
        } catch {
          errors.push("Meetup: parse __NEXT_DATA__ failed");
        }
      }
    } else {
      errors.push(`Meetup: HTTP ${res.status}`);
    }
  }

  // 8. 观猹 Watcha 线下活动
  if (cfg.watchaUrl) {
    const res = await fetchText(cfg.watchaUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const links = [...res.text.matchAll(/<a[^>]+href="(\/activities\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const seenW = new Set();
      for (const m of links) {
        const url = `https://watcha.cn${m[1]}`;
        if (seenW.has(url)) continue;
        const txt = stripTags(m[2]);
        if (!txt || txt.length < 6) continue;
        if (!isHangzhouRelated(txt) || !isBroadTargetEvent(txt) || FETCH_NOISE_RE.test(txt)) continue;
        seenW.add(url);
        const eventDate = extractEventDate(txt);
        events.push(
          normalizeEvent({
            id: `watcha-${m[1].split("/").pop()}`,
            title: txt.slice(0, 72),
            summary: `观猹社区杭州 AI 线下活动：${txt.slice(0, 180)}`,
            date: eventDate,
            dateConfirmed: Boolean(eventDate),
            venue: "杭州（详见观猹活动页）",
            organizer: "观猹 Watcha",
            feeText: /免费/.test(txt) ? "免费" : "待确认",
            url,
            sourceId: "official",
            sourceName: "观猹 Watcha",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["观猹", "AI产品", "创作者"]
          })
        );
      }
    } else {
      errors.push(`Watcha: HTTP ${res.status}`);
    }
  }

  // 9. 模力工场 AGI Camp
  if (cfg.agicampUrl) {
    const res = await fetchText(cfg.agicampUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const blocks = [...res.text.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const seenA = new Set();
      for (const m of blocks) {
        const txt = stripTags(m[2]);
        if (!txt || txt.length < 8) continue;
        if (!isHangzhouRelated(txt) || !isBroadTargetEvent(txt) || FETCH_NOISE_RE.test(txt)) continue;
        const url = m[1].startsWith("http") ? m[1] : `https://meet.agicamp.com${m[1].startsWith("/") ? "" : "/"}${m[1]}`;
        if (seenA.has(url)) continue;
        seenA.add(url);
        const eventDate = extractEventDate(txt);
        events.push(
          normalizeEvent({
            title: txt.slice(0, 76),
            summary: `模力工场 AGI Camp 杭州 AI 实战活动：${txt.slice(0, 180)}`,
            date: eventDate,
            dateConfirmed: Boolean(eventDate),
            venue: "杭州（详见模力工场活动页）",
            organizer: "模力工场 AGI Camp",
            feeText: /免费/.test(txt) ? "免费" : "待确认",
            url,
            sourceId: "official",
            sourceName: "模力工场 AGI Camp",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["模力工场", "大模型", "实操"]
          })
        );
      }
    } else {
      errors.push(`AGICamp: HTTP ${res.status}`);
    }
  }

  // 10. 阿里云开发者社区实战营/线下活动（/activity 已 404，自动迁移至 /trainingcamp）
  if (cfg.aliyunActivityUrl || cfg.aliyunTrainingCampUrl) {
    const rawAliUrl = cfg.aliyunTrainingCampUrl || cfg.aliyunActivityUrl;
    const aliUrl = /\/activity\/?$/.test(rawAliUrl)
      ? "https://developer.aliyun.com/trainingcamp"
      : rawAliUrl;
    const res = await fetchText(aliUrl, { timeoutMs: 12000, retries: 1 });
    if (res.ok) {
      const links = [
        ...res.text.matchAll(
          /<a[^>]+href="(https:\/\/developer\.aliyun\.com\/(?:activity|trainingcamp|live)\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
        )
      ];
      const seenAli = new Set();
      for (const m of links) {
        const url = m[1].split("?")[0];
        if (seenAli.has(url)) continue;
        const txt = stripTags(m[2]);
        if (!txt || txt.length < 8) continue;
        if (!isHangzhouRelated(txt) || !isBroadTargetEvent(txt) || FETCH_NOISE_RE.test(txt)) continue;
        seenAli.add(url);
        const eventDate = extractEventDate(txt);
        events.push(
          normalizeEvent({
            title: txt.slice(0, 76),
            summary: `阿里云开发者社区杭州线下技术活动：${txt.slice(0, 180)}`,
            date: eventDate,
            dateConfirmed: Boolean(eventDate),
            venue: "杭州 · 云谷/云栖（详见阿里云开发者社区）",
            organizer: "阿里云开发者社区",
            feeText: "免费",
            url,
            sourceId: "official",
            sourceName: "阿里云开发者社区",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["阿里云", "开发者", "云谷"]
          })
        );
      }
    } else if (res.status !== 404) {
      errors.push(`AliyunTrainingCamp: HTTP ${res.status}`);
    }
  }

  // 11. 开源中国 OSCHINA 线下技术活动
  if (cfg.oschinaEventUrl) {
    const res = await fetchText(cfg.oschinaEventUrl, { timeoutMs: 12000 });
    if (res.ok) {
      const links = [...res.text.matchAll(/<a[^>]+href="(https:\/\/www\.oschina\.net\/event\/\d+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const seenOsc = new Set();
      for (const m of links) {
        const url = m[1];
        if (seenOsc.has(url)) continue;
        const txt = stripTags(m[2]);
        if (!txt || txt.length < 6) continue;
        if (!isHangzhouRelated(txt) || !isBroadTargetEvent(txt) || FETCH_NOISE_RE.test(txt)) continue;
        seenOsc.add(url);
        const eventDate = extractEventDate(txt);
        events.push(
          normalizeEvent({
            title: txt.slice(0, 76),
            summary: `开源中国 OSCHINA 杭州开发者线下活动：${txt.slice(0, 180)}`,
            date: eventDate,
            dateConfirmed: Boolean(eventDate),
            venue: "杭州（详见 OSCHINA 活动页）",
            organizer: "开源中国 OSCHINA",
            feeText: /免费/.test(txt) ? "免费" : "待确认",
            url,
            sourceId: "official",
            sourceName: "开源中国 OSCHINA",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["开源", "开发者", "AI"]
          })
        );
      }
    } else {
      errors.push(`OSCHINA: HTTP ${res.status}`);
    }
  }

  // 12. GDG Hangzhou Official JSON API (gdg.community.dev chapter=615)
  if (cfg.gdgHangzhouApiUrl) {
    const res = await fetchJson(cfg.gdgHangzhouApiUrl, { timeoutMs: 12000 });
    if (res.ok && Array.isArray(res.data?.results)) {
      for (const item of res.data.results) {
        const title = decodeHtml(item.title || "").trim();
        if (!title) continue;
        const startDate = toIsoDate(item.start_date);
        if (!startDate) continue;
        const endDate = toIsoDate(item.end_date) || startDate;

        const venueName = decodeHtml(item.venue_name || "").trim();
        const venueAddress = decodeHtml(item.venue_address || "").trim();
        const venueCombined = [venueName, venueAddress].filter(Boolean).join(" · ");
        const isVirtualOnly =
          item.is_virtual_event === true ||
          /^(?:virtual|online|线上|纯线上)$/i.test(venueName) ||
          (/virtual|online|zoom|google\s*meet|腾讯会议|线上直播/i.test(`${title} ${venueCombined}`) &&
            !venueAddress);
        if (isVirtualOnly) continue;

        let timeText = "";
        if (item.start_date && /\d{2}:\d{2}/.test(item.start_date)) {
          const sd = new Date(item.start_date);
          if (!Number.isNaN(sd.getTime())) {
            const bjStart = new Date(sd.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16);
            if (item.end_date && /\d{2}:\d{2}/.test(item.end_date)) {
              const ed = new Date(item.end_date);
              const bjEnd = !Number.isNaN(ed.getTime())
                ? new Date(ed.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16)
                : "";
              timeText = bjEnd ? `${bjStart}-${bjEnd}` : bjStart;
            } else {
              timeText = bjStart;
            }
          }
        }

        const eventUrl = item.url
          ? item.url.startsWith("http")
            ? item.url
            : `https://gdg.community.dev${item.url}`
          : "https://gdg.community.dev/gdg-hangzhou/";

        events.push(
          normalizeEvent({
            id: `gdg-hz-${item.id || startDate}`,
            title,
            summary:
              decodeHtml(item.description_short || "").trim() ||
              `GDG Hangzhou（谷歌开发者社区杭州）官方线下技术活动，点击前往 GDG 官网报名。`,
            date: startDate,
            endDate,
            startAt: item.start_date || null,
            endAt: item.end_date || null,
            timeText,
            venue: venueCombined || "杭州（详见 GDG Hangzhou 官网）",
            organizer: "GDG Hangzhou",
            feeText: "免费",
            registrationStatus: "报名开放",
            coverUrl: item.cropped_picture_url || item.picture?.url || "",
            url: eventUrl,
            sourceId: "official",
            sourceName: "GDG Hangzhou",
            channel: "official",
            contentType: "event",
            trustLevel: "official",
            tags: ["GDG", "Google", "开发者", "AI"]
          })
        );
      }
    } else if (!res.ok) {
      errors.push(`GDG Hangzhou: HTTP ${res.status}`);
    }
  }

  return {
    source: "official",
    events,
    stats: { fetched: events.length, errors }
  };
}
