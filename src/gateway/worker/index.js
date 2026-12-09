import {pageTemplate} from './page-template.js';
import {renderInitial} from './render-initial.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const dkOrigin='https://www.dkfile.net';
const publicUrl=dkOrigin+'/lihaha/hangzhou-ai-radar.html';
let publication=Promise.resolve();
export function publishRadar(env){
 publication=publication.catch(()=>{}).then(async()=>{
  if(!env.DKFILE_API_KEY)throw Error('DKFile update credential is not configured');
  const read=await fetch(env.RADAR_TARGET_ORIGIN+'/api/radar',{redirect:'manual',signal:AbortSignal.timeout(30000),headers:env.RADAR_READ_BEARER?{'OAI-Sites-Authorization':'Bearer '+env.RADAR_READ_BEARER}:{}});
  if(!read.ok)throw Error('Could not read current radar data');
  const radar=await read.json();if(!Array.isArray(radar.events)||!Array.isArray(radar.sources)||typeof radar.revision!=='number')throw Error('Radar data is incomplete');
  const published_at=new Date().toISOString();
  const snapshot={...radar,dkfile_sync:{published_at,revision:radar.revision}};
  // A function replacement preserves literal dollar signs inside user-facing summaries.
  const html=pageTemplate.replace('__RADAR_DATA__',()=>JSON.stringify(snapshot).replace(/</g,'\\u003c')).replace('__RADAR_SSR__',()=>renderInitial(snapshot));
  const form=new FormData();form.append('file',new Blob([html],{type:'text/html'}),'hangzhou-ai-radar.html');form.append('project_name','杭州 AI 活动雷达 · 李哈哈');
  const upload=await fetch(dkOrigin+'/dkfile_api/upload',{method:'POST',body:form,redirect:'manual',signal:AbortSignal.timeout(60000),headers:{Authorization:'Bearer '+env.DKFILE_API_KEY}});
  let result;try{result=await upload.json()}catch{throw Error('DKFile returned an unreadable response')}
  if(!upload.ok||result.success!==true)throw Error('DKFile upload failed (HTTP '+upload.status+')');
  const returned=result.data?.url;if(returned&&new URL(returned,dkOrigin).href!==publicUrl)throw Error('DKFile returned an unexpected publication address');
  return {ok:true,url:publicUrl,revision:radar.revision,published_at,events:radar.events.length,sources:radar.sources.length,is_update:result.data?.is_update===true};
 });
 return publication;
}
export default {async fetch(request,env){
 const u=new URL(request.url),origin=request.headers.get('origin');
 if(request.method!=='GET'&&origin&&origin!==u.origin)return json({error:'Cross-origin update rejected'},403);
 if(u.pathname==='/')return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>活动雷达更新后台</title><h1>杭州 AI 活动雷达 · 私有更新后台</h1><p>仅供站点所有者和定时任务维护数据。</p></html>',{headers:{'content-type':'text/html;charset=utf-8'}});
 if(request.method==='GET'&&u.pathname==='/api/instructions')return json({public_url:publicUrl,schedule:'北京时间每天02:00、08:00、14:00、20:00，由原活动检索任务触发',workflow:'每轮先核查来源，再POST /api/import提交已核实活动。导入成功会自动发布同名DKFile文件，网址不变。若返回data_imported:true且发布失败，只重试POST /api/publish，不要重复导入。GET /api/radar读回云端数据，打开public_url验证dkfile_sync.revision。密钥仅在服务器环境中，不向调用者提供。'});
 const allowed=(request.method==='GET'&&u.pathname==='/api/radar')||(request.method==='POST'&&['/api/import','/api/refresh','/api/publish'].includes(u.pathname));
 if(!allowed)return json({error:'Unknown operation'},404);
 if(!env.RADAR_UPDATE_KEY||!env.RADAR_TARGET_ORIGIN)return json({error:'Updater is not configured'},503);
 if(Number(request.headers.get('content-length')||0)>1000000)return json({error:'Request too large'},413);
 const body=request.method==='POST'?await request.text():undefined;
 if(body&&body.length>1000000)return json({error:'Request too large'},413);
 try {
 if(u.pathname==='/api/publish')return json(await publishRadar(env));
 const r=await fetch(env.RADAR_TARGET_ORIGIN+u.pathname,{method:request.method,body,redirect:'manual',signal:AbortSignal.timeout(120000),headers:{'Content-Type':'application/json','X-Radar-Update-Key':env.RADAR_UPDATE_KEY,...(env.RADAR_READ_BEARER?{'OAI-Sites-Authorization':'Bearer '+env.RADAR_READ_BEARER}:{})}});
 if(u.pathname==='/api/import'&&r.ok){const imported=await r.json();try{return json({...imported,dkfile_sync:await publishRadar(env)})}catch{return json({...imported,data_imported:true,error:'活动已保存，但DKFile发布失败。仅重试POST /api/publish，勿重复导入。'},502)}}
 return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 }catch(error){const allowedMessages=['Could not read current radar data','Radar data is incomplete','DKFile update credential is not configured','DKFile returned an unreadable response','DKFile returned an unexpected publication address'];const detail=allowedMessages.includes(error?.message)||/^DKFile upload failed \(HTTP \d+\)$/.test(error?.message)?error.message:error?.name==='ReferenceError'?'Rendering runtime reference failed':error?.name==='TypeError'?'Rendering or network operation failed':'Publication failed';return json({error:'活动数据服务暂时不可用',detail},502)}
}};
