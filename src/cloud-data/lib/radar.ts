import seed from "./radar-seed.json";
import { enrichEvent, TOPICS, FORMATS } from "./activity-topics.mjs";
const KEY="radar/latest.json";
const allowedHosts=new Set(["watcha.cn","dahui.watcha.cn","docs.watcha.cn","events.waytoagi.com","1024.waytoagi.com","meet.agicamp.com","modelscope.cn","www.modelscope.cn","developer.huaweicloud.com","cloud.tencent.com","developer.cloud.tencent.com","developer.aliyun.com","hangzhougdg.huodongxing.com","www.ailanding.club","www.ces.org.cn","www.thegaic.com","thegaic.com","seeconf.antgroup.com"]);
allowedHosts.add("www.waytoagi.com");
for(const s of seed.sources)if("authority_host" in s && typeof s.authority_host==="string")allowedHosts.add(s.authority_host);
const approvedTickets=new Set(["https://mp.weixin.qq.com/s/Db-8BNFM33awSPAH46OnVQ","https://mp.weixin.qq.com/s/7thpiiG1F2ku_1HSJwyvuw","https://www.bagevent.com/event/9280283","https://www.bagevent.com/event/EAIC-2026","https://www.huodongxing.com/event/1879110046300"]);
const platformHosts=new Set(["mp.weixin.qq.com","xiaohongshu.com","huodongxing.com","bagevent.com","luma.com","lu.ma","juejin.cn","oschina.net","meetup.com","bilibili.com","weibo.com","weibo.cn","xie.infoq.cn","blog.csdn.net"]);
const canonicalHost=(host:string)=>host.toLowerCase().replace(/^www\./,'');
const platformFamily=(host:string)=>[...platformHosts].find(base=>host===base||host.endsWith('.'+base));
const platformPage=(s:string)=>{try{const u=new URL(s);return publicHttps(s)&&!!platformFamily(u.hostname)&&u.pathname.length>1&&!/login|signin|search|discover/i.test(u.pathname)}catch{return false}};
const official=(s:string,reviews:any[]=[])=>{try{let u=new URL(s);return publicHttps(s)&&([...allowedHosts].some(h=>canonicalHost(h)===canonicalHost(u.hostname))||approvedTickets.has(u.origin+u.pathname)||reviews.some((r:any)=>r.status==="verified"&&(r.scope==="origin"&&!platformFamily(new URL(r.url).hostname)?new URL(r.url).origin===u.origin:r.url===u.href)))}catch{return false}};
function platformAccountId(value:string){
 try{const u=new URL(value),family=platformFamily(u.hostname);let match;
  if(family==='huodongxing.com')return u.pathname.match(/^\/org\/(\d+)\/?$/)?.[1]??(/^\d+\.huodongxing\.com$/.test(u.hostname)&&/^\/(?:events)?\/?$/.test(u.pathname)?u.hostname.split('.')[0]:null);
  if(family==='bagevent.com')return u.pathname.match(/^\/org\/(\d+)\/?$/)?.[1]??null;
  if(family==='luma.com'||family==='lu.ma')return u.pathname.match(/^\/(?:user\/)?([\w][\w.-]*)\/?$/)?.[1]??null;
  if(family==='xiaohongshu.com')return u.pathname.match(/^\/user\/profile\/([\w-]+)\/?$/)?.[1]??null;
  if(family==='weibo.com'||family==='weibo.cn')return u.pathname.match(/^\/(?:u\/)?(\d+)\/?$/)?.[1]??null;
  return null;
 }catch{return null}
}
function freshPrimaryRead(r:any){return typeof r.evidence_extract==='string'&&r.evidence_extract.length>=120&&r.evidence_extract.length<=1800&&typeof r.identity_extract==='string'&&r.identity_extract.length>=120&&r.identity_extract.length<=1800&&Number.isFinite(Date.parse(r.checked_at))&&Date.parse(r.checked_at)<=Date.now()+300000&&Date.now()-Date.parse(r.checked_at)<=86400000}
function visibleCandidate(c:any,registry:any[]){
 if(c.public_visible!==true)return true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(c.start_date)||!/^\d{4}-\d{2}-\d{2}$/.test(c.end_date)||c.end_date<c.start_date||!Array.isArray(c.missing_fields)||!c.missing_fields.length)return false;
 if(official(c.url,registry))return true;
 // Disclosure of an unverified public lead is separate from approving an event source.
 if(c.publication_basis!=='unverified_public_source'||!publicHttps(c.discovery_url)||!publicHttps(c.url)||new URL(c.discovery_url).origin!==new URL(c.url).origin||c.verification_level!=='discovery_only')return false;
 if(!c.missing_fields.some((s:any)=>typeof s==='string'&&/主办|身份|原文|正式|发布/.test(s)))return false;
 return typeof c.discovery_extract==='string'&&c.discovery_extract.length>=120&&c.discovery_extract.length<=1800&&Number.isFinite(Date.parse(c.discovery_read_at))&&Date.parse(c.discovery_read_at)<=Date.now()+300000&&Date.now()-Date.parse(c.discovery_read_at)<=86400000;
}
const json=(o:any,status=200)=>Response.json(o,{status,headers:{"Cache-Control":"no-store"}});
export async function readRadar(env:any){if(!env.BUCKET) throw new Error("数据存储未连接");let obj=await env.BUCKET.get(KEY);const data=obj?await obj.json():{...seed,revision:0,refresh_at:null,source_checks:[],candidates:[]};return {...data,sources:[...seed.sources,...(data.source_reviews||[]).filter((r:any)=>r.status==='verified').map((r:any)=>({id:'review-'+r.id,name:r.publisher_name,url:r.url,kind:'已核验新来源',platform:r.scope==='origin'?'主办方官网':'主理人账号',access_mode:'direct',discover:true}))],source_reviews:data.source_reviews||[],communities:data.communities||[],candidate_archive:data.candidate_archive||[],events:data.events.map(enrichEvent),topics:TOPICS.map(({id,label,hint}:any)=>({id,label,hint})),formats:FORMATS};}
function text(html:string){return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim()}
export function readingStatus(plain:string){
 const placeholders=plain.match(/\{\{[^{}]{1,300}\}\}/g)||[];
 const unresolved=placeholders.length>=3||/\{\{\s*(?:(?:item|th|place|ativityData|priceInterval)\.|\$tm?\s*\()/.test(plain);
 return unresolved||plain.length<120||/访问过于频繁|环境异常|完成验证|安全验证|请先登录|扫码登录|captcha|access denied|verify you are human|Sina Visitor System/i.test(plain)?"partial":"ok";
}
async function acceptEvidence(url:string,event:any,cache:Map<string,Promise<any>>,reviews:any[]=[]){
 if(official(url,reviews)){const reviewed=reviews.find((r:any)=>r.status==='verified'&&(r.scope==='origin'?new URL(r.url).origin===new URL(url).origin:r.url===url));return !reviewed||!event.organizer||event.organizer.includes(reviewed.publisher_name)}
 if(!platformPage(url)||!Array.isArray(event.source_verifications))return false;
 const proof=event.source_verifications.find((p:any)=>p?.url===url&&typeof p.publisher_name==="string"&&p.publisher_name.trim()===event.organizer&&official(p.verification_url,reviews)&&!reviews.some((r:any)=>r.url===p.verification_url&&r.identity_level==='platform_publisher'));
 if(!proof)return false;
 if(!cache.has(proof.verification_url)){if(cache.size>=12)return false;cache.set(proof.verification_url,page(proof.verification_url,reviews));}
 try{const p=await cache.get(proof.verification_url);if(readingStatus(p.plain)!=="ok")return false;
 return [...p.html.matchAll(/href=["']([^"']+)["']/gi)].some(m=>{try{return new URL(m[1].replace(/&amp;/g,"&"),p.url).href===new URL(url).href}catch{return false}});
 }catch{return false}
}
async function page(url:string,reviews:any[]=[],reviewing=false){const deadline=Date.now()+12000;for(let i=0;i<4;i++){if(!publicHttps(url)||(!reviewing&&!official(url,reviews)))throw Error("来源尚未完成身份核验");const remaining=deadline-Date.now();if(remaining<=0)throw Error('来源读取超时');let r=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(remaining),headers:{"User-Agent":"HangzhouAIEventRadar/1.0 (public event metadata)"}});if(r.status>=300&&r.status<400){url=new URL(r.headers.get("location")||"",url).href;continue}if(!r.ok)throw Error("HTTP "+r.status);let html=await r.text();if(html.length>3000000)throw Error("页面过大");return {html,url,plain:text(html)}}throw Error("重定向过多")}
async function refresh(env:any,old:any){
 const now=new Date().toISOString(); const candidates:any[]=[]; const checks:any[]=[];
 const sourceKey=old.sources.map((s:any)=>s.id+'='+s.url).join('|');
 const previous=old.source_refresh_progress;
 const resuming=previous&&previous.source_key===sourceKey&&Number.isInteger(previous.next_offset)&&previous.next_offset>0&&previous.next_offset<old.sources.length&&Date.now()-Date.parse(previous.started_at)<1800000;
 const offset=resuming?previous.next_offset:0;
 const batch=old.sources.slice(offset,offset+6);
 const urls=new Map(old.sources.map((source:any)=>[source.id,source.url]));
 const priorChecks=new Map<string,any>((old.source_checks||[]).filter((check:any)=>urls.get(check.id)===check.url).map((check:any)=>[check.id,check]));
 const history=(id:string,status:string)=>{
  const prior=priorChecks.get(id);
  const lastSuccess=prior?.last_success??(prior?.status==='ok'?prior.checked_at:null);
  const failures=prior?.consecutive_failures??(['failed','partial'].includes(prior?.status)?1:0);
  if(status==='ok')return {last_success:now,consecutive_failures:0};
  if(status==='failed'||status==='partial')return {last_success:lastSuccess,consecutive_failures:failures+1};
  return {last_success:lastSuccess,consecutive_failures:prior?.consecutive_failures??null};
 };
 for(let i=0;i<batch.length;i+=3)await Promise.all(batch.slice(i,i+3).map(async(s:any)=>{try{
 if(s.access_mode!=="direct"){checks.push({id:s.id,name:s.name,url:s.url,status:s.access_mode,note:s.note,...history(s.id,s.access_mode)});return;}
 const p=await page(s.url,old.source_reviews);const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(p.plain));const hash=Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,"0")).join("");
 const prev=priorChecks.get(s.id);
 const status=readingStatus(p.plain);checks.push({id:s.id,name:s.name,url:s.url,status,checked_at:now,...history(s.id,status),content_hash:hash,changed:!!prev&&prev.content_hash!==hash,note:status==="partial"?"动态页面或访问验证，自动读取不完整":"网页读取完成；具体字段由每日核验更新"});
 for(const m of p.html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){const label=text(m[2]);if(!/杭州|hangzhou/i.test(label)||!/AI|人工智能|智能体|大模型|黑客松|AIGC/i.test(label))continue;let u=new URL(m[1],p.url).href;if(official(u,old.source_reviews)&&!(old.candidate_archive||[]).some((a:any)=>a.url===u)&&!old.events.some((e:any)=>e.source_url===u||e.registration_url===u))candidates.push({title:label.slice(0,180),url:u,source:s.name,discovered_at:now,status:"待核验，尚未进入活动清单"});}
 }catch(e:any){checks.push({id:s.id,name:s.name,url:s.url,status:"failed",checked_at:now,...history(s.id,"failed"),note:e.message})}}));
 const nextOffset=offset+batch.length,complete=nextOffset>=old.sources.length;
 const combinedChecks=[...new Map([...priorChecks.values(),...checks].map((c:any)=>[c.id,c])).values()];
 const leadMap=new Map((old.candidates||[]).map((c:any)=>[c.url,c]));
 for(const c of candidates)if(!leadMap.has(c.url))leadMap.set(c.url,c);
 const next={...old,revision:(old.revision||0)+1,refresh_at:complete?new Date().toISOString():old.refresh_at,source_checks:combinedChecks,source_refresh_progress:complete?null:{next_offset:nextOffset,total:old.sources.length,started_at:resuming?previous.started_at:now,source_key:sourceKey},candidates:[...leadMap.values()].slice(-100)};
 // Avoid clobbering an import that completed while fetching.
 const current=await readRadar(env);if(current.revision!==old.revision)return {conflict:true,message:"活动数据已被其他任务更新，请重新核查"};
 await env.BUCKET.put(KEY,JSON.stringify(next));return {ok:true,complete,batch_checks:checks.length,checked:nextOffset,total:old.sources.length,checks:combinedChecks.length,readable:combinedChecks.filter((x:any)=>x.status==="ok").length,failed:combinedChecks.filter((x:any)=>x.status==="failed").length,candidates:next.candidates.length,refresh_at:next.refresh_at,revision:next.revision,message:complete?"来源分批核查已完成；可读性不代替活动事实核验":"本批完成，全量尚未完成；再次调用radar_refresh_sources从已保存进度继续"};
}
export async function handleRadar(req:Request,env:any):Promise<Response>{
 try{let u=new URL(req.url);
 const origin=req.headers.get("origin");if(req.method!=="GET"&&origin&&origin!==u.origin)return json({error:"跨站写入被拒绝"},403);
 if(req.method!=="GET"){
 const supplied=req.headers.get("X-Radar-Update-Key");
 if(!supplied||!env.RADAR_UPDATE_KEY)return json({error:"活动浏览已公开，数据修改仅限私有更新后台"},403);
 const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([hash(supplied),hash(env.RADAR_UPDATE_KEY)]);let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];
 if(mismatch)return json({error:"无数据维护权限"},403);
 }
 let data=await readRadar(env);
 if(u.pathname==="/api/radar"&&req.method==="GET")return json(data);
 if(u.pathname==="/api/instructions"&&req.method==="GET")return json({
 title:"杭州AI活动雷达更新说明",sources:data.sources,source_reviews:data.source_reviews,communities_schema:{required:["id","name","city","summary","audience","entry_url","source_url","evidence_urls","join_method","fee_note","fee_type","checked_at"],rule:"圈子与具体活动分开。免费、收费、押金和AA均记录，由李哈哈判断；清楚标注加入条件和已知退改规则。"},source_review_schema:{required:["id","url","identity_url","publisher_name","review_note"],rule:"仅私有维护接口可登记。官网核对同源身份页与发布页；平台可用官网直链，或verified_platform_read人工复核独立主办主页、稳定账号ID、至少两项身份信号及活动与主办主页双向归属。双页实际原文摘录各120至1800字，checked_at须在24小时内。平台路径只核准url单场原文exact_url，不认证企业法人、品牌授权或效果，不批准整域。服务器动态页面不完整时允许有实际浏览记录的原文摘录，不绕过登录验证。"},read_url:"/api/radar",write_url:"https://hangzhou-ai-radar-update-gateway.lihahakdlz.chatgpt.site/api/import",
 private_updater:{project_id:"appgprj_6ad9f8ccfdb481919fc5f20a4e3a4879",origin:"https://hangzhou-ai-radar-update-gateway.lihahakdlz.chatgpt.site",instructions:"活动浏览站已公开，保留公开访问设置。写入与来源核查必须经所有者私有后台：先调用Sites get_site，project_id使用此处的私有后台ID，取得该后台的siwc_bypass_bearer_token。仅向该后台发送OAI-Sites-Authorization: Bearer。POST /api/import及/api/refresh，GET /api/radar读回验证。后台代为授权写入；不要向公开站点直接POST，也无需获取或轮换后台密钥。每轮先POST私有后台/api/refresh核查来源，再GET数据获取最新revision，完成检索与摘要后POST导入。无变化可以events:[]记录实际核查结果，不能伪造活动checked_at。保留原有6小时间隔，不重新部署站点。"},
 discovery_workflow:["来源范围开放，不受登记入口清单限制。每轮主动发现新的可靠公开来源，覆盖政府部门、园区孵化器、行业协会、高校研究机构、厂商社区、创业及创投机构。不要只搜索固定平台，也不要为凑数量收录无关活动。","优先找杭州AI实际交流机会：小型沙龙、产品体验、开发者聚会、路演与产业对接；高校活动核对校外资格，赛事核对观众入口，招商信息与付费培训单独说明。","已知来源以外的线索继续追溯正式原文；新官网或主理人账号通过source_reviews服务器核验后持续复用；未通过才留candidates，不能只因旧域名表缺失长期搁置。","每轮先读取现有数据，搜索未来45天杭州AI线下活动；轮换覆盖全部渠道的query，替换为当前年月，不能只抓官网。","覆盖公众号、小红书、活动行、Luma/lu.ma、百格、掘金、开源中国、Meetup、B站，以及原有官网和厂商社区。主题覆盖Agent、编程、产品创业、AIGC、硬件、企业应用、模型算力。","搜索结果和个人转载只作为线索；进入主办方发布原文，核对作者和主办方关系。小红书已知WaytoAGI账号由官网链接；无法读取原帖不得编造信息。","陌生平台原帖可通过已核实官网直链source_verifications，或source_reviews的verified_platform_read路径审核。后者必须实际核对稳定主办主页、双向活动归属与平台身份信号；仅同名或聚合转载不能通过。保留平台账号发布与机构官网两种来源标识。","发现社群、园区、高校或新主办方时继续查找官网和官方发布身份；无法通过当前证据校验的记录报告来源缺口，不能伪造官网关系。","同一活动在不同平台发布时合并成一条，保留各正式原帖链接；按活动名称、日期、地点去重，复用原id。","记录本轮实际覆盖的渠道、查到的活动、登录限制和无有效结果的渠道。无法获取完整日期的不列为近期活动；往期回顾不视为报名预告。不要绕过登录、验证码或访问私密群。"],
 platform_identity_review:{review_method:"verified_platform_read",identity_url:"同平台独立主办主页；不可与活动URL相同",account_id:"从主办主页URL核对的稳定org/user编号",identity_signals:["实际看到的认证类型、主办者简介、历史活动或关联账号依据，至少两项"],evidence_extract:"本场主办原文实际摘录120至1800字",identity_extract:"主办主页实际摘录120至1800字",identity_links:["主办主页实际链接本场URL"],entry_links:["本场原文实际链接主办主页URL"],checked_at:"实际阅读ISO时间，24小时内",rule:"按账号发布归属核验，不冒充机构法人认证或品牌授权；每场exact_url审核，可复用已保存账号身份作为研究线索，但新场次仍需核对归属和事实。"},platform_evidence_schema:{source_verifications:[{url:"待收录的平台原帖HTTPS链接（和source_url或evidence_urls完全一致）",publisher_name:"与organizer完全一致的主办方名称",verification_url:"已核实官网中直接链接该原帖的页面；将实际抓取核验href"}],rule:"通用平台域名不代表官方身份。除官网直链外，可按platform_identity_review提交严格平台主办身份人工复核；只核准具体原帖，未通过保留候选。每批最多12个来源证明。"},
 source_refresh_workflow:"radar_refresh_sources每次仅检查6个来源并保存进度。complete=false时须再次调用，从已保存游标继续，直到complete=true；每批后版本会变化，导入前重新读取revision。失败和访问限制如实保留，分批完成也不等于活动事实核验完成。",classification:{topic_tags:TOPICS.map(({id,label}:any)=>({id,label})),format:FORMATS.filter(x=>x!=="全部形式"),rule:"依据活动实际内容填写1至3个topic_tags，可跨主题。活动形式format与内容主题分开。不因主办方名称推断主题；不能仅因缺少关键字误归类。旧数据读取时兼容补齐。"},
 method:"POST",write_shape:{source_reviews:"可选数组，新官网/账号审核。公共字段id,url,identity_url,publisher_name,review_note；平台人工路径另需review_method=verified_platform_read、account_id、identity_signals至少两项、evidence_extract/identity_extract各120至1800字、checked_at，以及identity_links含活动URL、entry_links含主办主页URL。必须实际阅读核对，exact_url保存，不批准整域。",communities:"可选，圈子对象数组，按id合并",candidate_reviews:"可选：url,state(active/archived/promoted/merged/dismissed),reason；待确认线索可带start_date,end_date,missing_fields,public_visible。正式来源可直接公开；未核实公开出处须publication_basis=unverified_public_source、verification_level=discovery_only、discovery_url、discovery_read_at（24小时内）及实际discovery_extract（120至1800字），并明确主办核验缺口，仅作线索不能作正式活动证据",base_revision:"GET /api/radar 返回的revision",events:"完整活动对象数组；只提交本轮确有正式来源证据的新活动或更新活动，无已核实活动时传[]",candidates:"可选，最多60条新来源线索：{title,url,source,note}；保存主办方原帖及尚未核实的原因。只保存公开HTTPS页面，不进入正式活动清单。",update_note:"本轮范围、变化和读取缺口"},
 required_fields:["id","title","start_date","end_date","summary","time","venue","requirements","fee","fee_type","registration","registration_url","source_url","evidence_urls","organizer","category","status","checked_at"],
 rules:["只采纳杭州AI线下活动；可附杭州周边但必须标明城市","只依据主办方官网、官方社区或主办方正式发布的票务页，不采纳聚合站事实","summary自行用简洁中文总结，不堆原文；补齐内容、时间地点、要求、费用和报名方式；不公开则写待确认","已认可官网、官网关联原帖或通过verified_platform_read核验归属的平台主办原文可写入；其他来源保留候选。不能仅凭平台名称、同名账号或转载通过审核。","核实活动日期与报名截止；关闭及已结束要准确标注；网页可访问不等于字段已复核","保留官方链接、实际核验时间；日期地点冲突须注明；不沿用旧聚合页结论","先读现有数据，按官方链接及主题日期查重，复用已有id；同系列不同场次独立但勿重复","POST以base_revision防止并行覆盖；成功后GET读回验证，不重复发起网站部署","不能仅刷新时间戳，必须实际阅读正式来源；信息不足时保留原摘要与原checked_at并记update_note"],
 reviewed_source_registry:data.source_reviews,allowed_source_hosts:[...allowedHosts],approved_ticket_urls:[...approvedTickets],auth:"公开站点仅提供浏览。写入使用private_updater指定的所有者私有后台，由Sites服务访问边界保护。维护密钥不会发送至浏览器或公开接口。"});
 if(u.pathname==="/api/refresh"&&req.method==="POST"){let last=data.refresh_at?Date.parse(data.refresh_at):0;if(Date.now()-last<60000)return json({message:"刚刚已核查，请稍后重试"},429);return json(await refresh(env,data));}
 if(u.pathname==="/api/import"&&req.method==="POST"){
 if(Number(req.headers.get("content-length")||0)>1000000)return json({error:"数据过大"},413);
 let raw=await req.text();if(raw.length>1000000)return json({error:"数据过大"},413);let body=JSON.parse(raw);
 if(body.base_revision!==data.revision)return json({error:"数据版本变化，请重新读取"},409);
 if(!Array.isArray(body.events)||body.events.length>80)return json({error:"events必须为不超过80条的数组"},400);
 const leads=body.candidates||[];
 if(!Array.isArray(leads)||leads.length>60)return json({error:"候选线索最多60条"},400);
 for(const c of leads){if(!c||["title","url","source","note"].some(k=>typeof c[k]!=="string"||!c[k].trim()||c[k].length>1800))return json({error:"线索字段不完整"},400);let link;try{link=new URL(c.url)}catch{return json({error:"线索链接无效"},400)}if(link.protocol!=="https:"||link.username||link.password||link.port||!link.hostname.includes(".")||/^[\d.]+$/.test(link.hostname)||/\.(local|localhost|internal)$/.test(link.hostname))return json({error:"线索须为公开HTTPS链接"},400);}
 const registry=[...(data.source_reviews||[])];
 const reviews=body.source_reviews||[];if(!Array.isArray(reviews)||reviews.length>12)return json({error:'每批来源核验最多12条'},400);
 for(const r of reviews){
 if(!r||['id','url','identity_url','publisher_name','review_note'].some(k=>typeof r[k]!=='string'||!r[k].trim()||r[k].length>1800)||r.review_note.length<20||!publicHttps(r.url)||!publicHttps(r.identity_url))return json({error:'来源核验字段或公开链接无效'},400);
 const isPlatform=!!platformFamily(new URL(r.url).hostname),platformReview=r.review_method==='verified_platform_read';
 if(platformReview&&(!isPlatform||platformFamily(new URL(r.url).hostname)!==platformFamily(new URL(r.identity_url).hostname)||!platformPage(r.url)||r.url===r.identity_url||!platformAccountId(r.identity_url)||String(r.account_id)!==platformAccountId(r.identity_url)))return json({error:'平台身份复核须提供同平台独立主办主页及匹配的稳定账号ID'},400);
 if(platformReview&&(!freshPrimaryRead(r)||!Array.isArray(r.identity_signals)||r.identity_signals.length<2||r.identity_signals.some((s:any)=>typeof s!=='string'||!s.trim()||s.length>160)))return json({error:'平台身份复核须有24小时内双页原文摘录、实际阅读时间及至少两项身份信号'},400);
 if(isPlatform&&!platformReview&&!official(r.identity_url,registry))return json({error:'平台账号须有官网关联证明，或使用verified_platform_read核对主办账号归属'},400);
 if(!isPlatform&&new URL(r.url).origin!==new URL(r.identity_url).origin)return json({error:'新官网身份页须同源；跨站平台请走官网关联证明'},400);
 let entry,identity,method='server_read';
 if(platformReview){entry={plain:r.evidence_extract,html:'',url:r.url};identity={plain:r.identity_extract,html:'',url:r.identity_url};method='maintainer_primary_read';}
 else try{[entry,identity]=await Promise.all([page(r.url,registry,true),page(r.identity_url,registry,!isPlatform)])}catch{}
 if(!entry||!identity||readingStatus(entry.plain)!=='ok'||readingStatus(identity.plain)!=='ok'){
  if(!['verified_primary_read','verified_platform_read'].includes(r.review_method)||!freshPrimaryRead(r))return json({error:'来源暂不可完整读取；需提供24小时内实际阅读的双页原文摘录及时间，或保留待核线索'},400);
  entry={plain:r.evidence_extract,html:'',url:r.url};identity={plain:r.identity_extract,html:'',url:r.identity_url};method='maintainer_primary_read';
 }
 if(readingStatus(entry.plain)!=='ok'||readingStatus(identity.plain)!=='ok'||!entry.plain.includes(r.publisher_name)||!identity.plain.includes(r.publisher_name))return json({error:'来源身份页或发布页缺少可读发布者依据'},400);
 if(isPlatform&&!(method==='maintainer_primary_read'?Array.isArray(r.identity_links)&&r.identity_links.includes(r.url):linksTo(identity,r.url)))return json({error:platformReview?'主办主页未直接列出该场活动':'官网未直接链接该平台原帖/账号'},400);
 if(platformReview){
  const back=method==='maintainer_primary_read'?Array.isArray(r.entry_links)&&r.entry_links.includes(r.identity_url):linksTo(entry,r.identity_url);
  if(!back||platformFamily(new URL(entry.url).hostname)!==platformFamily(new URL(identity.url).hostname)||platformAccountId(identity.url)!==String(r.account_id))return json({error:'活动原文与稳定主办主页必须双向关联，不能只凭同名审核'},400);
  if(!r.evidence_extract.includes(r.publisher_name)||!r.identity_extract.includes(r.publisher_name))return json({error:'平台双页摘录均须明确该发布者'},400);
  method='maintainer_platform_read';
 }
 const row={id:r.id,url:r.url,identity_url:r.identity_url,publisher_name:r.publisher_name,review_note:r.review_note,scope:(isPlatform||r.scope==='exact_url')?'exact_url':'origin',status:'verified',verification_method:method,identity_level:platformReview?'platform_publisher':'official_source',account_id:platformReview?String(r.account_id):undefined,identity_signals:platformReview?r.identity_signals:undefined,identity_links:platformReview?r.identity_links:undefined,entry_links:platformReview?r.entry_links:undefined,evidence_extract:method!=='server_read'?r.evidence_extract:undefined,identity_extract:method!=='server_read'?r.identity_extract:undefined,checked_at:method!=='server_read'?r.checked_at:new Date().toISOString()};const pos=registry.findIndex(x=>x.id===r.id);if(pos<0)registry.push(row);else registry[pos]=row;
 }
 for(const c of leads)if(!visibleCandidate(c,registry))return json({error:'公开线索须有起止日期和非空missing_fields；未核实出处还须注明主办/身份/原文/正式/发布缺口，同源discovery_url、24小时内120—1800字摘录及discovery_only标识'},400);
 const evidenceCache=new Map<string,Promise<any>>();
 for(let e of body.events){
 if(!e||["id","title","start_date","end_date","summary","time","venue","requirements","fee","fee_type","registration","registration_url","source_url","organizer","category","status","checked_at"].some(k=>typeof e[k]!=="string"||!e[k].trim()||e[k].length>1800))return json({error:"活动字段不完整或过长"},400);
 if(!Array.isArray(e.evidence_urls)||!e.evidence_urls.length||e.evidence_urls.length>12||e.evidence_urls.some((x:any)=>typeof x!=="string")||!await acceptEvidence(e.source_url,e,evidenceCache,registry))return json({error:"证据须来自已核实的官方渠道；平台原帖须提供官网交叉链接"},400);
 for(const url of e.evidence_urls)if(!await acceptEvidence(url,e,evidenceCache,registry))return json({error:"平台证据缺少可验证的主办方官网链接"},400);
 if(!/^https:\/\//.test(e.registration_url)||!Number.isFinite(Date.parse(e.start_date))||!Number.isFinite(Date.parse(e.end_date))||e.end_date<e.start_date||!Number.isFinite(Date.parse(e.checked_at))||Date.parse(e.checked_at)>Date.now()+300000)return json({error:"日期或报名链接无效"},400);
 if(e.topic_tags!==undefined&&(!Array.isArray(e.topic_tags)||e.topic_tags.length>7||e.topic_tags.some((x:any)=>!TOPICS.some(t=>t.id===x))))return json({error:"活动主题无效"},400);
 if(e.format!==undefined&&!FORMATS.slice(1).includes(e.format))return json({error:"活动形式无效"},400);
 Object.assign(e,enrichEvent(e));e.city="杭州";
 const publisher=registry.find((r:any)=>r.status==='verified'&&r.scope==='exact_url'&&r.url===e.source_url&&r.identity_level==='platform_publisher');
 e.source_type=publisher?'平台主办账号原文':'官方/主办方';e.summary_method=publisher?'主办平台原文核验整理':'正式来源核验整理';
 if(publisher)e.source_identity_note='已核对活动与平台主办账号的发布归属；平台身份信号见来源审核，不代表企业法人身份、品牌授权或内容效果认证。';
 }
 const circles=body.communities||[];if(!Array.isArray(circles)||circles.length>40)return json({error:'圈子每批最多40条'},400);
 for(const c of circles){if(!c||['id','name','city','summary','audience','entry_url','source_url','join_method','fee_note','fee_type','checked_at'].some(k=>typeof c[k]!=='string'||!c[k].trim()||c[k].length>1800)||!['免费','待确认','收费'].includes(c.fee_type)||!Number.isFinite(Date.parse(c.checked_at))||Date.parse(c.checked_at)>Date.now()+300000||!publicHttps(c.entry_url)||!Array.isArray(c.evidence_urls)||!c.evidence_urls.length||c.evidence_urls.length>12)return json({error:'圈子字段不完整'},400);for(const u of [c.source_url,...c.evidence_urls])if(!await acceptEvidence(u,{...c,organizer:c.name},evidenceCache,registry))return json({error:'圈子须有已核实来源证据'},400)}
 const candidateReviews=body.candidate_reviews||[];if(!Array.isArray(candidateReviews)||candidateReviews.length>100)return json({error:'线索审核最多100条'},400);
 for(const c of candidateReviews){if(!publicHttps(c.url)||!['active','archived','promoted','merged','dismissed'].includes(c.state)||typeof c.reason!=='string'||!c.reason.trim()||c.reason.length>1800)return json({error:'线索审核无效'},400);if(!visibleCandidate(c,registry))return json({error:'公开待确认线索须有起止日期和非空missing_fields；未核实出处还须注明主办/身份/原文/正式/发布缺口，同源discovery_url、24小时内120—1800字摘录及discovery_only标识'},400)}
 let map=new Map(data.events.map((e:any)=>[e.id,e]));body.events.forEach((e:any)=>map.set(e.id,e));
 const now=new Date().toISOString();const communityMap=new Map((data.communities||[]).map((c:any)=>[c.id,c]));circles.forEach((c:any)=>communityMap.set(c.id,c));
 const leadMap=new Map((data.candidates||[]).map((c:any)=>[c.url,c]));
 for(const c of leads){const prev:any=leadMap.get(c.url);leadMap.set(c.url,{...prev,...c,discovered_at:prev?.discovered_at||now,status:'待核验，尚未进入活动清单'});}
 const mergedLeads=[...leadMap.values()].map((c:any)=>{const review=candidateReviews.find((r:any)=>r.url===c.url);return review?{...c,...review,discovered_at:c.discovered_at,reviewed_at:now}:c});
 const archived=mergedLeads.filter((c:any)=>c.state&&c.state!=='active');const active=mergedLeads.filter((c:any)=>!c.state||c.state==='active');
 const next={...data,events:[...map.values()].sort((a:any,b:any)=>a.start_date.localeCompare(b.start_date)),source_reviews:registry,communities:[...communityMap.values()],candidate_archive:[...(data.candidate_archive||[]),...archived].slice(-300),candidates:active.slice(-100),revision:data.revision+1,updated_at:(body.events.length||circles.length||reviews.length||candidateReviews.length)?now:data.updated_at,update_note:String(body.update_note||"正式来源核验更新").slice(0,1500)};
 const latest=await readRadar(env);if(latest.revision!==data.revision)return json({error:'核验期间数据版本变化，请重新读取'},409);
 await env.BUCKET.put("radar/history/"+now.replace(/[:.]/g,"-")+".json",JSON.stringify(data));
 await env.BUCKET.put(KEY,JSON.stringify(next));return json({ok:true,revision:next.revision,count:next.events.length,updated_at:now});
 }
 return json({error:"未找到接口"},404);
 }catch(e:any){return json({error:e.message||"读取失败"},500)}
}


function publicHttps(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname.includes('.')&&!/^[\d.]+$/.test(u.hostname)&&!u.hostname.includes(':')&&!/\.(local|localhost|internal|test|invalid|example)$/.test(u.hostname)}catch{return false}}
function linksTo(p:any,url:string){return [...p.html.matchAll(/href=["']([^"']+)["']/gi)].some(m=>{try{return new URL(m[1].replace(/&amp;/g,'&'),p.url).href===new URL(url).href}catch{return false}})}
