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
import { createChroma } from '../src/chroma.mjs';
import { createEcho } from '../src/echo.mjs';
import { createVariations } from '../src/variations.mjs';
import { createRefrainDetector } from '../src/repeats.mjs';
import { createRefrainSource } from '../src/refrain-source.mjs';
import { readEnsemble } from '../src/ensemble.mjs';
import { createTakeModel,createPortableTakes } from '../src/takes.mjs';
import { createAnchorEditor } from '../src/anchor-editor.mjs';
import { createMotionEditor } from '../src/motion-editor.mjs';
import { createMotionClock } from '../src/motion-clock.mjs';
import { createMotionSource } from '../src/motion-source.mjs';
import { createStyleClock } from '../src/style-clock.mjs';
import { createBlendSource } from '../src/blend-source.mjs';
import { createBlendEditor } from '../src/blend-editor.mjs';
import { createStyleMixer } from '../src/style-mixer.mjs';
import { createGenreTags } from '../src/genre-tags.mjs';
import { createGenreProfile } from '../src/genre-profile.mjs';
import { createDiscovery } from '../weave/src/discovery.mjs';
import { createFeatures } from '../weave/src/features.mjs';
import { createAnalysis } from '../weave/src/analysis.mjs';
import { createWeave } from '../weave/src/weave.mjs';
import { createTransport } from '../weave/src/transport.mjs';
import { createSurface } from '../weave/src/surface.mjs';
import { createBank } from '../weave/src/bank.mjs';
import { decodeAudio } from '../weave/src/decode.mjs';
import { playTaffeta } from '../weave/src/app.mjs';

import { milkNoiseVolume } from '../src/milk/volumes.mjs';
import { createMilkNoise } from '../src/milk/noise.mjs';
import { makeMilkGraph } from '../src/milk/graph.mjs';
import { makeMilkWarpGL } from '../src/milk/warp-gl.mjs';
import { makeStageAudit } from '../src/milk/audit.mjs';
import { makeStageCadence } from '../src/milk/cadence.mjs';
import { makeMilkScale } from '../src/milk/scale.mjs';
import { compileMilkSIMD } from '../src/milk/simd.mjs';
// Bundle local assets so the entire proof runs over file:// without a server.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readEntityScore } from '../src/entity/score.mjs';
import { sampleSurface } from '../src/choreography/surface.mjs';
import { makeEntityMesh } from '../src/entity/geometry.mjs';
import { detectStructure, arrangeSections } from '../src/choreography/structure.mjs';
import { createMilkCatalogue } from '../src/milk/catalogue.mjs';
import { createMilkSource } from '../src/milk/source.mjs';
import { createMilkCore, milkCore } from '../src/milk/core.mjs';
import { createMilkRuntime } from '../src/milk/runtime.mjs';
import { createMilkEquations } from '../src/milk/equations.mjs';
import { createMilkShaders } from '../src/milk/shaders.mjs';
import { createScoreArchive } from '../src/archive.mjs';
import { createScoreDraft } from '../src/drafts.mjs';
import { createPatchCanvas } from '../src/patch-canvas.mjs';
import { createPatchSource } from '../src/patch-source.mjs';
import { createPatchPorts } from '../src/patch-ports.mjs';
import { createPatchModel } from '../src/patch-model.mjs';
import { createSceneEntities } from '../src/scene-entities.mjs';
import { createSceneCues } from '../src/scene-cues.mjs';
import { createSceneClock } from '../src/scene-clock.mjs';
import { createScenePreview } from '../src/scene-preview.mjs';
import { createSceneEditor } from '../src/scene-editor.mjs';
import { createScoreStudio } from '../src/studio.mjs';
import { createScoreLinker } from '../src/modules.mjs';
import { loadProject } from './project.mjs';
import { makeEngine } from '../src/engine.mjs';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const text = (path) => readFileSync(path, 'utf8');
const encoded = (path) => readFileSync(path).toString('base64');
const track = JSON.parse(text('assets/track.json'));
const wasm = readFileSync('dist/mleko.wasm');
const engine = await makeEngine(wasm, track);
// These are the example entry points. Follow their imports through the
// same loader as the CLI. Keep the unexpanded text once per relative path.
const scores = Object.create(null);
for (const name of [
  'Lacquer',
  'Ice',
  'Swarm',
  'Atlas',
  'Iris',
  'Seed',
  'Veil',
  'Flux',
  'Surge',
  'Ibiza',
  'Midway',
  'Taffeta',
  'Duet',
  'Moire',
  'Prism',
  'Cascade',
  'Relay',
  'Orbit',
  'Continuum',
  'Momentum',
  'Dynamics',
  'Ensemble',
  'Refrain',
  'Variations',
  'Echo',
  'Alloy',
]) {
  const project = loadProject(engine, name + '.mleko');
  const result = engine.compile(project.source, project);
  if (!result.ok) throw Error(name + ' line ' + result.line + ' · ' + result.message);
  scores[name] = project.source;
  for (const [path, code] of Object.entries(project.files)) {
    const key = path.slice(0, -'.mleko'.length);
    if (Object.hasOwn(scores, key) && scores[key] !== code)
      throw Error('Conflicting versions of ' + path + ' while packing');
    scores[key] = code;
  }
}
const inline = (object) => JSON.stringify(object).replaceAll('<', '\\u003c');
const replacements = {
  CSS:
    text('src/style.css') + '\n' + text('src/milk/panel.css') + '\n' + text('src/pearls.css') + '\n' + text('src/takes.css'),
  MILK_PANEL: text('src/milk/panel.html'),
  MILK_EDITOR:
    'const milkExample = ' +
    inline(text('examples/Afterglow.milk')) +
    ';\n' +
    text('src/milk/editor.js'),
  NOTICES: [
    text('LICENSE'),
    text('licenses/blood/LICENSE'),
    text('licenses/blood/UNICODE-LICENSE.txt'),
  ].join('\n'),
  // The library entry points are closed functions. Bundle their
  // source directly so the offline module has no imports or path rewrites.
  LIBRARY: [
    createGenreTags,
    createGenreProfile,
    createStyleMixer,
    createBlendSource,
    createAnchorEditor,
    createBlendEditor,
    createMilkCatalogue,
    createMilkSource,
    createMilkCore,
    'const milkCore = createMilkCore();',
    readEntityScore,
    detectStructure,
    arrangeSections,
    createMilkEquations,
    makeStageCadence,
    makeStageAudit,
    makeMilkGraph,
    makeMilkWarpGL,
    makeMilkScale,
    compileMilkSIMD,
    milkNoiseVolume,
    createMilkNoise,
    createMilkShaders,
    createMilkRuntime,
    createScoreLinker,
    createScoreArchive,
    createScoreDraft,
    createPatchCanvas,
    createPatchSource,
    createPatchPorts,
    createPatchModel,
    createSceneEntities,
    createSceneCues,
    createSceneClock,
    makeEntityMesh,
    sampleSurface,
    text('src/swarm/geometry.js'),
    text('src/dance/machine.js'),
    text('src/choreography/renderer.js'),
    text('src/swarm/renderer.js'),
    'const sceneShaders = ' +
      inline({
        assemblyVertex: text('src/swarm/assembly.vert'),
        assembly: text('src/swarm/assembly.frag'),
        flowVertex: text('src/choreography/flow.vert'),
        flow: text('src/choreography/flow.frag'),
      }) +
      ';',
    createScenePreview,
    createSceneEditor,
    createScoreStudio,
    createMotionEditor,
    createEcho,
    createChroma,
    createCarbonHandoff,createCarbonTonal,createCarbonHarmonic,createCarbonPhrase,createCarbonArrangement,createCarbonCore,createCarbonDeck,createCarbonDrift,createCarbonStretch,createCarbonSplit,createAbsence,
    createVariations,
    createRefrainDetector,
    createRefrainSource,
    createMotionSource,
    createMotionClock,
    readEnsemble,
    createStyleClock,
    makeEngine,
  ].join('\n'),
  ENGINE:
    'const {milkCore,createMilkEquations,createMilkRuntime,makeStageCadence,makeStageAudit,makeMilkGraph,makeMilkWarpGL,makeMilkScale}=window.parent.mleko.lib;',
  INPUT: text('src/input.js'),
  PCM: text('src/pcm.js'),
  STAGE:
    text('src/milk/clock.js') +
    '\n' +
    text('src/milk/paint.js') +
    '\n' +
    text('src/milk/feedback.js') +
    '\n' +
    text('src/milk/parallel.js') +
    '\n' +
    text('src/milk/renderer.js') +
    '\n' +
    text('src/stage.js'),
  MODELS: encoded('assets/objects.bin'),
  SCULPTURE: text('src/sculpture.js'),
  SWARM: [
    makeEntityMesh,
    sampleSurface,
    text('src/choreography/renderer.js'),
    text('src/swarm/geometry.js'),
    text('src/swarm/renderer.js'),
  ].join('\n'),
  MACHINE: text('src/dance/machine.js'),
  THEATRE: text('src/dance/renderer.js'),
  CONCERT: text('src/dance/concert.js'),
  SHADERS: inline({
    vertex: text('src/dance/robot.vert'),
    robot: text('src/dance/robot.frag'),
    field: text('src/dance/field.frag'),
    lens: text('src/dance/lens.frag'),
    flowVertex: text('src/choreography/flow.vert'),
    flow: text('src/choreography/flow.frag'),
    assemblyVertex: text('src/swarm/assembly.vert'),
    assembly: text('src/swarm/assembly.frag'),
  }),
  PLAYER: [createTakeModel, createPortableTakes].join('\n') + '\n' + ['pearls', 'membrane', 'signals', 'player']
    .map((name) => text('src/' + name + '.js'))
    .join('\n'),
  EDITOR: text('src/editor.js'),
  LOGO: text('assets/wordmark.svg'),
  DATA: 'window.parent.mleko.track',
  SCORES: 'window.parent.mleko.scores',
  NOTES: encoded('assets/notes.pcm'),
};
const stage = text('src/index.html').replace(/\{\{([A-Z_]+)\}\}/g, (_, name) => {
  if (!(name in replacements)) throw Error('Missing input ' + name);
  return replacements[name];
});

const components = [
  createFeatures,
  createDiscovery,
  createAnalysis,
  createWeave,
  createBank,
  createTransport,
  createSurface,
  decodeAudio,
];

const body = [
  ...components,
  playTaffeta,
  'const host = window.parent.mleko;',
  'playTaffeta({engine:host.engine, original:host.scores.Taffeta, example:host.music, ' +
    components.map((c) => c.name).join(',') +
    '}).then(view=>host.ready(view,"weave")).catch(host.fail);',
].join('\n');
const weave = text('weave/src/index.html')
  .replace('[[STYLE]]', () => text('weave/src/style.css'))
  .replace('[[LOGO]]', () => replacements.LOGO)
  .replace('[[MODULE]]', () => body);
const inputs = {
  LIBRARY: replacements.LIBRARY,
  APP: text('src/unified.js'),
  MIXER: text('src/style-mixer.html'),
  CSS:
    text('src/style-mixer.css') +
    '\n' +
    text('src/unified.css') +
    '\n' +
    text('src/patch.css') +
    '\n' +
    text('src/scene.css') +
    '\n' +
    text('src/blend.css') +
    '\n' +
    text('src/blend-studio.css') +
    '\n' +
    text('src/anchors.css') +
    '\n' +
    text('src/motion.css'),
  BLENDS: text('src/blend.html'),
  SCENE: text('src/scene.html'),
  SCORES: inline(scores),
  STAGE: inline(stage),
  WEAVE: inline(weave),
  WASM: inline(wasm.toString('base64')),
  TRACK: inline(track),
  SONG: inline(encoded('assets/loop.mp3')),
  LICENSES: text('licenses/blood/THIRD-PARTY-NOTICES.md').replaceAll('--', '- -'),
};
const player = (initial) =>
  text('src/unified.html').replace(/\{\{([A-Z_]+)\}\}/g, (_, name) => {
    if (name === 'START') return inline(initial);
    if (name === 'MOTION_DEMO') return ['Continuum', 'Momentum', 'Dynamics', 'Ensemble','Refrain','Variations','Echo'].includes(initial) ? initial : 'Orbit';
    if (!(name in inputs)) throw Error('Missing input ' + name);
    return inputs[name];
  });
mkdirSync('dist', { recursive: true });
writeFileSync('dist/Mleko.html', player('Moire'));
writeFileSync('dist/Orbit.html', player('Orbit'));
writeFileSync('dist/Continuum.html', player('Continuum'));
writeFileSync('dist/Momentum.html', player('Momentum'));
writeFileSync('dist/Dynamics.html', player('Dynamics'));
writeFileSync('dist/Variations.html', player('Variations'));
writeFileSync('dist/Echo.html', player('Echo'));
writeFileSync('dist/Refrain.html', player('Refrain'));
writeFileSync('dist/Ensemble.html', player('Ensemble'));
writeFileSync('dist/Relay.html', player('Relay'));
writeFileSync('dist/Cascade.html', player('Cascade'));
writeFileSync('dist/Prism.html', player('Prism'));
console.log(
  'Packed',
  Object.keys(scores).length,
  'scores and one',
  wasm.length,
  'byte Blood/WASM module.'
);
