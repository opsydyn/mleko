import {fileURLToPath} from 'node:url';
import {readFileSync as read, writeFileSync as write, mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {build} from '../hardware/esbuild.mjs';
const require=createRequire(new URL('../hardware/package.json',import.meta.url));
process.chdir(fileURLToPath(new URL('./',import.meta.url)));
execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'-p','../hardware/tsconfig.synapse.json'],{stdio:'inherit'});
const text=file=>read(file,'utf8');
const {outputFiles}=await build({
  absWorkingDir:process.cwd(),entryPoints:['app.mjs'],bundle:true,format:'iife',platform:'browser',target:'es2022',
  conditions:['@effect-knobs/source','@pleat/source','production'],preserveSymlinks:true,
  minify:true,write:false,legalComments:'inline',
  define:{'process.env.NODE_ENV':'"production"',WASM:JSON.stringify(read('synapse.wasm').toString('base64')),
    SCORE:JSON.stringify(text('Synapse.mleko')),DEMO:JSON.stringify(text('demo.jsonl'))}
});
const controls=text('../hardware/controls.js');
const notice=controls.slice(0,controls.indexOf('\n*/\n')+4);
if(!notice.includes('@opsydyn/effect-knobs/LICENSE'))throw Error('Missing licence notices');
const html=text('index.html').replace('WORDMARK',()=>text('../assets/wordmark.svg'))
  .replace('/*STYLE*/',()=>text('style.css')).replace('/*JS*/',()=>(notice+outputFiles[0].text).replace(/<\/script/gi,'<\\/script'));
mkdirSync('../dist',{recursive:true});write('../dist/Synapse.html',html);
console.log('Built standalone Synapse.html',html.length);
const relay=await build({
  absWorkingDir:process.cwd(),entryPoints:['relay/app.mjs'],bundle:true,format:'iife',platform:'browser',target:'es2022',
  conditions:['@effect-knobs/source','@pleat/source','production'],preserveSymlinks:true,
  minify:true,write:false,define:{'process.env.NODE_ENV':'"production"',WASM:JSON.stringify(read('synapse.wasm').toString('base64')),SCORE:JSON.stringify(text('Synapse.mleko'))}
});
const page=text('relay/index.html').replace('WORDMARK',()=>text('../assets/wordmark.svg'))
  .replace('/*STYLE*/',()=>text('style.css')+text('relay/style.css'))
  .replace('/*JS*/',()=>relay.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
write('../dist/Synapse-Relay.html',page);
console.log('Built Synapse-Relay.html',page.length);
for(const product of ['Ensemble','Autonomy','Memory','Cognition','Reasoning','Laboratory','Instruments','Reference','Alignment','Translation','Correction','Mastering','Adaptive','Precision','Studio','Touch','Session','Comp','Countertake','Judgement','Blindfold','Taste','Context','Discern','Spectrum']){
const autonomous=product!=='Ensemble',spectrum=product==='Spectrum',discern=spectrum||product==='Discern',context=discern||product==='Context',taste=context||product==='Taste',blindfold=taste||product==='Blindfold',judgement=blindfold||product==='Judgement',countertake=judgement||product==='Countertake',comp=countertake||product==='Comp',session=comp||product==='Session',touch=session||product==='Touch',studio=touch||product==='Studio',precision=studio||product==='Precision',adaptive=precision||product==='Adaptive',mastering=adaptive||product==='Mastering',correction=mastering||product==='Correction',translation=correction||product==='Translation',alignment=translation||product==='Alignment',reference=alignment||product==='Reference',instruments=reference||product==='Instruments',laboratory=instruments||product==='Laboratory',reasoning=laboratory||product==='Reasoning',cognition=reasoning||product==='Cognition',memory=product==='Memory'||cognition;
const ensemble=await build({
  absWorkingDir:process.cwd(),entryPoints:['ensemble/app.mjs'],bundle:true,format:'iife',platform:'browser',target:'es2022',
  conditions:['@effect-knobs/source','@pleat/source','production'],preserveSymlinks:true,
  minify:true,write:false,define:{'process.env.NODE_ENV':'"production"',WASM:JSON.stringify(read('synapse.wasm').toString('base64')),SCORE:JSON.stringify(text('Synapse.mleko')),
    SPECTRUM:JSON.stringify(spectrum),DISCERN:JSON.stringify(discern),CONTEXT:JSON.stringify(context),TASTE:JSON.stringify(taste),BLINDFOLD:JSON.stringify(blindfold),JUDGEMENT:JSON.stringify(judgement),COUNTERTAKE:JSON.stringify(countertake),COMP:JSON.stringify(comp),SESSION:JSON.stringify(session),TOUCH:JSON.stringify(touch),STUDIO:JSON.stringify(studio),PRECISION:JSON.stringify(precision),ADAPTIVE:JSON.stringify(adaptive),MASTERING:JSON.stringify(mastering),CORRECTION:JSON.stringify(correction),TRANSLATION:JSON.stringify(translation),ALIGNMENT:JSON.stringify(alignment),REFERENCE:JSON.stringify(reference),INSTRUMENTS:JSON.stringify(instruments),LABORATORY:JSON.stringify(laboratory),REASONING:JSON.stringify(reasoning),COGNITION:JSON.stringify(cognition),MEMORY:JSON.stringify(memory),AUTONOMY:JSON.stringify(autonomous),ENSEMBLE:JSON.stringify(text(product.toLowerCase()+'/'+product+'.mleko'))}
});
let template=text('ensemble/index.html');
if(autonomous)template=template.replaceAll('Ensemble','Autonomy').replace('ENSEMBLE','AUTONOMY').replace('Delegate','Propose').replace('Review','Adapt').replace('Synthesise','Review &amp; deliver');
if(memory)template=template.replaceAll('Autonomy','Memory').replace('AUTONOMY','MEMORY')
  .replace('<div id="pool">','<button id="browse" disabled>Discoveries</button><div id="pool">')
  .replace('</section>\n<div id="compose">','<button id="remember" hidden>Remember excerpt</button></section>\n<div id="compose">')
  .replace('<dialog id="editor">',()=>text('memory/library.html')+'<dialog id="editor">');
if(cognition)template=template.replaceAll('Memory','Cognition').replace('MEMORY','COGNITION')
  .replace('<div id="pool">','<button id="review" hidden>Review discoveries</button><div id="pool">')
  .replace('<p id="expires">','<div id="assessment"></div><p id="expires">')
  .replace('Links show shared keywords.', 'Links indicate related concepts. Coral marks possible conflicts.')
  .replace('Find discoveries by keyword','Search discoveries')
  .replace('<dialog id="editor">',()=>text('cognition/review.html')+'<dialog id="editor">');
if(reasoning)template=template.replaceAll('Cognition','Reasoning').replace('COGNITION','REASONING')
  .replace('Links indicate related concepts. Coral marks possible conflicts.', 'Links show evidence or related concepts. Coral marks challenges and possible conflicts.')
  .replace('<p id="expires">','<div id="trail"></div><p id="expires">')
  .replace('<label>Title', '<label>Record type<select id="kind"></select></label><label>Conclusion<select id="target"></select></label><label>Title')
  .replace('<h2 id="claimTitle">','<p id="relation"></p><h2 id="claimTitle">')
  .replace('This removes the local record.', 'This removes the local record and all its linked evidence, questions and plans.');
if(laboratory)template=template.replaceAll('Reasoning','Laboratory').replace('REASONING','LABORATORY')
  .replace('<div id="trail">','<section id="bench" hidden></section><div id="trail">')
  .replace('<p id="retention">','<button type="button" hidden id="recipe">Insert stereo test</button><p id="retention">')
  .replace('<dialog id="editor">',()=>text('laboratory/confirm.html')+'<dialog id="editor">');
if(instruments)template=template.replaceAll('Laboratory','Instruments').replace('LABORATORY','INSTRUMENTS')
  .replace('<p id="retention">','<button type="button" hidden id="audioPlan">Insert Taffeta test</button><p id="retention">');
if(reference)template=template.replaceAll('Instruments','Reference').replace('INSTRUMENTS','REFERENCE')
  .replace('<button id="browse"', '<button id="compare">Compare mix &amp; reference</button><button id="browse"')
  .replace('<pre id="result"', '<div id="citations"></div><pre id="result"')
  .replace('<dialog id="editor">',()=>text('reference/view.html')+'<dialog id="editor">');
if(alignment)template=template.replaceAll('Synapse Reference','Synapse Alignment').replace('Reference.mleko','Alignment.mleko')
  .replace('<h2>Reference</h2>', '<h2>Alignment</h2>').replace('SYNAPSE / REFERENCE','SYNAPSE / ALIGNMENT').replace('>REFERENCE<','>ALIGNMENT<')
  .replace('<h2>Mix comparison</h2>', '<h2>Musical alignment</h2>')
  .replace('<div id="pairTimes"></div>', '<div id="pairTimes"></div><div id="phraseMap"></div>');
if(translation)template=template.replaceAll('Synapse Alignment','Synapse Translation').replace('Alignment.mleko','Translation.mleko')
  .replace('<h2>Alignment</h2>', '<h2>Translation</h2>').replace('SYNAPSE / ALIGNMENT','SYNAPSE / TRANSLATION').replace('>ALIGNMENT<','>TRANSLATION<')
  .replace('<h2>Musical alignment</h2>', '<h2>Reference listening</h2>')
  .replace('<p id="cueStatus"',()=>text('translation/monitor.html')+'<p id="cueStatus"');
if(correction)template=template.replaceAll('Synapse Translation','Synapse Correction').replace('Translation.mleko','Correction.mleko')
  .replace('<h2>Translation</h2>', '<h2>Correction</h2>').replace('SYNAPSE / TRANSLATION','SYNAPSE / CORRECTION').replace('>TRANSLATION<','>CORRECTION<')
  .replace('<h2>Reference listening</h2>', '<h2>Correction review</h2>')
  .replace('<canvas id="pairGraph"',()=>text('correction/rack.html')+'<canvas id="pairGraph"');
if(mastering)template=template.replaceAll('Synapse Correction','Synapse Mastering').replace('Correction.mleko','Mastering.mleko')
  .replace('<h2>Correction</h2>', '<h2>Mastering</h2>').replace('SYNAPSE / CORRECTION','SYNAPSE / MASTERING').replace('>CORRECTION<','>MASTERING<')
  .replace('<h2>Correction review</h2>', '<h2>Mastering desk</h2>')
  .replace('<div id="correctionRack"',()=>text('mastering/desk.html')+'<div id="correctionRack"');
if(adaptive)template=template.replaceAll('Synapse Mastering','Synapse Adaptive').replace('Mastering.mleko','Adaptive.mleko')
  .replace('<h2>Mastering</h2>', '<h2>Adaptive</h2>').replace('SYNAPSE / MASTERING','SYNAPSE / ADAPTIVE').replace('>MASTERING<','>ADAPTIVE<')
  .replace('<h2>Mastering desk</h2>', '<h2>Adaptive mastering</h2>')
  .replace('MASTER BUS · FULL TRACK','MASTER BUS · SECTION AUTOMATION')
  .replace('<div id="patchValues"></div>',()=>'<div id="patchValues"></div>'+text(precision?'precision/curve.html':'adaptive/lane.html'));
if(precision)template=template.replaceAll('Synapse Adaptive','Synapse Precision').replace('Adaptive.mleko','Precision.mleko')
  .replace('<h2>Adaptive</h2>', '<h2>Precision</h2>').replace('SYNAPSE / ADAPTIVE','SYNAPSE / PRECISION').replace('>ADAPTIVE<','>PRECISION<')
  .replace('<h2>Adaptive mastering</h2>', '<h2>Precision mastering</h2>')
  .replace('MASTER BUS · SECTION AUTOMATION','MASTER BUS · PHRASE AUTOMATION')
  .replace('<div id="patchBank"', '<div id="phraseAdvisor"></div><div id="patchBank"');
if(studio)template=template.replaceAll('Synapse Precision','Synapse Studio').replace('Precision.mleko','Studio.mleko')
  .replace('<h2>Precision</h2>', '<h2>Studio</h2>').replace('SYNAPSE / PRECISION','SYNAPSE / STUDIO').replace('>PRECISION<','>STUDIO<')
  .replace('<h2>Precision mastering</h2>', '<h2>Mixing desk</h2>').replace('Compare mix &amp; reference','Open Studio')
  .replace('<dialog id="reference">','<dialog id="reference" class="studio">')
  .replace('<div id="pairLayout">',()=>text('studio/timeline.html')+'<div id="pairLayout">'+text('studio/team.html'))
  .replace('<div id="curveModes">',()=>text('studio/dials.html')+'<div id="curveModes">');
if(touch){
  template=template.replaceAll('Synapse Studio','Synapse Touch').replace('Studio.mleko','Touch.mleko')
    .replace('SYNAPSE / STUDIO','SYNAPSE / TOUCH').replace('>STUDIO<','>TOUCH<').replace('Open Studio','Open Touch')
    .replace('<div id="studioDials">',()=>text('touch/strip.html')+'<div id="studioDials">');
  await build({absWorkingDir:process.cwd(),entryPoints:[session?'session/worklet.mjs':'touch/worklet.mjs'],bundle:true,format:'iife',target:'es2022',outfile:'../dist/'+(session?'session':'touch')+'-worklet.js'});
}
if(session)template=template.replaceAll('Synapse Touch','Synapse Session').replace('Touch.mleko','Session.mleko')
  .replace('SYNAPSE / TOUCH','SYNAPSE / SESSION').replace('>TOUCH<','>SESSION<').replace('Open Touch','Open Session')
  .replace('<div id="pairLayout">',()=>text('session/panel.html')+'<div id="pairLayout">');
if(comp)template=template.replaceAll('Synapse Session','Synapse Comp').replace('Session.mleko','Comp.mleko')
  .replace('SYNAPSE / SESSION','SYNAPSE / COMP').replace('>SESSION<','>COMP<').replace('Open Session','Open Comp')
  .replace('<div id="sessionGrid">',()=>text(countertake?'countertake/panel.html':'comp/panel.html')+'<div id="sessionGrid">');
if(countertake)template=template.replaceAll('Synapse Comp','Synapse Countertake').replace('Comp.mleko','Countertake.mleko')
  .replace('SYNAPSE / COMP','SYNAPSE / COUNTERTAKE').replace('>COMP<','>COUNTERTAKE<').replace('Open Comp','Open Countertake');
if(judgement)template=template.replaceAll('Synapse Countertake','Synapse Judgement').replace('Countertake.mleko','Judgement.mleko')
  .replace('SYNAPSE / COUNTERTAKE','SYNAPSE / JUDGEMENT').replace('>COUNTERTAKE<','>JUDGEMENT<').replace('Open Countertake','Open Judgement')
  .replace('<div id="sessionGrid">',()=>text('judgement/panel.html')+'<div id="sessionGrid">');
if(blindfold)template=template.replaceAll('Synapse Judgement','Synapse Blindfold').replace('Judgement.mleko','Blindfold.mleko')
  .replace('SYNAPSE / JUDGEMENT','SYNAPSE / BLINDFOLD').replace('>JUDGEMENT<','>BLINDFOLD<').replace('Open Judgement','Open Blindfold')
  .replace('<section id="sessionPanel"',()=>text('blindfold/panel.html')+'<section id="sessionPanel"')
  .replace('<script>/*JS*/',()=>text('blindfold/booth.html')+'<script>/*JS*/');
if(taste)template=template.replaceAll('Synapse Blindfold','Synapse Taste').replace('Blindfold.mleko','Taste.mleko')
  .replace('SYNAPSE / BLINDFOLD','SYNAPSE / TASTE').replace('>BLINDFOLD<','>TASTE<').replace('Open Blindfold','Open Taste')
  .replace('<div id="pairResults"',()=>text('taste/panel.html')+'<div id="pairResults"')
  .replace('<p id="bfPreference"></p>',()=>'<p id="bfPreference"></p>'+text('taste/consent.html'));
if(context)template=template.replaceAll('Synapse Taste','Synapse Context').replace('Taste.mleko','Context.mleko')
  .replace('SYNAPSE / TASTE','SYNAPSE / CONTEXT').replace('>TASTE<','>CONTEXT<').replace('Open Taste','Open Context')
  .replace('Taste listening profile','Context listening profile').replace('TASTE PICK','CONTEXT PICK')
  .replace('>TASTE</strong>','>CONTEXT</strong>').replace('Erase every saved test in this browser','Erase all Context tests in this browser')
  .replace('<div id="tsMeters">',()=>text('context/panel.html')+'<div id="tsMeters">')
  .replace('<p id="bfHint"', '<p id="cxDestination" hidden></p><p id="bfHint"');
if(discern)template=template.replaceAll('Synapse Context','Synapse Discern').replace('Context.mleko','Discern.mleko')
  .replace('SYNAPSE / CONTEXT','SYNAPSE / DISCERN').replace('>CONTEXT<','>DISCERN<').replace('Open Context','Open Discern')
  .replace('Context listening profile','Discern listening profile').replace('CONTEXT PICK','DISCERN PICK')
  .replace('Erase all Context tests','Erase all Discern tests').replace('>CONTEXT</strong>','>DISCERN</strong>')
  .replace('Votes describe what changed together, so they cannot tell us which change you liked.',
    'Each vote compares one setting with the original. A preference for the original applies only to that comparison.')
  .replace('<div id="tsMeters">',()=>text('discern/panel.html')+'<div id="tsMeters">')
  .replace('BLINDFOLD　/　A·B·X','RENDER COMPARISON　/　LISTEN ONLY');
if(spectrum)template=template.replaceAll('Synapse Discern','Synapse Spectrum').replace('Discern.mleko','Spectrum.mleko')
  .replace('SYNAPSE / DISCERN','SYNAPSE / SPECTRUM').replace('>DISCERN<','>SPECTRUM<').replace('Open Discern','Open Spectrum')
  .replace('Discern listening profile','Spectrum listening profile').replace('DISCERN PICK','SPECTRUM PICK')
  .replace('Erase all Discern tests','Erase all Spectrum tests').replace('>DISCERN</strong>','>SPECTRUM</strong>')
  .replace('B · Reference<input','B · Reference (optional)<input')
  .replace('<button id="measurePair"', '<button id="spRelease" hidden>Unload</button><button id="measurePair"')
  .replace('<div id="cxControls">',()=>text('spectrum/panel.html')+'<div id="cxControls">');
const consoleHtml=template.replace('WORDMARK',()=>text('../assets/wordmark.svg'))
  .replace('/*STYLE*/',()=>text('style.css')+text('relay/style.css')+(memory?text('memory/style.css'):'')+(cognition?text('cognition/style.css'):'')+(reasoning?text('reasoning/style.css'):'')+(laboratory?text('laboratory/style.css'):'')+(instruments?text('instruments/style.css'):'')+(reference?text('reference/style.css'):'')+(alignment?text('alignment/style.css'):'')+(translation?text('translation/style.css'):'')+(correction?text('correction/style.css'):'')+(mastering?text('mastering/style.css'):'')+(adaptive?text('adaptive/style.css'):'')+(precision?text('precision/style.css'):'')+(studio?text('studio/style.css'):'')+(touch?text('touch/style.css'):'')+(session?text('session/style.css'):'')+(comp?text('comp/style.css'):'')+(countertake?text('countertake/style.css'):'')+(judgement?text('judgement/style.css'):'')+(blindfold?text('blindfold/style.css'):'')+(taste?text('taste/style.css'):'')+(context?text('context/style.css'):'')+(discern?text('discern/style.css'):'')+(spectrum?text('spectrum/style.css'):'')+'#details,#slots{white-space:pre-wrap}#start{width:100%;background:#83ecd9;color:#0b1528;font-weight:600}')
  .replace('/*JS*/',()=>((studio?notice:'')+ensemble.outputFiles[0].text).replace(/<\/script/gi,'<\\/script'));
write('../dist/Synapse-'+product+'.html',consoleHtml);
}
