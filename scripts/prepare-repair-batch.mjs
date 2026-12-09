import fs from 'node:fs';
const d=JSON.parse(fs.readFileSync('radar-live.json','utf8')),now=new Date().toISOString();
const lesson={...d.events.find(e=>e.id==='landing-content')};
lesson.requirements='适合已有真实产品或服务、希望用内容获客的人；请带电脑及可公开或已脱敏的业务资料。';lesson.summary='围绕自己的产品和服务梳理客户需求，现场用AI完成未来7天的获客内容初稿。';lesson.checked_at=now;
const conf={...d.events.find(e=>e.id==='seeconf-2026')};
conf.time='一天；具体签到时间以主办方参会指南为准';conf.venue='杭州蚂蚁集团A空间，具体楼栋及导航以官方参会指南为准';conf.requirements='需实名购票，一张门票对应一个证件和手机号；港澳台居民按票务页联系主办方核验。';conf.fee='超级早鸟79元，截至2026-10-24 23:59，限200张；早鸟99元，截至11月8日23:59，均售完即止；其他票档以报名页为准。';conf.note='票务页明确不支持退票，购票前核对行程；0.1元为无效测试票，VIP免费票需主办方审核，不代表普通参会免费。';conf.checked_at=now;
const batch={events:[lesson,conf],candidates:[{title:'AI切磋大会·杭州·未来数智港：场次及地点信息冲突待核',url:'https://events.waytoagi.com/events/ai-%E5%88%87%E7%A3%8B%E5%A4%A7%E4%BC%9A-%E6%9D%AD%E5%B7%9E-%E6%9C%AA%E6%9D%A5%E6%95%B0%E6%99%BA%E6%B8%AF-e_ce3e54f9cb',source:'WaytoAGI官方活动',note:'本轮实际打开官方原文：顶部写上城区及10月24日，正文写云谷中心暂定及10月24—25日；与既有东站场次链接不同，保留线索待主办方确认，不自动合并替换。'}],update_note:'2026-10-23本轮真实检索核验：搜索杭州未来活动及WaytoAGI、模力工场、AI落地圈和SEEConf正式来源。实际重读AI落地圈官网和SEEConf主办方百格报名页，更新2条活动的准备要求、票价截止、实名及退票说明；WaytoAGI新页面存在日期地点冲突，保留候选线索；模力原页动态内容未完整读取。未宣称已读取全部37渠道。已将缺少Sites接口的旧云端任务替换为当前Codex会话六小时任务；此任务需电脑联网且Codex运行。'};
fs.writeFileSync('repair-batch.json',JSON.stringify(batch,null,2));console.log(JSON.stringify({updated:batch.events.map(e=>e.id),checked_at:now}));
