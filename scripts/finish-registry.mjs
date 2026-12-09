import fs from 'node:fs/promises';
const p='cloud-data/lib/radar.ts';let s=await fs.readFile(p,'utf8');
s=s.replace("scope:isPlatform?'exact_url':'origin'","scope:(isPlatform||r.scope==='exact_url')?'exact_url':'origin'");
s=s.replace('当前接口尚未认可的域名在candidates中保留主办方原文及核验缺口，不能丢弃也不能冒充已核实活动。','新官网或主理人账号通过source_reviews服务器核验后持续复用；未通过才留candidates，不能只因旧域名表缺失长期搁置。');
s=s.replace('白名单官网中直接链接该原帖的页面','已核实官网中直接链接该原帖的页面');
s=s.replace('allowed_source_hosts:[...allowedHosts]','reviewed_source_registry:data.source_reviews,allowed_source_hosts:[...allowedHosts]');
await fs.writeFile(p,s);
