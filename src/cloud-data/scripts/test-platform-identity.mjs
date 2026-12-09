import fs from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
let source=fs.readFileSync('lib/radar.ts','utf8').replace('import seed from "./radar-seed.json";','const seed='+fs.readFileSync('lib/radar-seed.json','utf8').replace(/^\uFEFF/,'')+';').replace('"./activity-topics.mjs"',JSON.stringify(new URL('../lib/activity-topics.mjs',import.meta.url).href));
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {handleRadar}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const rows=new Map(),env={RADAR_UPDATE_KEY:'fixture',BUCKET:{get:async k=>rows.has(k)?{json:async()=>JSON.parse(rows.get(k))}:null,put:async(k,v)=>rows.set(k,v)}};
const post=body=>handleRadar(new Request('https://app.test/api/import',{method:'POST',headers:{'X-Radar-Update-Key':'fixture'},body:JSON.stringify(body)}),env);
const read=async()=>(await handleRadar(new Request('https://app.test/api/radar'),env)).json();
const url='https://123456.huodongxing.com/event/987654',profile='https://123456.huodongxing.com/org/777777';
const review={id:'platform-fixture',url,identity_url:profile,publisher_name:'小型AI社区',review_note:'实际核对平台单场活动、稳定主办主页和实名认证标识；双向链接证明发布归属，仅认可此场原文。',review_method:'verified_platform_read',account_id:'777777',identity_signals:['个人实名认证','活动与主办主页双向关联'],checked_at:new Date().toISOString(),evidence_extract:'小型AI社区主办，杭州线下Agent分享。报名与费用见单场说明，活动由该社区提供。'.repeat(6),identity_extract:'小型AI社区，个人实名认证，组织AI线下沙龙和产品实践，历史活动列表提供本场活动入口。'.repeat(6),identity_links:[url],entry_links:[profile]};
for(const invalid of [{account_id:'wrong'},{identity_links:[]},{entry_links:[]},{identity_signals:['同名']},{checked_at:'2020-01-01T00:00:00Z'},{identity_url:'https://123456.huodongxing.com/search'},{identity_extract:'其他社区与活动介绍。'.repeat(30)},{identity_url:'https://evil.org/org/777777'},{evidence_extract:''}]){
 const response=await post({base_revision:0,events:[],source_reviews:[{...review,...invalid}]});assert.equal(response.status,400,JSON.stringify(invalid));
}
assert.equal((await handleRadar(new Request('https://app.test/api/import',{method:'POST',body:JSON.stringify({base_revision:0,events:[],source_reviews:[review]})}),env)).status,403);
let response=await post({base_revision:0,events:[],source_reviews:[review],candidates:[{title:'待核线索',url,source:'平台主办方',note:'本场报名待确认'}]});assert.equal(response.status,200,await response.text());
let data=await read();const stored=data.source_reviews.find(r=>r.id===review.id);assert.equal(stored.scope,'exact_url');assert.equal(stored.identity_level,'platform_publisher');assert.equal(stored.verification_method,'maintainer_platform_read');
const sample={...data.events[0],id:'platform-event',organizer:'小型AI社区',source_url:url,registration_url:url,evidence_urls:[url]};
assert.equal((await post({base_revision:1,events:[{...sample,source_url:'https://123456.huodongxing.com/event/unreviewed',evidence_urls:['https://123456.huodongxing.com/event/unreviewed']}]})).status,400);
assert.equal((await post({base_revision:1,events:[{...sample,source_url:'https://luma.com/another-event',evidence_urls:['https://luma.com/another-event'],source_verifications:[{url:'https://luma.com/another-event',publisher_name:'小型AI社区',verification_url:url}]}]})).status,400);
assert.equal((await post({base_revision:1,events:[{...sample,organizer:'别的组织'}]})).status,400);
response=await post({base_revision:1,events:[sample]});assert.equal(response.status,200,await response.text());data=await read();assert.equal(data.events.find(e=>e.id===sample.id).source_type,'平台主办账号原文');
const discovered=data.candidates.find(c=>c.url===url).discovered_at;
response=await post({base_revision:2,events:[],candidates:[{title:'更新资料',url,source:'平台主办方',note:'补资料',discovered_at:'2099-01-01'}]});assert.equal(response.status,200);data=await read();assert.equal(data.candidates.find(c=>c.url===url).discovered_at,discovered);
// Known official hosts support the ordinary www alias, never unrelated subdomains.
const officialEvent={...sample,id:'ccf-test',organizer:'CCF',source_url:'https://ccf.org.cn/DMS2026/brief_3005',evidence_urls:['https://ccf.org.cn/DMS2026/brief_3005']};
assert.equal((await post({base_revision:3,events:[officialEvent]})).status,200);
assert.equal((await post({base_revision:4,events:[{...officialEvent,source_url:'https://evil.ccf.org.cn/fake',evidence_urls:['https://evil.ccf.org.cn/fake']}]})).status,400);
const lead={url:'https://lianpu.com/event/a-public-lead',state:'active',reason:'只有聚合页，不代表主办已核实',public_visible:true,start_date:'2026-11-14',end_date:'2026-11-14',missing_fields:['主办方原文','参加资格']};
assert.equal((await post({base_revision:4,events:[],candidate_reviews:[lead]})).status,400);
const disclosed={...lead,publication_basis:'unverified_public_source',verification_level:'discovery_only',discovery_url:lead.url,discovery_read_at:new Date().toISOString(),discovery_extract:'该公开聚合页所示信息尚未经主办方确认，只作为发现线索，读者不能把它视为可直接报名的正式活动。'.repeat(5)};
assert.equal((await post({base_revision:4,events:[],candidates:[{...disclosed,title:'发现线索',source:'聚合发现',note:'待核实'}],candidate_reviews:[disclosed]})).status,200);
assert.equal((await post({base_revision:5,events:[{...sample,source_url:lead.url,evidence_urls:[lead.url]}]})).status,400);
// Dotted Luma calendars are stable publisher pages, subject to the same proof checks.
for(const host of ['luma.com','lu.ma']){
 const eventUrl=`https://${host}/hangzhou-fixture`,identityUrl=`https://${host}/Finch.AI?k=c`;
 const dotted={...review,id:`luma-${host}`,url:eventUrl,identity_url:identityUrl,account_id:'Finch.AI',identity_links:[eventUrl],entry_links:[identityUrl]};
 let revision=(await read()).revision;
 for(const invalid of [{account_id:'Finch'},{identity_links:[]},{entry_links:[]},{identity_url:`https://${host}/Finch.AI/other`},{checked_at:'2020-01-01T00:00:00Z'}]){
  assert.equal((await post({base_revision:revision,events:[],source_reviews:[{...dotted,...invalid}]})).status,400);
 }
 const valid=await post({base_revision:revision,events:[],source_reviews:[dotted]});
 assert.equal(valid.status,200,await valid.text());
 const row=(await read()).source_reviews.find(r=>r.id===dotted.id);
 assert.equal(row.account_id,'Finch.AI');assert.equal(row.scope,'exact_url');
 revision=(await read()).revision;
 assert.equal((await post({base_revision:revision,events:[{...sample,source_url:`https://${host}/unreviewed`,evidence_urls:[`https://${host}/unreviewed`]}]})).status,400);
}
console.log('PASS: platform publisher proof, freshness, stable account ID, reciprocal links, exact-page scope, wrong-publisher rejection, write protection, discovery age preservation and official www alias.');
