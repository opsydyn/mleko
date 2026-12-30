// Deliver a self-contained measurement report. All displayed results come
// from the same offline PCM evidence as the export.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const audio=JSON.parse(read('evidence/handoff-audio.json'));
const html=read('src/handoff-report.html')
  .replace('{{MARK}}',()=>read('assets/wordmark.svg'))
  .replace('{{DATA}}',()=>JSON.stringify(audio).replaceAll('<','\\u003c'));
mkdirSync(new URL('dist/',root),{recursive:true});
writeFileSync(new URL('dist/Handoff-Report.html',root),html);
