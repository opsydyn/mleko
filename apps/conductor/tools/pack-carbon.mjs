import {openCarbonPages} from '../src/carbon-pages.mjs';
import {createSafeguardStore,safeguardBudget,safeguardCapture,safeguardReader} from '../src/carbon-safeguard.mjs';
import {cleanCinemaCache} from '../src/carbon-movie.mjs';
import {createLiveRaster} from "../src/carbon-live-raster.mjs";
import {createLiveCapture,liveProjector} from '../src/carbon-live.mjs';
import {createCarbonSync} from '../src/carbon-sync.mjs';
import {createCinemaTape,createCinemaScene} from '../src/carbon-cinema.mjs';
import {createCarbonMatroska} from '../src/carbon-matroska.mjs';
import {renderCarbonFilm} from '../src/carbon-film.mjs';
import {openCinemaOutput} from '../src/carbon-movie.mjs';
import {createDuplexMap,createDuplexReader,createDuplexPlayback} from '../src/carbon-duplex.mjs';
// Package a dedicated Carbon surface with the same compiler and audio analysis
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
import { createCarbonImports } from '../src/carbon-import.mjs';
import { createCarbonDeck } from '../src/carbon-deck.mjs';
import { createAbsence } from '../src/absence.mjs';
import { createConductorHistory, createConductorReader } from '../src/carbon-conductor.mjs';
import { createCarbonClock } from '../src/carbon-clock.mjs';
import { createCarbonSession } from '../src/carbon-session.mjs';
import { createCarbonRecorder } from '../src/carbon-recorder.mjs';
import { prepareCarbonRecall } from '../src/carbon-recall.mjs';
import { createCarbonMeter } from '../src/carbon-meter.mjs';
import { createCarbonPhones } from '../src/carbon-phones.mjs';
import { createLockedTransport } from '../src/carbon-locked.mjs';
import { createCarbonTransport,createCarbonOutput } from '../src/carbon-transport.mjs';
import { createCarbonArt } from '../src/carbon-art.mjs';
import { carbonSyntax, installCarbonEditor } from '../src/carbon-editor.mjs';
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
import {createGesturePass,gestureParts} from '../src/carbon-trace.mjs';
import {createPortAudio} from '../src/carbon-port-audio.mjs';
import {createPortRouter,createPortInput} from '../src/carbon-port-input.mjs';
import { stageArtBundle } from './stage-art.mjs';
import { createStageSignals } from '../src/carbon-stage-signals.mjs';
import { makeEngine } from '../src/engine.mjs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const text = path => readFileSync(path,'utf8');
const inline = data => JSON.stringify(data).replaceAll('<','\\u003c');

const extensionFiles=['monitor','rehearsal','patch','assist'];
const extensions=extensionFiles.map(name=>text('src/carbon-'+name+'.mjs').replace(/^import .*;\n/gm,'').replace(/^export /gm,'')).join('\n');
const extraStyles=['rehearsal','patch','scene-tools','assist','selector'].map(name=>text('src/carbon-'+name+'.css')).join('\n');
const track = JSON.parse(text('assets/track.json'));
const wasm = readFileSync('dist/mleko.wasm');
const engine = await makeEngine(wasm,track);
for(const name of ['Carbon','Lock','Phrase','Harmony','Handoff','Timbre','Stems','Counterpoint','Conductor','Relay','Cue','Take','Stage','Port','Trace','Longplay','Duplex','Cinema','Live']){
const livePage=name==='Live';
if(process.argv.includes('--live-only')&&!livePage)continue;
const matched=name!=='Carbon';
const cinema=livePage||name==='Cinema';
const duplex=name==='Duplex'||cinema;
const longplay=name==='Longplay'||duplex;
const trace=name==='Trace'||longplay;
const port=name==='Port'||trace;
const stage=name==='Stage'||port;
const take=name==='Take'||stage;
const cue=name==='Cue'||take;
const hardware=name==='Conductor'||name==='Relay'||cue;
const source=text((name==='Relay'?'StemRelay':name)+'.mleko');
const plan = engine.compile(source);
if(!plan.ok || plan.kind!=='carbon') throw Error(plan.message ?? 'Missing Carbon score');
const parts={
  HARDWARE:hardware?text('hardware/controls.js').replace(/<\/script/gi,'<\\/script'):'',
  SAFEGUARD:livePage?text('src/carbon-perform.html')+text('src/carbon-safeguard.html'):'',
  CSS:text('src/carbon.css')+'\n'+text('src/carbon-editor.css')+'\n'+text('src/carbon-matches.css')+'\n'+text('src/carbon-keys.css')+'\n'+text('src/carbon-handoff.css')+'\n'+text('src/carbon-timbre.css')+'\n'+text('src/carbon-stems.css')+'\n'+text('src/carbon-counterpoint.css')+'\n'+text('src/carbon-conductor.css')+(hardware?'\n'+text('src/carbon-hardware.css')+'\n'+text('src/carbon-panel.css')+'\n'+text('src/carbon-studio.css')+'\n'+text('src/carbon-routing-hardware.css')+'\n'+text('src/carbon-banks.css')+'\n'+text('src/carbon-inspector.css')+'\n'+extraStyles:'')+(cue?'\n'+text('src/carbon-cue.css'):'')+(take?'\n'+text('src/carbon-take.css'):'')+
    (stage?'\n'+text('src/carbon-stage.css')+'\n'+text('src/carbon-stage-patch.css'):'')+(port?'\n'+text('src/carbon-port.css'):'')+(trace?'\n'+text('src/carbon-trace.css'):'' )+(cinema?text('src/carbon-cinema.css'):'')+(livePage?text('src/carbon-safeguard.css')+'\n'+text('src/carbon-perform.css'):''),
  TRACE:trace?text('src/carbon-trace.html').replace('<!--DUPLEX-->',duplex?text('src/carbon-duplex.html')+(cinema?text('src/carbon-cinema.html').replace('<!--LIVE-->',livePage?'<span data-trace-key="live"></span>':''):''):''):'',
  STAGE:stage?'<div id="stageExpand"></div>':'',
  CAPTION:stage?'<span id="stageCaption"></span>':'',
  PROJECTOR:stage?'<div id="projector" role="dialog" aria-label="Expanded Stage" aria-modal="true" tabindex="-1" hidden><button id="projectorBack" type="button" aria-keyshortcuts="F Escape">Back to decks</button></div>':'',
  EDITOR:text('src/carbon-editor.html')+(port?text('src/carbon-port.html'):''),
  WORDMARK:text('assets/wordmark.svg'),
  SCORE:inline(source),
  WASM:inline(wasm.toString('base64')),
  DEMOS:inline(['loop','last-ride'].map(name=>readFileSync('assets/'+name+'.mp3').toString('base64'))),
  LIB:[...(livePage?[openCarbonPages,createSafeguardStore,safeguardBudget,safeguardCapture,safeguardReader,cleanCinemaCache,createLiveCapture,liveProjector,createLiveRaster,'const rasterBytes=Uint8Array.from(atob('+inline(readFileSync('dist/live-raster.wasm').toString('base64'))+'),c=>c.charCodeAt(0));']:[]),...(cinema?[createCinemaTape,createCinemaScene,createCarbonMatroska,renderCarbonFilm,openCinemaOutput]:[]),...(take?[createCarbonSync,createCarbonSession,createCarbonRecorder,prepareCarbonRecall,createDuplexPlayback,createDuplexMap,createDuplexReader]:[]),...(cue?[createCarbonPhones,createCarbonMeter]:[]),createCarbonHandoff,createCarbonTonal,createCarbonHarmonic,createCarbonPhrase,createCarbonArrangement,createCarbonCore,createCarbonImports,createCarbonDeck,createCarbonDrift,createCarbonStretch,createCarbonSplit,createAbsence,createCarbonOutput,createCarbonTransport,createConductorHistory,createConductorReader,createCarbonClock,createLockedTransport,createCarbonArt,carbonSyntax,installCarbonEditor,
    createChroma,createEcho,createVariations,createRefrainDetector,readEnsemble,createMotionClock,
    createStyleClock,readEntityScore,detectStructure,arrangeSections,createMilkCatalogue,
    createMilkSource,createMilkCore,'const milkCore=createMilkCore();',createScoreLinker,
    makeEngine,hardware?extensions:'',...(trace?[createGesturePass,gestureParts]:[]),...(port?[createPortAudio,createPortInput,createPortRouter]:[]),
    ...(stage?[stageArtBundle(),createStageSignals,text('src/carbon-stage-patch.mjs').replace(/^export /gm,'')]:[])].join('\n'),
  APP:'const matched='+matched+';\n'+(livePage?text('src/carbon-perform.js')+'\n'+text('src/carbon-audience.js')+'\n'+text('src/carbon-continuous.js')+'\n'+text('src/carbon-safety-desk.js')+'\n':'')+(cinema?text('src/carbon-cinema.js')+'\n':'')+(duplex?'function installDuplex(){return installTrace();}\n':'')+(longplay?'function installLongplay(){return installTrace();}\n':'')+(trace?text('src/carbon-trace.js')+'\n':'')+(port?text('src/carbon-port.js')+'\n':'')+(stage?text('src/carbon-stage.js')+'\n':'')+(take?text('src/carbon-take.js')+'\n':'')+(cue?text('src/carbon-cue.js')+'\n':'')+text('src/carbon-stems.js')+'\n'+text('src/carbon-counterpoint.js')+'\n'+text('src/carbon-conduct-ui.js')+'\n'+text('src/carbon-app.js')+'\n'+text('src/carbon-matches.js')+'\n'+text('src/carbon-keys.js')+'\n'+text('src/carbon-handoff-ui.js'),
};
const notices=['LICENSE','licenses/blood/LICENSE','licenses/blood/THIRD-PARTY-NOTICES.md']
  .map(text).join('\n').replaceAll('--','- -');
const html=text('src/carbon.html').replace(/\{\{([A-Z]+)\}\}/g,(_,name)=>{
  if(!(name in parts))throw Error('Unknown Carbon input '+name);
  return parts[name];
}).replace('</body>',()=>'<!--'+notices+'-->\n</body>');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Carbon'+(matched?'-'+name:'')+'.html',html);
}
console.log('Carbon · packed',wasm.length,'bytes of Blood/WASM with offline player');
