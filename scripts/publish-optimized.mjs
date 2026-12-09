import {createInterface} from 'node:readline';
process.stdin.setRawMode(true);console.log('Ready for updater access (hidden stdin).');
const rl=createInterface({input:process.stdin});rl.once('line',async line=>{rl.close();try{const a=JSON.parse(line);const r=await fetch(a.origin+'/api/publish',{method:'POST',headers:{'OAI-Sites-Authorization':'Bearer '+a.token},signal:AbortSignal.timeout(180000)});console.log(JSON.stringify({status:r.status,result:await r.json()}));if(!r.ok)process.exitCode=1;}catch(e){console.log(JSON.stringify({error:e.message,cause:e.cause?.code}));process.exitCode=1;}});
