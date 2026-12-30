// Embed measured rows so the report works from a local file.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read=file=>readFileSync(file,'utf8');
const data=JSON.parse(read('evidence/phrase-audio.json'));
const report=read('src/phrase-report.html')
  .replace('{{MARK}}',()=>read('assets/wordmark.svg'))
  .replace('{{DATA}}',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
writeFileSync('dist/Phrase-Report.html',report);
