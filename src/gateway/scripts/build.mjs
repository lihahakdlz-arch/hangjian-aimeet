import{mkdir,copyFile,readFile,writeFile}from'node:fs/promises';
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
const source=await readFile('worker/index.js','utf8'),template=await readFile('worker/page-template.js','utf8'),render=await readFile('worker/render-initial.js','utf8');
const renderer=render.replace(/export\{(\w+) as renderInitial\};?/, 'const renderInitial=$1;');
await writeFile('dist/server/index.js',renderer+'\n'+template.replace('export const pageTemplate','const pageTemplate')+source.replace("import {pageTemplate} from './page-template.js';",'').replace("import {renderInitial} from './render-initial.js';",''));await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
