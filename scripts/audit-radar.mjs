import{createInterface}from'node:readline';
process.stdin.setRawMode(true);console.log('Ready (hidden stdin).');
const rl=createInterface({input:process.stdin});rl.once('line',async line=>{rl.close();try{
 const {origin,token}=JSON.parse(line);let d;for(let i=0;i<3;i++){try{const r=await fetch(origin+'/api/radar',{headers:{'OAI-Sites-Authorization':'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);d=await r.json();break}catch(e){if(i===2)throw e}}
 const checks=d.source_checks||[];console.log(JSON.stringify({revision:d.revision,updated_at:d.updated_at,refresh_at:d.refresh_at,events:d.events.length,sources:d.sources.length,candidates:d.candidates?.length,update_note:d.update_note,event_checks:d.events.map(e=>({id:e.id,title:e.title,checked_at:e.checked_at})),source_checks:{total:checks.length,statuses:checks.reduce((o,s)=>(o[s.status]=(o[s.status]||0)+1,o),{}),latest:checks.map(s=>s.checked_at).filter(Boolean).sort().at(-1)}}));
}catch(e){console.log(JSON.stringify({error:e.message,cause:e.cause?.code}));process.exitCode=1}});
