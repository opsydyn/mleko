// Package a dedicated Rest surface with the same compiler and audio analysis
// as the rest of the offline studio. No server or import maps are required.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCarbonHandoff } from '../src/carbon-handoff.mjs';
import { createCarbonTonal } from '../src/carbon-tonal.mjs';
import { createCarbonHarmonic } from '../src/carbon-harmonic.mjs';
import { createCarbonPhrase } from '../src/carbon-phrase.mjs';
import { createCarbonArrangement } from '../src/carbon-arrangement.mjs';
import { createCarbonCore } from '../src/carbon-core.mjs';
import { createCarbonDrift } from '../src/carbon-drift.mjs';
import { createCarbonSplit } from '../src/carbon-split.mjs';
import { createCarbonStretch } from '../src/carbon-stretch.mjs';
import { createCarbonDeck } from '../src/carbon-deck.mjs';
import { createAbsence } from '../src/absence.mjs';
import { createRestTransport } from '../src/rest-transport.mjs';
import { createRestArt } from '../src/rest-art.mjs';
import { restSyntax, installRestEditor } from '../src/rest-editor.mjs';
import { createChroma } from '../src/chroma.mjs';
import { createEcho } from '../src/echo.mjs';
import { createVariations } from '../src/variations.mjs';
import { createRefrainDetector } from '../src/repeats.mjs';
import { readEnsemble } from '../src/ensemble.mjs';
import { createMotionClock } from '../src/motion-clock.mjs';
import { createStyleClock } from '../src/style-clock.mjs';
import { readEntityScore } from '../src/entity/score.mjs';
import { detectStructure, arrangeSections } from '../src/choreography/structure.mjs';
import { createMilkCatalogue } from '../src/milk/catalogue.mjs';
import { createMilkSource } from '../src/milk/source.mjs';
import { createMilkCore } from '../src/milk/core.mjs';
import { createScoreLinker } from '../src/modules.mjs';
import { makeEngine } from '../src/engine.mjs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const text = path => readFileSync(path,'utf8');
const inline = data => JSON.stringify(data).replaceAll('<','\\u003c');
const source = text('Rest.mleko');
const track = JSON.parse(text('assets/track.json'));
const wasm = readFileSync('dist/mleko.wasm');
const engine = await makeEngine(wasm,track);
const plan = engine.compile(source);
if(!plan.ok || !plan.rest) throw Error(plan.message ?? 'Missing Rest policy');
const parts={
  CSS:text('src/rest.css'),
  WORDMARK:text('assets/wordmark.svg'),
  SCORE:inline(source),
  WASM:inline(wasm.toString('base64')),
  TRACK:inline(track),
  LIB:[createCarbonHandoff,createCarbonTonal,createCarbonHarmonic,createCarbonPhrase,createCarbonArrangement,createCarbonCore,createCarbonDeck,createCarbonDrift,createCarbonStretch,createCarbonSplit,createAbsence,createRestTransport,createRestArt,restSyntax,installRestEditor,
    createChroma,createEcho,createVariations,createRefrainDetector,readEnsemble,createMotionClock,
    createStyleClock,readEntityScore,detectStructure,arrangeSections,createMilkCatalogue,
    createMilkSource,createMilkCore,'const milkCore=createMilkCore();',createScoreLinker,
    makeEngine].join('\n'),
  APP:text('src/rest-app.js').replace('"__REST_DEMO__"',()=>inline(readFileSync('assets/loop.mp3').toString('base64'))),
};
const notices=['LICENSE','licenses/blood/LICENSE','licenses/blood/THIRD-PARTY-NOTICES.md']
  .map(text).join('\n').replaceAll('--','- -');
const html=text('src/rest.html').replace(/\{\{([A-Z]+)\}\}/g,(_,name)=>{
  if(!(name in parts))throw Error('Unknown Rest input '+name);
  return parts[name];
}).replace('</body>',()=>'<!--'+notices+'-->\n</body>');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Rest.html',html);
console.log('Rest · packed',wasm.length,'bytes of Blood/WASM with offline player');
