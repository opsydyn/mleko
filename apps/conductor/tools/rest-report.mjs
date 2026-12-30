// Freeze both native contours for the same instants in the demo.
// The inspector renders the real Rest artwork and contains no audio.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {scanDemo} from './scan-demo.mjs';
import {createRestArt} from '../src/rest-art.mjs';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read=name=>readFileSync(name,'utf8');
const {engine,compile,source,channels,analyse}=await scanDemo('Rest.mleko');
const plan=compile(source);
await analyse(channels);
const grid=engine.styleTimeline();
const proof=JSON.parse(read('evidence/absence.json'));
assert.deepEqual(engine.rests(),proof.baseline);
const cases=proof.cases.map(c=>c.summary);
const data=engine.rests().map(gap=>{
  const frames=Array.from({length:226},(_,i)=>{
    const dt=(i-100)/100;
    const t=grid.secondsAt(gap.beat+dt);
    const level=engine.restLevel(t);
    const dry=engine.restPose(dt),wet=engine.restPose(dt,dt<0?-1:dt);
    return [t,level.body,level.low,level.air,dry.anticipation,dry.gap,dry.ripple,
      wet.anticipation,wet.gap,wet.ripple].map(x=>+x.toFixed(6));
  });
  return {...gap,frames};
});
const page=read('src/rest-guide.html')
 .replace('{{LOGO}}',()=>read('assets/wordmark.svg'))
 .replace('{{VALUES}}',()=>JSON.stringify({data,cases,release:plan.rest.release}))
 .replace('{{ART}}',()=>createRestArt.toString())
 .replace('</body>',()=>'<!--'+read('LICENSE').replaceAll('--','- -')+'-->\n</body>');
writeFileSync('dist/Rest-Guide.html',page);
console.log('Frozen Rest comparison ·',data.length,'gaps · 226 matched frames each');
