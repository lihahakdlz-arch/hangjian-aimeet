import fs from 'node:fs/promises';import http from 'node:http';
import {pageTemplate} from 'file:///C:/Users/19344/.codex/visualizations/2026/10/22/01a16184-57a2-77d2-824a-49af57e854ba/cloud-gateway/worker/page-template.js';
import {renderInitial} from 'file:///C:/Users/19344/.codex/visualizations/2026/10/22/01a16184-57a2-77d2-824a-49af57e854ba/cloud-gateway/worker/render-initial.js';
import {publicRadar} from 'file:///C:/Users/19344/.codex/visualizations/2026/10/22/01a16184-57a2-77d2-824a-49af57e854ba/cloud-gateway/worker/index.js';
const data=publicRadar(JSON.parse(await fs.readFile('outputs/ui-preview-20261029/live-before.json','utf8')));
data.communities=JSON.parse(await fs.readFile('outputs/ui-preview-20261029/circle-records.json','utf8'));
const html=pageTemplate.replace('__RADAR_DATA__',()=>JSON.stringify(data).replace(/</g,'\\u003c')).replace('__RADAR_SSR__',()=>renderInitial(data));
await fs.writeFile('outputs/ui-preview-20261029/正式版-待发布.html',html);
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});res.end(html)});
server.listen(4178,'127.0.0.1',async()=>{const r=await fetch('http://127.0.0.1:4178');console.log('Preview http://127.0.0.1:4178 HTTP '+r.status)});


