export const TOPICS=[
{id:"agents",label:"Agent 与工作流",hint:"智能体、自动化与工作流",pattern:/agent|智能体|工作流|自动化/i},
{id:"coding",label:"AI 编程与开发",hint:"AI Coding、工程与研发",pattern:/coding|编程|开发|工程实践|研发|新交互|多端/i},
{id:"products",label:"AI 产品与创业",hint:"产品、OPC、创业与生态",pattern:/产品|创业|OPC|创始人|创造者/i},
{id:"content",label:"AIGC 与内容营销",hint:"内容、视频、设计与营销",pattern:/AIGC|内容|创作|多模态|营销|获客|视频|设计/i},
{id:"hardware",label:"AI 硬件与具身",hint:"智能硬件、机器人与具身智能",pattern:/硬件|机器人|具身|装备/i},
{id:"industry",label:"企业与行业应用",hint:"企业落地、制造、金融与能源",pattern:/企业|行业|业务|经营|电气|能源|制造|落地/i},
{id:"infra",label:"模型与算力",hint:"模型服务、Token、推理与算力",pattern:/算力|模型|token|推理|芯片|存算/i}
];
export const FORMATS=["全部形式","大会论坛","沙龙交流","工作坊/课程","展览/市集","黑客松"];
export function topicsFor(e){const explicit=Array.isArray(e.topic_tags)?e.topic_tags.filter(x=>TOPICS.some(t=>t.id===x)):[];if(explicit.length)return [...new Set(explicit)];const text=[e.title,e.summary].filter(Boolean).join(" ");return TOPICS.filter(t=>t.pattern.test(text)).map(t=>t.id)}
export function formatFor(e){if(FORMATS.includes(e.format)&&e.format!=="全部形式")return e.format;const t=e.title||"";if(/黑客松|hackathon/i.test(t))return"黑客松";if(/展区|市集|展览/.test(t))return"展览/市集";if(/实战课|培训|训练营|实操|工作坊/.test(t))return"工作坊/课程";if(/大会|峰会|盛典|论坛|Conf/i.test(t))return"大会论坛";return"沙龙交流"}
export function enrichEvent(e){return {...e,topic_tags:topicsFor(e),format:formatFor(e)}}
export function preferred(e){return !["已截止","已取消","信息待补全"].includes(e.status)&&(["watcha-expo","agicamp-1024","seeconf-2026"].includes(e.id)||(e.featured===true&&typeof e.featured_reason==="string"&&e.featured_reason.length>0)||(e.fee_type==="免费"&&["展览/市集","沙龙交流"].includes(formatFor(e))))}
export function reasonFor(e){if(e.id==="watcha-expo")return"产品体验、讨论与创始人问答结合，适合先了解AI产品，再围绕兴趣交流。";if(e.id==="agicamp-1024")return"案例分享与Demo、工坊同场，适合观察AI如何进入产品与团队。";if(e.id==="seeconf-2026")return"围绕AI体验与工程实践，适合了解产品与技术团队的协作方式。";return"按活动主题、时间和公开安排浏览；是否适合参加，请结合报名条件判断。"}

