import {spawn} from 'node:child_process';import {createInterface} from 'node:readline';
process.stdin.setRawMode(true);console.log('Ready for updater access (hidden stdin).');
const rl=createInterface({input:process.stdin});rl.once('line',line=>{rl.close();const a=JSON.parse(line);const p=spawn('C:/Program Files/Git/mingw64/bin/curl.exe',['--ipv4','--retry','2','--retry-all-errors','--noproxy','*','--connect-timeout','15','--max-time','150','--silent','--show-error','--request',a.method||'POST','--config','-'],{windowsHide:true});p.stdin.end('url = '+JSON.stringify(a.origin+(a.path||'/api/publish'))+'\nheader = '+JSON.stringify('OAI-Sites-Authorization: Bearer '+a.token)+'\n');p.stdout.pipe(process.stdout);p.stderr.pipe(process.stderr);p.on('close',code=>{process.exitCode=code;});});



