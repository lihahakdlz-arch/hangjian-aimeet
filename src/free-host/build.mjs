import fs from 'node:fs';import vm from 'node:vm';import {pageTemplate} from './vendor/page-template.js';import {renderInitial} from './vendor/render-initial.js';
const data=JSON.parse(fs.readFileSync('data/radar.json','utf8'));
if(!Array.isArray(data.events)||!Array.isArray(data.sources)||typeof data.revision!=='number')throw Error('Incomplete activity snapshot');
const html=pageTemplate.replace('__RADAR_DATA__',()=>JSON.stringify(data).replace(/</g,'\u003c')).replace('__RADAR_SSR__',()=>renderInitial(data));
if(/__RADAR_(DATA|SSR)__/.test(html)||!html.includes('feed-item'))throw Error('Incomplete HTML');
for(const segment of html.split('<script>').slice(1))new vm.Script(segment.split('</script>')[0]);
fs.mkdirSync('public',{recursive:true});fs.writeFileSync('public/index.html',html);fs.writeFileSync('public/radar.json',JSON.stringify(data));fs.writeFileSync('public/health.json',JSON.stringify({ok:true,revision:data.revision,content_updated_at:data.updated_at,generated_at:new Date().toISOString()}));
console.log(JSON.stringify({revision:data.revision,events:data.events.length,bytes:Buffer.byteLength(html),standalone:!/<script[^>]+src=|<link[^>]+stylesheet/i.test(html)}));
