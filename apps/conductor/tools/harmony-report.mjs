// Bundle the measured PCM data, controls and mark for disconnected viewing.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const audio=JSON.parse(read('evidence/harmony-audio.json'));
const html=read('src/harmony-report.html')
  .replace('{{MARK}}',()=>read('assets/wordmark.svg'))
  .replace('{{DATA}}',()=>JSON.stringify(audio).replaceAll('<','\\u003c'));
mkdirSync(new URL('dist/',root),{recursive:true});
writeFileSync(new URL('dist/Harmony-Report.html',root),html);
