import{createInterface}from"node:readline";
console.log("Ready for Site service JSON on stdin (input is hidden).");
const rl=createInterface({input:process.stdin});rl.once("line",async line=>{rl.close();try{let input=JSON.parse(line),origin=input.origin;const h={"OAI-Sites-Authorization":"Bearer "+input.token,"Content-Type":"application/json"};
async function call(p,options={}){let r=await fetch(origin+p,{...options,headers:h,redirect:"manual",signal:AbortSignal.timeout(90000)});let raw=await r.text();if(!r.ok)throw Error("HTTP "+r.status+" "+raw.slice(0,350));return JSON.parse(raw)}
if(input.action==="verify"){const d=await call("/api/radar");const write=await call("/api/import",{method:"POST",body:JSON.stringify({base_revision:d.revision,events:d.events,update_note:"首批正式来源摘要已写入云端；仅依据主办方/官方渠道核验。"})});const after=await call("/api/radar");console.log(JSON.stringify({write,count:after.events.length,revision:after.revision,persisted:after.revision===write.revision}));}
else if(input.action==="import-file"){const fs=await import('node:fs/promises');const batch=JSON.parse((await fs.readFile(input.path,'utf8')).replace(/^\uFEFF/,''));const d=await call('/api/radar');const write=await call('/api/import',{method:'POST',body:JSON.stringify({...batch,base_revision:d.revision})});const after=await call('/api/radar');console.log(JSON.stringify({write,source_count:after.sources.length,verified_records:batch.events.map(e=>({id:e.id,title:e.title,persisted:after.events.some(x=>x.id===e.id&&x.checked_at===e.checked_at)}))}));}
else if(input.action==="refresh"){const result=await call("/api/refresh",{method:"POST"});const d=await call("/api/radar");console.log(JSON.stringify({result,persisted:!!d.refresh_at,checks:d.source_checks?.map(s=>({name:s.name,status:s.status,note:s.note}))}));}
else console.log(JSON.stringify(await call(input.path||"/api/instructions")));
}catch(e){console.log(JSON.stringify({error:e.message}));process.exitCode=1}});

