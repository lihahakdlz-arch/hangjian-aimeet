import fs from 'node:fs/promises';
const data=JSON.parse(await fs.readFile('outputs/ui-preview-20261029/circles-final.json','utf8'));
const c=JSON.parse(await fs.readFile('outputs/ui-preview-20261029/circle-records.json','utf8')).find(x=>x.id==='modelscope');c.fee_note='公开活动入口可访问；具体场次费用与资格以官方当期通知为准。';
await fs.writeFile('outputs/ui-preview-20261029/circle-note-fix.json',JSON.stringify({base_revision:data.revision,events:[],communities:[c],update_note:'修正魔搭社区费用说明措辞，避免否定式筛选提示被自动费用检测误判为该圈子需要押金；费用仍逐场确认。本次仅改说明，不重置实际核验时间。'},null,2));

