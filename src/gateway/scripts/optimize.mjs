import fs from 'node:fs';
import path from 'node:path';
import {build} from 'file:///C:/Users/19344/Documents/Codex/2026-10-22/zu/outputs/hangzhou-ai-official/app/node_modules/esbuild/lib/main.js';
const root=process.cwd();
let source=fs.readFileSync('ui/ActivityDesk.tsx','utf8');
source=source.replace("let portableData=validateData(JSON.parse(document.getElementById('radarData')!.textContent!));", "let portableData=typeof document==='undefined'?null:validateData(JSON.parse(document.getElementById('radarData')!.textContent!));");
source=source.replace('function ActivityDesk(){','function ActivityDesk({initialData=portableData}:any={}){').replace('useState<any>(portableData)','useState<any>(initialData)');
fs.writeFileSync('ui/ActivityDesk.tsx',source);
const aliases={'react':'preact/compat','react/jsx-runtime':'preact/jsx-runtime'};
const options={bundle:true,minify:true,write:false,jsx:'automatic',jsxImportSource:'react',alias:aliases,absWorkingDir:root,legalComments:'eof'};
const client=await build({...options,stdin:{contents:"import {h,hydrate} from 'preact';import ActivityDesk from './ui/ActivityDesk.tsx';hydrate(h(ActivityDesk,{}),document.getElementById('root'));",resolveDir:root},format:'iife',platform:'browser'});
const ssr=await build({...options,stdin:{contents:"import {h} from 'preact';import render from 'preact-render-to-string';import ActivityDesk from './ui/ActivityDesk.tsx';export const renderInitial=(data)=>render(h(ActivityDesk,{initialData:data}));",resolveDir:root},format:'esm',platform:'neutral',mainFields:['module','main']});
const {pageTemplate:old}=await import('../worker/page-template.js');
const css=old.match(/<style>([\s\S]*?)<\/style>/)[1];
const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>杭州 AI 活动雷达 · AIMEET</title><meta name="radar-build" content="fast-ssr-v1"><style>'+css+'</style></head><body><div id="root">__RADAR_SSR__</div><script id="radarData" type="application/json">__RADAR_DATA__</script><script>'+client.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
fs.writeFileSync('worker/page-template.js','export const pageTemplate='+JSON.stringify(html)+';\n');
fs.writeFileSync('worker/render-initial.js',ssr.outputFiles[0].text);
console.log(JSON.stringify({before:Buffer.byteLength(old),after:Buffer.byteLength(html),client:client.outputFiles[0].text.length}));


