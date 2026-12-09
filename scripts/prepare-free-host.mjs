import fs from 'node:fs';
const root='free-host';for(const p of [root,root+'/vendor',root+'/data'])fs.mkdirSync(p,{recursive:true});
for(const name of ['page-template.js','render-initial.js'])fs.copyFileSync('gateway/worker/'+name,root+'/vendor/'+name);
fs.copyFileSync('radar-live.json',root+'/data/radar.json');
fs.writeFileSync(root+'/package.json',JSON.stringify({name:'hangzhou-ai-radar-public',private:true,type:'module',scripts:{build:'node build.mjs'},engines:{node:'>=22'}},null,2));
fs.writeFileSync(root+'/build.mjs',String.raw`import fs from 'node:fs';import vm from 'node:vm';import {pageTemplate} from './vendor/page-template.js';import {renderInitial} from './vendor/render-initial.js';
const data=JSON.parse(fs.readFileSync('data/radar.json','utf8'));
if(!Array.isArray(data.events)||!Array.isArray(data.sources)||typeof data.revision!=='number')throw Error('Incomplete activity snapshot');
const html=pageTemplate.replace('__RADAR_DATA__',()=>JSON.stringify(data).replace(/</g,'\u003c')).replace('__RADAR_SSR__',()=>renderInitial(data));
if(/__RADAR_(DATA|SSR)__/.test(html)||!html.includes('feed-item'))throw Error('Incomplete HTML');
for(const segment of html.split('<script>').slice(1))new vm.Script(segment.split('</script>')[0]);
fs.mkdirSync('public',{recursive:true});fs.writeFileSync('public/index.html',html);fs.writeFileSync('public/radar.json',JSON.stringify(data));fs.writeFileSync('public/health.json',JSON.stringify({ok:true,revision:data.revision,content_updated_at:data.updated_at,generated_at:new Date().toISOString()}));
console.log(JSON.stringify({revision:data.revision,events:data.events.length,bytes:Buffer.byteLength(html),standalone:!/<script[^>]+src=|<link[^>]+stylesheet/i.test(html)}));
`);
fs.writeFileSync(root+'/render.yaml',`services:
  - type: web
    name: lihaha-hangzhou-ai-radar
    runtime: static
    buildCommand: node build.mjs
    staticPublishPath: ./public
    autoDeployTrigger: commit
    headers:
      - path: /*
        name: Cache-Control
        value: public, max-age=60, stale-while-revalidate=300
      - path: /*
        name: X-Content-Type-Options
        value: nosniff
`);
fs.writeFileSync(root+'/README.md',`# 杭州 AI 活动雷达公开浏览站

公开部署包只包含页面代码和公开活动快照，不包含后台地址、平台密钥、个人资料或私有接口访问凭证。

运行 node build.mjs 生成 public/。Render 选择 Static Site，使用免费工作区额度；不创建 Web Service、数据库或付费实例。持续部署：更新 data/radar.json 并提交后，重新构建并发布。

保持原有 AIMEET 设计。health.json 可供可用性和数据版本检查。DKFile 可继续作为独立备用入口。

当前快照版本 ${JSON.parse(fs.readFileSync('radar-live.json','utf8')).revision}。新托管尚未开通，不代表自动更新已经切换；开通后需配置现有维护任务提交公开快照并核对线上版本。免费额度、国内可达性均需实际验证，不能承诺永久可用。
`);
console.log('Prepared public-only free-host deployment source');
