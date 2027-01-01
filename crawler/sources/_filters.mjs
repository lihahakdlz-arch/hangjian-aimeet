import {
  isAiRelated,
  YOUNG_BUSINESS_RE,
  TRADITIONAL_OLD_GUARD_RE,
  PURE_LITERARY_CLUB_RE,
  isPureLiteraryClub
} from "../lib/normalize.mjs";

export { YOUNG_BUSINESS_RE, TRADITIONAL_OLD_GUARD_RE, PURE_LITERARY_CLUB_RE, isPureLiteraryClub };

/**
 * Broadened target-topic matcher for 「杭见」:
 * Covers AI + 泛科技 / 创业 / 产业商业 / 投融资 / 硬件 / 出海 / 35岁内年轻商务拓展 / 有趣青年跨界沙龙 / 高校科研 / 园区创新.
 * Used at fetch time so non-pure-AI tech, startup, young business, and fun salon events are NOT dropped
 * before downstream dual-dimension scoring.
 */
export const BROAD_TARGET_RE =
  /\bAI\b|AIGC|AGI|LLM|RAG|Agent|MCP|SaaS|Web3|IoT|OPC|VC|PE|IPO|ESG|硬件|智能硬件|具身智能|机器人|大模型|智能体|人工智能|算力|芯片|半导体|云计算|云原生|物联网|数字经济|低空经济|新能源|生物医药|硬科技|前沿科技|黑科技|开源|开发者|程序员|架构师|极客|独立开发|黑客松|hackathon|demo\s*day|workshop|工作坊|创业|创投|投融资|投资|路演|孵化|加速营|创始人|联合创始人|CEO|CTO|主理人|超级个体|出海|全球化|跨境|跨境电商|亚马逊|TikTok|独立站|DTC|品牌增长|新消费|消费品牌|电商运营|内容增长|增长黑客|产品经理|商业化|轻创业|青年创业|90后|00后|资源对接|商务交流|商务沙龙|主题饭局|茶局|读书会|思想沙龙|设计沙龙|跨界分享|播客线下|文创沙龙|产业|生态|对接|合作|供需|供应链|专精特新|独角兽|科创|创新创业|创客|校友|产学研|成果转化|研究院|创新院|实验室|科技论坛|产业峰会|商业峰会|闭门会|圆桌|沙龙|Meetup|创投会|项目对接/i;

export const PAST_RECAP_RE =
  /落幕|圆满|闭幕|回顾|收官|已结束|结束了|成功举办|完美收官|总结大会|复盘|纪念片|纪录片|花絮|实录|落地启示|分享笔记|精彩瞬间|完美结束|just\s+brought\s+together|brought\s+together\s+more\s+than|wrapped\s+up/i;

export const BROAD_EVENT_SIGNAL_RE =
  /报名|启动|沙龙|峰会|大会|Meetup|黑客松|hackathon|工作坊|workshop|Demo\s*Day|共创|开放日|专场|训练营|加速营|活动|论坛|圆桌|嘉年华|见面会|夜话|咖啡|赛事|大赛|挑战赛|路演|对接会|交流会|分享会|闭门会|创投会|招募|宣讲会|校友会|年会|展览|展会|发布会|讲座|小聚/i;

export const FETCH_NOISE_RE =
  /校招|内推|招聘会|相亲|情感|心理测试|心理疗愈|音乐治疗|正念冥想|颂钵|芳香疗法|瑜伽|塔罗|文旅|旅游攻略|探店|美食节|穿搭|护肤|美妆|股价|财报|涨停|跌停|招商加盟|代理商招募|经销商大会|副业变现|私域变现|流量密码|财税筹划|帮.{0,10}招人|在招.{0,16}(?:管培生|实习生?|工程师|产品|运营)|开放实习机会|急招|猎头|(?:北京|上海|深圳|广州)有什么地方.{0,8}适合举办|求助.{0,12}(?:找|求推荐).{0,12}场地|求推荐.{0,8}场地/;

/**
 * Dual-layer Layer-1 anti-marketing / lead-gen / course-selling filter (AIHOT-inspired).
 * Blocks disguised course-selling funnels, bootcamp trial pitches, traffic-hype lead-gen,
 * and commercial/franchise spam while preserving legitimate paid workshops, hackathons,
 * Demo Days, founder meetups, and community Coffee Chats.
 */
export const MARKETING_BAIT_RE =
  /7天免费听|免费试听|试听课|领航就业|零基础转行|高薪就业|就业班|训练营.{0,12}试听|AI漫剧.{0,12}(?:AI)?短视频|短视频带货|副业变现|私域变现|私域引流|流量密码|起号变现|抖音起号|小红书起号|扫码领资料|免费领课|加微信领|9\.9元|1元体验|低价体验课|包教包会|保底接单|招商加盟|代理商招募|经销商大会|加盟说明会|项目招商会|招商项目|加盟创富|引流卖课|量化荐股|荐股|诊股|股票带单|炒股|炒币|财富自由|稳赚不赔|躺赚|日入过千|月入十万|财税筹划|保险.{0,8}沙龙|理财.{0,8}推介/i;

export function isMarketingBait(title = "", summary = "", organizer = "") {
  const hay = `${title || ""} ${summary || ""} ${organizer || ""}`;
  return MARKETING_BAIT_RE.test(hay);
}

const INVITE_OVERRIDE_RE =
  /开放报名|扫码报名|点击报名|免费报名|报名通道|招募|招伙伴|找搭子|找合伙人|lu\.ma|luma\.com|诚邀|欢迎报名|欢迎参加|下周[一二三四五六日天]?见|本周[五六日天]见/i;

export const SOCIAL_CHATTER_RE =
  /点赞了|间接被.{0,12}点赞|氛围真的太浓厚|氛围太棒了|今天下午去杭州参加了|昨天去杭州参加了|刚去杭州参加了|去杭州参加了|真开心|已创全球纪录|实际到场超过|线下见过.{1,10}[，,]|接触下来最大的感受|帮.{0,10}招人|在招.{0,16}(?:管培生|实习生?|工程师|产品|运营)|开放实习机会|急招|猎头|(?:北京|上海|深圳|广州)有什么地方.{0,8}适合举办|求助.{0,12}(?:找|求推荐).{0,12}场地|求推荐.{0,8}场地/;

export function isSocialChatterNoise(title = "", summary = "") {
  const hay = `${title || ""} ${summary || ""}`;
  if (INVITE_OVERRIDE_RE.test(hay)) return false;
  return SOCIAL_CHATTER_RE.test(hay);
}

export function isBroadTargetEvent(title = "", summary = "", tags = []) {
  if (isAiRelated(title, summary, tags)) return true;
  const hay = `${title} ${summary} ${(tags || []).join(" ")}`;
  return BROAD_TARGET_RE.test(hay);
}
