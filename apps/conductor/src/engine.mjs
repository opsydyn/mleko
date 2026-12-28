import {createCarbonSync} from './carbon-sync.mjs';
// Fixed Wasm workspace. Views are refreshed if the compiler grows memory.
// The visual front end adds typed geometry. Blood owns the audio and clock.
import { createCarbonHandoff } from './carbon-handoff.mjs';
import { createCarbonTonal } from './carbon-tonal.mjs';
import { createCarbonHarmonic } from './carbon-harmonic.mjs';
import { createCarbonPhrase } from './carbon-phrase.mjs';
import { createCarbonArrangement } from './carbon-arrangement.mjs';
import { createCarbonCore } from './carbon-core.mjs';
import { createCarbonDrift } from './carbon-drift.mjs';
import { createCarbonSplit } from './carbon-split.mjs';
import { createCarbonStretch } from './carbon-stretch.mjs';
import { createCarbonDeck } from './carbon-deck.mjs';
import { createAbsence } from './absence.mjs';
import { createChroma } from './chroma.mjs';
import { createEcho } from './echo.mjs';
import { createVariations } from './variations.mjs';
import { createRefrainDetector } from './repeats.mjs';
import { readEnsemble } from './ensemble.mjs';
import { createMotionClock } from './motion-clock.mjs';
import { createStyleClock } from './style-clock.mjs';
import { createScoreLinker } from './modules.mjs';
import { readEntityScore } from './entity/score.mjs';
import { detectStructure, arrangeSections } from './choreography/structure.mjs';
import { milkCore } from './milk/core.mjs';
import { createMilkRuntime } from './milk/runtime.mjs';
export async function makeEngine(binary, data, defaults = {}) {
  const { instance, module } = await WebAssembly.instantiate(binary, {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  const maxBytes = 16384;
  const maxPoints = 641 * 145;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const regions = [];
  let heap;
  function reserve(Type, size) {
    const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16) >>> 0;
    if (!ptr) throw Error('Could not reserve Wasm memory');
    const region = { ptr, size, Type, view: null };
    regions.push(region);
    if (heap === wasm.memory.buffer) region.view = new Type(heap, ptr, size);
    else refreshViews();
    return region;
  }
  const input = reserve(Uint8Array, maxBytes);
  const output = reserve(Uint8Array, 512);
  // Compile into a transaction buffer, never the active render slots.
  const partIndex = reserve(Uint32Array, 1025);
  const wire = reserve(Float64Array, 2050);
  const detectAbsence = createAbsence(wasm, reserve, refreshViews);
  const restOutput = reserve(Float64Array, 3);
  const getChroma = createChroma(wasm, reserve, refreshViews);
  const echo = createEcho(wasm, reserve, refreshViews);
  const variations = createVariations(wasm, reserve, refreshViews);
  const styleClock = createStyleClock(wasm, reserve, refreshViews, styleSections);
  const motionClock = createMotionClock(wasm, reserve, refreshViews, styleClock);
  const ensembleInput = reserve(Float64Array, 24), ensembleOutput = reserve(Float64Array, 12);
  const groups = new WeakMap();
  const detectRepeats = createRefrainDetector(wasm, reserve, refreshViews);
  const recallResult = reserve(Float64Array, 3);
  const acoustic = new WeakMap(), noMatches = Object.freeze([]);
  let matches = new WeakMap();
  // Each scan owns its own results. Changing the light or sampler
  // envelope does not invalidate the detected transient sequence.
  function rests(score = current) {
    const features = acoustic.get(structure), r = score?.rest;
    if (!r || !features) return noMatches;
    const cache = features.gaps ??= new Map();
    const key = JSON.stringify([score.grid,r.cycle,r.step,r.history,r.threshold,r.band]);
    if (!cache.has(key)) {
      const result = detectAbsence(features,styleClock.resolve(score).timeline,r);
      if (cache.size >= 6) cache.delete(cache.keys().next().value);
      cache.set(key,result);
    }
    return cache.get(key);
  }
  function restPose(delta, answerAge = -1, score = current) {
    const r = score?.rest;
    if (!r) return null;
    refreshViews();
    if (wasm.mleko_rest_pose(delta,answerAge,r.over,r.tension,r.hold,r.depth,r.release,
          restOutput.ptr,restOutput.size) !== 3) throw RangeError('Invalid Rest clock');
    const [anticipation,gap,ripple] = restOutput.view;
    return {anticipation,gap,ripple};
  }
  function restLevel(time) {
    const frame = acoustic.get(structure);
    if (!frame || !(time >= 0 && time < frame.duration)) return {body:0,low:0,air:0};
    const i = Math.floor(time*100);
    const avg = x => (x[Math.max(0,i-2)]+x[Math.max(0,i-1)]*2+x[i]*3)/6;
    return {body:avg(frame.power),low:avg(frame.low),air:avg(frame.air)};
  }
  // Cache by recording and grid so tweaking a fade doesn't repeat the scan.
  function refrains(score = current) {
    const features = acoustic.get(structure);
    if (!score?.refrain || !features) return noMatches;
    if (matches.has(score)) return matches.get(score);
    const grid = styleClock.resolve(score).timeline;
    const r = score.refrain;
    const key = JSON.stringify([r.span,r.step,r.threshold,r.follow,score.grid]);
    const cache = features.matches;
    if (!cache.has(key)) {
      const measurements = {};
      const detect = r.follow ? echo.detect : detectRepeats;
      const pairs = detect(features,grid,r,measurements);
      const schedule = pairs.map((pair,index) => Object.freeze({
        index, ...pair,
        start:pair.start ?? grid.secondsAt(pair.at),
        end:pair.end ?? grid.secondsAt(pair.at+pair.beats),
        sourceStart:grid.secondsAt(pair.from),sourceEnd:grid.secondsAt(pair.from+pair.beats),
      }));
      if (cache.size >= 8) cache.delete(cache.keys().next().value);
      cache.set(key,{schedule:Object.freeze(schedule),changes:measurements.changes});
    }
    const {schedule,changes} = cache.get(key);
    const result = variations.apply(r.evolve,schedule,changes);
    matches.set(score, result);
    return result;
  }

  function recallAt(seconds, score = current) {
    if (!score?.refrain || !Number.isFinite(seconds)) return null;
    const schedule = refrains(score);
    let lo = 0, hi = schedule.length;
    while (lo < hi) {
      const i = (lo + hi) >>> 1;
      if (schedule[i].start <= seconds) lo = i + 1;
      else hi = i;
    }
    const item = schedule[lo-1];
    if (!item || seconds >= item.end) return null;
    const grid = styleClock.resolve(score).timeline;
    // Express aligned times in source beats so score fades stay musical.
    const onset = item.alignment ? item.from + item.beats : item.at;
    const beat = item.alignment
      ? onset + echo.map(item.alignment.times,seconds,true)
      : Math.max(item.at,grid.beatAt(seconds));
    const {mix,fade} = score.refrain;
    refreshViews();
    if (wasm.mleko_recall_at(beat,item.from,onset,item.beats,mix,fade,
        recallResult.ptr,recallResult.size) !== 3) return null;
    const [sourceBeat,weight,phase] = recallResult.view;
    return { ...item,sourceBeat,sourceTime:grid.secondsAt(sourceBeat),weight,phase };
  }
  let draftTracks = new WeakMap();
  const styleCode = reserve(Float64Array, 604);
  const styleInput = reserve(Float64Array, 4),
    styleOutput = reserve(Float64Array, 4);
  const sectionTypes = ['at', 'buildup', 'drop', 'breakdown'];
  let installedStyle,
    sectionCache = new WeakMap();
  const routes = reserve(Float64Array, 624);
  const audioSignals = reserve(Float64Array, 32);
  // The first four extended observations are effective visual weights.
  // The next four describe the recording independently of the chosen look.
  const metrics = ['pulse', 'bass', 'width', 'brightness'];
  const genres = ['other', 'trance', 'techno', 'metal'];
  const routed = reserve(Float64Array, 41);
  const controls = ['bend', 'twist', 'ripple', 'opacity', 'abstract', 'morph', 'scatter'];
  for (let i = 1; i <= 32; i++) controls.push('q' + i);
  const categories = ['other', 'beat', 'transient', 'widen', 'narrow', 'manual'];
  const plan = reserve(Float64Array, 63);
  const swarmState = reserve(Float64Array, 4);
  // Checked scenes may be auditioned while another score is live. Keep the
  // native records with their immutable draft, never in the render slots.
  const scenePrograms = new WeakMap();
  const scenePlan = reserve(Float64Array, 63);
  const pose = reserve(Float64Array, 36);
  const notes = reserve(Uint32Array, data.events.length * 6);
  const kicks = reserve(Uint32Array, data.kicks.length * 2);
  const taps = reserve(Float64Array, 7 * 6);
  const state = reserve(Float64Array, 28);
  const kernels = reserve(Float32Array, maxPoints * 9);
  const scratch = reserve(Float64Array, 641 * 6);
  const vertices = reserve(Float32Array, maxPoints * 2);
  const pins = reserve(Float32Array, 9 * 2);
  const listen = reserve(Float64Array, 328);
  const cuts = reserve(Uint32Array, 9 * 6);
  const pulse = reserve(Uint32Array, 2);
  // A second listener shares only the short-lived input buffers. Its
  // observations never write the performance clock, cuts or last kick.
  const makeProbe = () => ({
    opening: reserve(Float64Array, 3600),
    listen: reserve(Float64Array, 328),
    pulse: reserve(Uint32Array, 2),
    plan: reserve(Float64Array, 17),
  });
  const probe = makeProbe();
  const left = reserve(Float32Array, 480);
  const right = reserve(Float32Array, 480);
  let liveFrames = 0;
  function refreshViews() {
    if (heap === wasm.memory.buffer) return;
    heap = wasm.memory.buffer;
    for (const r of regions) r.view = new r.Type(heap, r.ptr, r.size);
  }
  refreshViews();
  notes.view.set(data.events.flat());
  kicks.view.set(data.kicks.flat());
  let prepareMilk;
  let current,
    layoutRows,
    layoutColumns,
    structure,
    arrangement,
    unlayeredEvents = [];
  let beatStarts = [];
  function setStructure(map) {
    structure = map;
    styleClock.reset(map);
    matches = new WeakMap();
    draftTracks = new WeakMap();
    sectionCache = new WeakMap();
    unlayeredEvents =
      current?.conduct && !current.swarm?.timeline
        ? (map?.events ?? []).filter((e) => e.confidence >= 0.6)
        : [];
    arrangement = arrangeSections(current?.swarm?.timeline, map);
    const events = arrangement?.events ?? unlayeredEvents;
    beatStarts = [];
    for (const [i, e] of events.entries()) {
      const prior = events[i - 1];
      beatStarts.push(
        (beatStarts[i - 1] ?? 0) +
          ((e.time - (prior?.time ?? 0)) * (prior?.bpm || e.bpm || map?.tempo || 120)) / 60
      );
    }
  }
  const hex = (x) => '#' + x.toString(16).padStart(6, '0');
  function readWeave(values, label, offset, source) {
    if (values[0] !== 2) throw Error('Unsupported Weave ABI');
    const materials = ['iridescent', 'ice', 'ember'];
    const fields = ['sideEnergy', 'midEnergy', 'level'];
    const modes = ['stereo', 'mono', 'side'];
    return {
      ok: true,
      title: label,
      threads: values[1],
      material: materials[values[2]],
      width: fields[values[3]],
      fold: fields[values[4]],
      length: values[5],
      fade: values[6],
      mode: modes[values[7]],
      loop: values[8] === 1,
      hold: modes[values[9]],
      ramp: values[10],
      positions: Array.from(values.subarray(11, 20), (value) => (value < 0 ? null : value)),
      placementStart: offset(values[20]),
      placementEnd: offset(values[21]),
      memory: source.slice(offset(values[22]), offset(values[23])),
      discovery:
        values[24] < 0
          ? null
          : { beats: values[24], transients: values[25], width: values[26] },
      discoveryStart: offset(values[27]),
      discoveryEnd: offset(values[28]),
    };
  }
  const modules = createScoreLinker(wasm, reserve, refreshViews, compileUnit);
  let carbon;
  const carbonCore = () => carbon ??= createCarbonCore(wasm,reserve,refreshViews,
    createCarbonArrangement(wasm,reserve,refreshViews,createCarbonPhrase(wasm,reserve,refreshViews)),
    createCarbonHarmonic(wasm,createCarbonTonal(wasm,reserve,refreshViews)),
    createCarbonHandoff(wasm,reserve,refreshViews));
  // Select a compiler by the first typed declaration, ignoring leading comments.
  // Strings in a Milk archive or in a legacy score cannot switch the language.
  function isCarbon(source) {
    if(typeof source!=='string')return false;
    // Read just the header. Comments can precede a multi-megabyte take.
    const token=/\s+|#[^\n\r]*|"[^"\n\r]*"|\w+|\S/y;
    for(const expect of ['score','"','{','source',null,':','Deck']){
      let match;
      do{match=token.exec(source);}while(match&&/^[\s#]/.test(match[0]));
      if(!match)return false;
      const word=match[0];
      if(expect===null?!/^\w+$/.test(word):expect==='"'?!/^".*"$/.test(word):word!==expect)return false;
    }
    return true;
  }
  function compile(source, options = {}) {
    if(isCarbon(source)){
      const core=carbonCore();
      if(options.preview)return core.check(source);
      const result=core.compile(source);
      if(result.ok)current=result;
      return result;
    }
    return modules.compile(source, { ...defaults, ...options });
  }
  function compileUnit(source, { archiveOnly, images, preview, inspect, project } = {}) {
    const skip = typeof source === 'string' && source.startsWith('\ufeff') ? 1 : 0;
    const diagnostic = (message, at = 0) => {
      const offset = skip + at;
      const lines = (typeof source === 'string' ? source.slice(skip, offset) : '').split(
        /\r\n|\n|\r/
      );
      return {
        ok: false,
        message,
        offset,
        line: lines.length,
        column: [...lines.at(-1)].length + 1,
      };
    };
    if (typeof source !== 'string') return diagnostic('Expected score text');
    // Milk archives and scene templates retain their host source maps.
    // Every lowered program goes through the same Blood compiler exactly once.
    let doc, milkRuntime;
    try {
      doc = milkCore.readScore(source.slice(skip));
    } catch (error) {
      return diagnostic(error.message, error.offset ?? 0);
    }
    if (encoder.encode(doc.code).length > maxBytes)
      return diagnostic('Native score exceeds 16 KiB');
    const visual = readEntityScore(doc.code, doc.preset, milkCore.catalogue, doc.start);
    if (visual.message) return diagnostic(visual.message, doc.address(visual.offset));
    // Validate every projected track before installing the primary program.
    // The actor scan ran over all blocks, giving every track the same IDs.
    const extra = [];
    let mainCode = visual.code;
    if (/\bvoice\b/.test(visual.code)) {
      let group;
      try {
        group = readEnsemble(visual.code);
      } catch (e) {
        return diagnostic(e.message, doc.address(visual.address(e.offset ?? 0)));
      }
      if (group.voices.length && inspect)
        return diagnostic('Declare ensemble voices in the project entry',
          doc.address(visual.address(group.voices[0].start)));
      for (const track of group.voices) {
        const {code,address} = group.project(track);
        const program = encoder.encode(code);
        if (program.length > maxBytes) return diagnostic('Voice exceeds 16 KiB');
        refreshViews();
        input.view.set(program);
        wire.view.fill(0);
        const issue = wasm.mleko_compile(input.ptr, program.length, wire.ptr, wire.size,
          output.ptr, output.size);
        refreshViews();
        if (issue) {
          const message = decoder.decode(output.view.subarray(0, output.view.indexOf(0)));
          const pos = address(decoder.decode(program.subarray(0, issue - 1)).length);
          const prefix = pos >= track.start && pos < track.end ? track.name + ' · ' : '';
          return diagnostic(prefix + message, doc.address(visual.address(pos)));
        }
        const {name,x,y,size,coupling} = track;
        extra.push({voice:Object.freeze({name,x,y,size,coupling}), wire:wire.view.slice()});
      }
      if (extra.length) mainCode = group.project(group.primary).code;
    }
    const bytes = encoder.encode(mainCode);
    if (bytes.length > maxBytes) return diagnostic('Score exceeds 16 KiB');
    const address = (at) =>
      doc.address(visual.address(decoder.decode(bytes.subarray(0, at)).length));
    refreshViews();
    input.view.set(bytes);
    wire.view.fill(0);
    const error = (inspect ? wasm.mleko_inspect : wasm.mleko_compile)(
      input.ptr,
      bytes.length,
      wire.ptr,
      wire.size,
      output.ptr,
      output.size,
      ...(inspect ? [partIndex.ptr, partIndex.size] : [])
    );
    refreshViews();
    const text = decoder.decode(output.view.subarray(0, output.view.indexOf(0)));
    if (error) {
      const message =
        text === 'Choose robot, butterfly or prism'
          ? 'Choose robot, butterfly, prism or a previously declared entity'
          : text;
      return diagnostic(message, address(error - 1));
    }

    if (inspect) {
      // The scene front end synthesizes extra bindings at the final brace.
      // Use statement starts, excluding these temporary implementation details.
      const rows = partIndex.view;
      for (let i = 0; i < rows[0]; i++) {
        const pos = decoder.decode(bytes.subarray(0, rows[1 + 2 * i])).length;
        const group = rows[2 + 2 * i];
        const at = skip + (group === 13 ? doc.start : doc.address(visual.address(pos, true)));
        inspect.push({ at, group });
      }
    }
    const [abi, flags, start, split] = wire.view;
    const linked = abi === 4 && (flags === 5 || flags === 7);
    if ((!linked && !(abi === 3 && [1, 2, 3].includes(flags))) || start !== 4 || split !== 67)
      throw Error('Unsupported Blood score ABI');
    const kind = ['', 'stage', 'weave', 'hybrid'][flags & 3];
    const record = { ok: true, kind, title: text };
    motionClock.compile(record, wire.view, visual.actorNames);
    if (wire.view[2037]) {
      const [cycle,step,history,threshold,index,over,tension,hold,depth,length,gain,release] =
        wire.view.subarray(2038,2050);
      const band = ['all','kick','snare','accent'][index];
      record.rest = Object.freeze({cycle,step,history,threshold,band,over,tension,hold,depth,length,gain,release});
    }
    if (wire.view[1969]) {
      const [span,step,threshold,mix,fade,mode,gain] = wire.view.subarray(1969);
      record.refrain = Object.freeze({
        span,step,threshold,mix,fade,gestures: mode ? 'recorded' : 'off',gain,
        ...variations.compile(wire.view),
      });
    }
    if (project) record.imports = project.imports;
    styleClock.compile(record, wire.view);
    if (linked) {
      const ext = wire.view.subarray(96, 720);
      if (ext[0] !== 1) throw Error('Unsupported signal program');
      const targets = controls.filter((_, i) => ext[6 + i] !== 0);
      const conflict = visual.conduct?.outputs.find((out) => targets.includes(out.target));
      if (conflict)
        return diagnostic(
          'A bind and conduct both write ' + conflict.target,
          doc.address(conflict.at)
        );
      // Check opcode boundaries so a numeric literal cannot enable the tag UI.
      let usesGenre = false,
        usesAudio = false;
      for (let i = 48; i < 48 + 3 * ext[1]; i += 3) {
        if (ext[i] !== 1) continue;
        if (ext[i + 1] >= 20 && ext[i + 1] < 24) usesGenre = true;
        if (ext[i + 1] >= 24 && ext[i + 1] < 28) usesAudio = true;
      }
      record.routes = Object.freeze({
        ...(usesGenre ? { genre: true } : {}),
        ...(usesAudio ? { audio: true } : {}),
        targets: Object.freeze(targets),
        operations: ext[1],
        morphTarget: ext[11] ? ext[2] : null,
        scatterTarget: ext[12] ? ext[3] : null,
        release: ext[4],
        pearls: !!ext[5],
      });
    }
    if (flags & 2 || record.routes?.pearls) {
      const weave = readWeave(
        wire.view.subarray(split),
        text,
        (at) => skip + address(at),
        source
      );
      if (project) project.mapWeave(weave);
      Object.freeze(weave.positions);
      if (weave.discovery) Object.freeze(weave.discovery);
      if (flags & 2) record.weave = Object.freeze(weave);
      else {
        const { length, fade, discovery, positions, memory } = weave;
        record.analysis = Object.freeze({ length, fade, discovery, positions, memory });
      }
    }
    if (!(flags & 1) && (doc.preset || visual.timeline || visual.conduct))
      return diagnostic(
        'Milk and choreography require a Surface and stage handlers',
        doc.start ?? 0
      );
    if (flags & 1) {
      const stage = wire.view.slice(start, split);
      const [
        version,
        paper,
        ground,
        accent,
        rows,
        pressure,
        tail,
        interval,
        repeats,
        decay,
        pan,
        gain,
        ripple,
        sensitivity,
        length,
        object,
        shatter,
        cast,
        feedback,
        phrase,
        formCount,
        every,
        scatter,
      ] = stage;
      const forms = Array.from({ length: formCount }, (_, i) => {
        const [shape, actor, color, motion, count] = stage.subarray(23 + i * 5, 28 + i * 5);
        const item = visual.sequence[i];
        const form = { shape, actor, ink: hex(color), motion, count };
        if ((actor === 3) !== Boolean(item?.model)) throw Error('Missing entity template');
        if (item?.model) form.model = item.model;
        if (item?.solo) {
          form.solo = true;
          form.count = 1;
          form.shape = null;
        }
        return Object.freeze(form);
      });
      if (version !== 1) throw Error('Unsupported instrument ABI');
      if (doc.preset && !archiveOnly) {
        try {
          prepareMilk ??= createMilkRuntime(wasm, reserve, milkCore.catalogue);
          const runtime = prepareMilk(doc.preset, images, preview);
          milkRuntime = preview
            ? undefined
            : !visual.conduct
              ? runtime
              : Object.freeze({
                  ...runtime,
                  controls: driveMilk,
                  step(input = {}) {
                    const drive = input.drive ?? driveMilk(input.time ?? 0, input).values;
                    return runtime.step({ ...input, drive });
                  },
                });
        } catch (error) {
          return diagnostic(error.message, error.offset ?? doc.start);
        }
      }
      Object.assign(record, {
        ...(doc.preset ? { milk: doc.preset, milkRuntime } : {}),
        ...(visual.conduct
          ? {
              conduct: visual.conduct,
              milkLayer: visual.conduct.layer,
              milkLayerOpacity: visual.conduct.opacity,
              milkLayerScale: visual.conduct.scale,
            }
          : {}),
        paper: hex(paper),
        ground: hex(ground),
        accent: hex(accent),
        rows,
        pressure,
        tail,
        interval,
        repeats,
        decay,
        pan,
        gain,
        ripple,
        sensitivity,
        length,
        object,
        shatter,
        cast,
        feedback,
        phrase,
        swarm: formCount
          ? Object.freeze({
              forms: Object.freeze(forms),
              every,
              scatter,
              ...(visual.timeline ? { timeline: visual.timeline } : {}),
            })
          : null,
      });
      if (visual.timeline) scenePrograms.set(record.swarm, stage);
      if (!preview) plan.view.set(stage);
    }
    if (!preview && !(flags & 1)) plan.view.fill(0);
    if (extra.length) {
      record.voices = Object.freeze(extra.map(({voice,wire}) => {
        const clone = { ...record, voice };
        delete clone.dynamics;
        motionClock.compile(clone, wire, visual.actorNames);
        styleClock.compile(clone, wire);
        return Object.freeze(clone);
      }));
      const tracks = [record,...record.voices];
      for (const track of tracks) groups.set(track, tracks);
    }
    const result = Object.freeze(record);
    if (!preview) {
      if (linked) routes.view.set(wire.view.subarray(96, 720));
      current = result;
      setStructure(structure);
    }
    return result;
  }
  // The host feeds only decoded frames that have passed the playhead.
  // A new file resets every input state. A seek may retain the held slots.
  function beginInput(frames, keep = false) {
    refreshViews();
    if (!Number.isInteger(frames) || frames < 0 || frames > 0xffffffff)
      throw Error('Invalid audio length');
    const same = keep && frames === liveFrames && frames > 0;
    const count = same ? listen.view[4] : 0;
    const latest = same ? listen.view[5] : 0;
    liveFrames = frames;
    listen.view.fill(0);
    listen.view[4] = count;
    listen.view[5] = latest;
    if (!same) cuts.view.fill(0);
    pulse.view.fill(0);
  }
  function analyse(l, r, at, hold = false) {
    if (!current?.rows) throw Error('No active stage');
    if (
      l.length > 480 ||
      l.length !== r.length ||
      !Number.isInteger(at) ||
      at < 0 ||
      at + l.length > liveFrames
    )
      throw Error('Invalid audio hop');
    return listenHop(l, r, at, liveFrames, hold, plan, listen, pulse);
  }
  function listenHop(l, r, at, frames, hold, settings, listener, hit) {
    refreshViews();
    left.view.set(l);
    right.view.set(r);
    if (
      !wasm.mleko_analyse(
        settings.ptr,
        settings.size,
        left.ptr,
        l.length,
        right.ptr,
        r.length,
        at,
        frames,
        Number(hold),
        listener.ptr,
        listener.size,
        cuts.ptr,
        cuts.size,
        hit.ptr,
        hit.size
      )
    )
      throw Error('Audio analysis failed');
    return listener.view;
  }
  const deckProbes = [], deckAdapters = [], stretchFactories=[];
  const splitters=[];
  async function splitDeck(i,buffer,progress=()=>true,options={}){
    if(i!==0 && i!==1)throw RangeError('Choose deck A or B');
    const split=splitters[i]??=createCarbonSplit(wasm,reserve,refreshViews);
    const result=await split(buffer,n=>progress(n*.94),options);
    if(!result)return;
    // 100 Hz pre-fader envelopes on source time. Meter the actual
    // separated samples, so a seek or pitch glide needs no warm-up.
    const frames=Math.ceil(buffer.length/480);
    const levels=result.levels??new Float32Array(frames*4);
    const window=64*480; // ~640 ms at a time for the complementary role.
    let deadline=performance.now()+10;
    if(!result.levels)for(let role=0;role<4;role++){
      const part=result.parts[role];
      const left=part.readResidual?new Float32Array(window):part.left;
      const right=part.readResidual?(buffer.numberOfChannels===1?left:new Float32Array(window)):part.right;
      let env=0;
      for(let j=0;j<frames;j++){
        const start=j*480, size=Math.min(buffer.length-start,480);
        const offset=part.readResidual?start%window:start;
        if(part.readResidual && !offset){
          part.readResidual(0,start,left);
          if(left!==right)part.readResidual(1,start,right);
        }
        let power=0;
        for(let p=offset;p<offset+size;p++)power+=left[p]*left[p]+right[p]*right[p];
        const rms=Math.sqrt(power/(2*size));
        const v=Math.min(1,2.3*Math.sqrt(Math.max(0,rms-.0001)));
        env=Math.max(v,env*(role===1 ? .82 : .92));
        levels[j*4+role]=env;
        if(j%64===63 && performance.now()>=deadline){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(progress(.94+.015*(role+j/frames))===false)return;
          deadline=performance.now()+10;
        }
      }
    }
    if(progress(1)===false)return;
    return {parts:result.parts,levels,get pcmBytes(){return result.pcmBytes;},
      streamed:!!result.streamed,warm:result.warm,indexBytes:result.indexBytes??0,
      get cacheInfo(){return result.cacheInfo;},
      get memory(){
        const sourceBytes=buffer.pcmBytes??buffer.length*Math.min(buffer.numberOfChannels,2)*4;
        const stemBytes=result.pcmBytes+(result.indexBytes??0),envelopeBytes=levels.byteLength;
        return {sourceBytes,stemBytes,envelopeBytes,totalBytes:sourceBytes+stemBytes+envelopeBytes};
      },at(time){
      const t=time*100,n=Math.floor(t),u=t-n;
      if(!Number.isFinite(t)||t<0||n>=frames)return [0,0,0,0];
      const b=Math.min(frames-1,n+1);
      return [0,1,2,3].map(k=>levels[4*n+k]*(1-u)+levels[4*b+k]*u);
    }};
  }
  function stretchDeck(i,buffer){
    if(i!==0 && i!==1)throw RangeError('Choose deck A or B');
    const make=stretchFactories[i] ??= createCarbonStretch(wasm,reserve,refreshViews);
    return make(buffer);
  }
  function scanDeck(i, buffer, progress = () => true) {
    if(i!==0 && i!==1) throw RangeError('Choose deck A or B');
    const listener = deckProbes[i] ??= makeProbe();
    const adapter = deckAdapters[i] ??= createCarbonDeck(wasm,reserve,refreshViews,createStyleClock,createCarbonDrift(wasm,reserve,refreshViews),carbonCore().arrangement,i,carbonCore().harmonic);
    return scanHops(buffer,progress,listener,adapter);
  }
  function scan(buffer, progress = () => true) {
    return scanHops(buffer,progress,probe);
  }
  async function scanHops(buffer,progress,probe,deck) {
    refreshViews();
    if (!buffer.length || buffer.sampleRate !== 48000) throw Error('Expected 48 kHz PCM');
    const ticket = probe.ticket = (probe.ticket || 0) + 1;
    const l = buffer.getChannelData(0);
    const r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
    const n = Math.ceil(buffer.length / 480);
    const power = new Float32Array(n),
      low = new Float32Array(n),
      air = new Float32Array(n),
      bpm = new Float32Array(n),
      hits = new Uint8Array(n),
      offsets = deck ? new Uint16Array(n) : null,
      edges = deck ? new Uint16Array(n) : null;
    // The edge envelope needs 60 ms of history before a comparison.
    let nextEdge = 6;
    // Hold disables writes to the pad bank. Fix the listening sensitivity so
    // the map is independent of the score open at import time.
    probe.plan.view[0] = 1;
    probe.plan.view[13] = 1;
    probe.listen.view.fill(0);
    let deadline = performance.now() + 10;
    for (let i = 0; i < n; i++) {
      if (!(i % 128) && performance.now() > deadline) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (ticket !== probe.ticket || !progress((deck ? .75 : 1)*i/n)) return null;
        deadline = performance.now() + 10;
      }
      const at = i * 480;
      if(buffer.prefetch&&i%100===0){
        await buffer.prefetch(at,48000);
        if(ticket!==probe.ticket)return null;
        refreshViews();
      }
      const s = listenHop(
        l.subarray(at, at + 480),
        r.subarray(at, at + 480),
        at,
        buffer.length,
        true,
        probe.plan,
        probe.listen,
        probe.pulse
      );
      // engine/listen.blood stores RMS values before its live envelopes.
      power[i] = s[16];
      low[i] = s[17];
      air[i] = s[18];
      bpm[i] = s[0];
      hits[i] = Number(s[10] === at + 1);
      if (deck && i >= nextEdge) {
        const size = Math.min(480, buffer.length - at);
        edges[i] = wasm.mleko_carbon_edge(left.ptr, size, right.ptr, size, power[i-1], s[18], s[21]);
        if (edges[i]) nextEdge = i + 12;
      }
      if (deck && hits[i]) {
        // The listener stores its latest onset with 144 frames of pre-roll.
        // Refine only this hop, while both channels are still in Wasm.
        const first = s[32] > 0 ? s[32] + 144 - at : 0;
        const size = Math.min(480, buffer.length - at);
        offsets[i] = wasm.mleko_carbon_attack(
          left.ptr, size, right.ptr, size, power[i - 1] ?? 0, first
        );
      }
    }
    const map = detectStructure(power, low, air, bpm, hits, (start, end, first, next) => {
      refreshViews();
      const out = probe.opening;
      let j = 0;
      for (let i = start; i < end; i++) {
        out.view[j++] = power[i];
        out.view[j++] = low[i];
        out.view[j++] = air[i];
      }
      return wasm.mleko_confirm_grid(out.ptr, j, first, next) === 1;
    });
    if(deck){
      // Keep the same FFT guards across blocks, and let the other deck
      // replenish audio during a long scan or a replacement file drop.
      const duration=buffer.length/48000;
      const fingerprint=new Float32Array(Math.ceil(buffer.length*20/48000)*12);
      const group=buffer.prefetch?2:12;
      for(let second=0;second<duration;second+=group){
        if(buffer.prefetch){
          await buffer.prefetch(second*48000-5000,48000*group+10000);
          if(ticket!==probe.ticket)return null;
        }
        if(performance.now()>deadline){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(ticket!==probe.ticket || !progress(.75+.25*second/duration))return null;
          deadline=performance.now()+10;
        }
        fingerprint.set(getChroma(l,r,48000,second,group),second*240);
      }
      const keys=carbonCore().harmonic.detect(fingerprint,duration);
      return deck(map,power,low,air,hits,duration,offsets,keys,edges);
    }
    // A user can opt into Follow after dropping a file. Retain only the
    // compact 20 Hz pitch fingerprint alongside the existing measurements.
    const chroma = getChroma(l, r, 48000);
    acoustic.set(map, {power,low,air,chroma,duration:buffer.length/48000,matches:new Map()});
    return map;
  }
  function frame(sample) {
    if (!current?.rows) throw Error('No active stage');
    refreshViews();
    const n = liveFrames ? cuts : notes;
    const k = liveFrames ? pulse : kicks;
    if (
      !wasm.mleko_frame(
        plan.ptr,
        plan.size,
        n.ptr,
        n.size,
        k.ptr,
        k.size,
        sample,
        liveFrames || data.frames,
        state.ptr,
        state.size
      )
    )
      throw Error('Invalid note timeline');
    return state.view.subarray(0, 24);
  }
  // The host only supplies observations and event ages. Blood owns the
  // envelopes, arithmetic, reuse of intermediate signals and target bounds.
  function modulate(
    time,
    field,
    points = [],
    manualKey = 0,
    manualAge = -1,
    genre = 'other',
    audio = null
  ) {
    if (!current?.routes) return null;
    if (
      !Number.isFinite(time) ||
      time < 0 ||
      !Number.isInteger(manualKey) ||
      manualKey < 0 ||
      manualKey > 9
    )
      throw Error('Invalid signal clock or key');
    refreshViews();
    const src = audioSignals.view;
    src.fill(0);
    if (typeof genre === 'string') {
      const index = genres.indexOf(genre);
      if (index < 0) throw new RangeError('Unknown genre profile');
      src[24 + index] = 1;
    } else {
      for (let i = 0; i < 4; i++) {
        const weight = genre?.[genres[i]];
        if (!Number.isFinite(weight)) throw new RangeError('Invalid genre weight');
        src[24 + i] = weight;
      }
    }
    let primary = 0;
    for (let i = 0; i < 4; i++) {
      if (src[24 + i] > src[24 + primary]) primary = i;
      const observation = audio == null ? 0 : audio[metrics[i]];
      if (!Number.isFinite(observation)) throw new RangeError('Invalid audio observation');
      src[28 + i] = observation;
    }
    src[0] = field.sideEnergy;
    src[1] = field.midEnergy;
    src[2] = field.level;
    src[3] = field.correlation;
    for (let i = 0; i < 9; i++) src[4 + 2 * i] = -1;
    if (current.routes.pearls) {
      for (const point of points) {
        if (!Number.isInteger(point.key) || point.key < 1 || point.key > 9)
          throw Error('Invalid pearl key');
        const i = 4 + 2 * (point.key - 1);
        src[i] = time - point.time;
        src[i + 1] = Math.max(0, categories.indexOf(point.kind));
      }
      src[22] = manualAge;
      src[23] = manualKey;
    }
    if (
      wasm.mleko_modulate(
        routes.ptr,
        routes.size,
        audioSignals.ptr,
        audioSignals.size,
        routed.ptr,
        routed.size
      ) !== 41
    )
      throw Error('Invalid signal input');
    const out = routed.view;
    const frame = {
      ...(current.routes.genre
        ? {
            genre: genres[primary],
            weights: { other: src[24], trance: src[25], techno: src[26], metal: src[27] },
          }
        : {}),
      ...(current.routes.audio
        ? {
            audio: { pulse: src[28], bass: src[29], width: src[30], brightness: src[31] },
          }
        : {}),
      sideEnergy: src[0],
      midEnergy: src[1],
      level: src[2],
      correlation: src[3],
      pulse: out[39],
      key: out[40],
      bend: out[0],
      twist: out[1],
      ripple: out[2],
      opacity: out[3],
      abstract: out[4],
      morph: out[5],
      scatter: out[6],
      milk: {},
    };
    for (let i = 7; i < 39; i++) if (routes.view[6 + i]) frame.milk[controls[i]] = out[i];
    return frame;
  }
  function mesh(columns, modulation = null, snapshot = null) {
    if (!current?.rows) throw Error('No active stage');
    refreshViews();
    const points = (current.rows + 1) * (columns + 1);
    if (columns !== layoutColumns || current.rows !== layoutRows) {
      if (
        !Number.isInteger(columns) ||
        columns < 2 ||
        columns > 640 ||
        wasm.mleko_layout(plan.ptr, plan.size, columns, kernels.ptr, kernels.size) !== points
      )
        throw Error('Invalid surface dimensions');
      layoutColumns = columns;
      layoutRows = current.rows;
    }
    if (snapshot) state.view.set(snapshot.subarray(0, 24), 0);
    if (modulation) {
      state.view[24] = modulation.bend;
      state.view[25] = modulation.twist;
      state.view[26] = modulation.ripple;
      state.view[27] = modulation.key;
    }
    const n = wasm.mleko_mesh(
      plan.ptr,
      plan.size,
      columns,
      kernels.ptr,
      kernels.size,
      state.ptr,
      modulation ? 28 : 24,
      scratch.ptr,
      scratch.size,
      vertices.ptr,
      vertices.size,
      pins.ptr,
      pins.size
    );
    if (n !== points) throw Error('Invalid surface dimensions');
    return vertices.view.subarray(0, points * 2);
  }
  function pluck(key, sample, dub = current?.decay) {
    if (!current?.rows) return [];
    refreshViews();
    const n = liveFrames ? cuts : notes;
    const count = wasm.mleko_pluck(
      plan.ptr,
      plan.size,
      n.ptr,
      n.size,
      key,
      sample,
      liveFrames ? listen.view[0] || 120 : data.bpm,
      dub,
      taps.ptr,
      taps.size
    );
    const rows = [];
    for (let i = 0; i < count; i++) {
      const [delay, gain, pan, energy, offset, size] = taps.view.subarray(i * 6, i * 6 + 6);
      rows.push({ delay, gain, pan, energy, offset, size });
    }
    return rows;
  }
  // Resolve from absolute time on every draw. The audio map and cue table
  // are shared with the entity layer, including after seeks and track swaps.
  function musicClock(time) {
    if (!Number.isFinite(time) || time < 0) throw Error('Invalid conduct time');
    const events = arrangement?.events ?? unlayeredEvents;
    let lo = 0,
      hi = events.length;
    while (lo < hi) {
      const i = (lo + hi) >>> 1;
      if (events[i].time <= time) lo = i + 1;
      else hi = i;
    }
    const section = events[lo - 1];
    const kind = section?.kind ?? 'intro';
    if (current?.motion) {
      const grid = styleClock.resolve(current).timeline;
      return {
        events,
        lo,
        section,
        kind,
        tempo: grid.tempoAt(time),
        beat: Math.max(0, grid.beatAt(time)),
      };
    }
    const tempo = section?.bpm || events[0]?.bpm || structure?.tempo || 120;
    const beat = (beatStarts[lo - 1] ?? 0) + ((time - (section?.time ?? 0)) * tempo) / 60;
    return { events, lo, section, kind, tempo, beat };
  }
  // Styles can react even if no 3D actor has a cue for the section. Share the
  // detector and sensitivity, but do not filter events by the actor's script.
  function styleSections(score = current) {
    if (!score) return [];
    if (!sectionCache.has(score)) {
      const threshold = Math.min(0.96, 0.6 / (score.swarm?.timeline?.sensitivity || 1));
      const events = (structure?.events ?? []).filter(
        (e) => e.confidence >= threshold && sectionTypes.indexOf(e.kind) > 0
      );
      sectionCache.set(
        score,
        Object.freeze(
          events
            .map((e, i) =>
              Object.freeze({
                ...e,
                bpm: e.bpm || events[0]?.bpm || structure?.tempo || 120,
                end: events[i + 1]?.time ?? structure.duration,
              })
            )
            .filter((e) => e.end > e.time)
        )
      );
    }
    return sectionCache.get(score);
  }
  function blendAt(time, weights, score = current) {
    if (!score?.styles) return weights;
    const recall = recallAt(time,score);
    if (!recall?.weight) return styleAt(time,weights,score);
    const source = styleAt(recall.sourceTime,weights,score);
    if (recall.weight === 1) return source;
    const live = {...styleAt(time,weights,score)};
    for (const k of genres) live[k] += (source[k]-live[k])*recall.weight;
    return live;
  }
  function styleAt(time, weights, score) {
    const { program, timeline } = styleClock.resolve(score);
    if (!program) return weights;
    const events = styleSections(score);
    let lo = 0,
      hi = events.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (time >= events[mid].time) lo = mid + 1;
      else hi = mid;
    }
    const e = events[lo - 1],
      live = e && time < e.end;
    refreshViews();
    if (installedStyle !== program) {
      styleCode.view.set(program);
      installedStyle = program;
    }
    styleInput.view.set([weights.other, weights.trance, weights.techno, weights.metal]);
    let elapsed = 0,
      duration = 0;
    if (live) {
      if (timeline.adaptive) {
        const start = timeline.beatAt(e.time);
        duration = timeline.beatAt(e.end) - start;
        elapsed = Math.min(duration, Math.max(0, timeline.beatAt(time) - start));
      } else {
        elapsed = ((time - e.time) * e.bpm) / 60;
        duration = ((e.end - e.time) * e.bpm) / 60;
      }
    }
    const written = wasm.mleko_style_at(
      styleCode.ptr,
      program.length,
      time,
      live ? sectionTypes.indexOf(e.kind) : 0,
      elapsed,
      duration,
      styleInput.ptr,
      4,
      styleOutput.ptr,
      4
    );
    if (written !== 4) throw Error('Invalid style mix or clock');
    const [other, trance, techno, metal] = styleOutput.view;
    return { other, trance, techno, metal };
  }
  // Keep the conductor on the same dissolve as the 3D surfaces. Section,
  // transport and user controls still belong to the current performance.
  function cueControls({cue, phase, flight}) {
    return { ...cue.controls, abstract:cue.abstract, morph:phase, flight,
      explode:Number(cue.kind === 'explode'),
      reassemble:Number(cue.kind === 'reassemble'), cuePhase:cue.progress };
  }
  function driveMilk(time, signals = {}) {
    const { events, lo, section, kind, tempo, beat } = musicClock(time);
    const elapsed = section ? time - section.time : 0;
    const until = events[lo]?.time ?? structure?.duration ?? 0;
    const sectionPhase = section
      ? Math.min(1, elapsed / Math.max(0.01, until - section.time))
      : 0;
    const music = {
      time,
      beat,
      tempo,
      kick: 0,
      bass: 0,
      air: 0,
      touch: 0,
      pan: 0,
      sectionBeat: (elapsed * tempo) / 60,
      sectionPhase,
      strength: section?.confidence ?? 0,
      buildup: Number(kind === 'buildup'),
      drop: Number(kind === 'drop'),
      breakdown: Number(kind === 'breakdown'),
      abstract: 0,
      morph: 0,
      explode: 0,
      reassemble: 0,
      flight: 0,
      cuePhase: 0,
    };
    for (const key of ['kick', 'bass', 'air', 'touch', 'pan']) {
      if (Number.isFinite(signals?.[key])) music[key] = signals[key];
    }
    if (arrangement) {
      const input = { ...music, modulation: signals?.modulation };
      if (current.motion && section) {
        const grid = styleClock.resolve(current).timeline;
        music.sectionBeat = grid.beatAt(time) - grid.beatAt(section.time);
      }
      const layout = current.motion
        ? motionAt(time, current, input)
        : cueAt(beat, arrangement, input);
      if (layout.replay?.present) {
        const a = cueControls(layout.replay.present);
        const b = cueControls(layout.replay.memory);
        for (const k of Object.keys(a)) music[k] = a[k] + (b[k]-a[k])*layout.recall.weight;
      } else Object.assign(music, cueControls(layout));
      music.abstract = signals?.manualAbstract ?? music.abstract;
    } else {
      const frame = time * 10,
        i = Math.floor(frame),
        e = structure?.energy;
      const a = e?.[i] ?? 0;
      music.energy = a + ((e?.[i + 1] ?? a) - a) * (frame - i);
      music.tension = section?.end
        ? Math.max(
            0,
            Math.min(
              1,
              elapsed / Math.max(0.01, section.end - section.time),
              1 - ((time - section.end) * tempo) / 60
            )
          )
        : 0;
    }
    const values = current.conduct.values(music, kind);
    if (current.routes && signals?.modulation) Object.assign(values, signals.modulation.milk);
    return { kind, music, values };
  }
  // Choose the cue by absolute transport position. Blood still clamps the
  // transition and supplies the same continuous flight envelope as Swarm.
  function cueAt(beat, track, signals, score = current, native = plan) {
    const { cues, length, loop, folds } = track;
    const at = track.events
      ? (signals.time ?? 0)
      : loop
        ? beat % length
        : Math.min(length, beat);
    if (!Number.isFinite(at) || at < 0) throw Error('Invalid section clock');
    let index = 0,
      end = cues.length;
    while (index + 1 < end) {
      const mid = (index + end) >>> 1;
      if (cues[mid].start <= at) index = mid;
      else end = mid;
    }
    const cue = cues[index];
    const { kind, from, to, over, flock, twist } = cue;
    const t = Math.max(0, Math.min(1, (at - cue.start) / over));
    const { forms } = score.swarm;
    const flipped = kind === 'reassemble';
    const base = flipped ? to : from;
    if (
      wasm.mleko_swarm(
        native.ptr,
        native.size,
        0,
        base,
        t,
        swarmState.ptr,
        swarmState.size
      ) !== 4
    )
      throw Error('Invalid choreography clock');
    const [id, , progress, arc] = swarmState.view;
    const q = progress * progress * (3 - 2 * progress);
    const flight = flipped
      ? 1 - q
      : kind === 'explode'
        ? 1 - (1 - progress) ** 3
        : flock
          ? 1
          : 0;
    const { section, rise } = cue;
    const energy = track.energy;
    const frame = at * 10,
      i = Math.floor(frame);
    const a = energy?.[i] ?? 0,
      b = energy?.[i + 1] ?? a;
    const controls = {
      energy: a + (b - a) * (frame - i),
      strength: section?.confidence ?? 0,
      tension: rise
        ? Math.max(
            0,
            Math.min(
              (at - rise.time) / (rise.end - rise.time),
              1,
              1 - ((at - rise.end) * rise.bpm) / 60
            )
          )
        : 0,
    };
    const input = {
      time: 0,
      kick: 0,
      bass: 0,
      air: 0,
      touch: 0,
      pan: 0,
      ...signals,
      ...controls,
      beat,
      flight,
    };
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const amount = (1 - q) * clamp(cue.before(input)) + q * clamp(cue.after(input));
    const layout = {
      index: id,
      next: to,
      source: forms[id],
      target: forms[to],
      phase: kind === 'morph' ? q : 0,
      flight,
      cue: {
        section,
        controls,
        index,
        kind,
        progress,
        at,
        over,
        abstract: amount,
        folds,
        twist,
        arc: kind === 'morph' ? arc : 0,
        member: flock ? forms[flock.member] : null,
        count: flock?.count ?? 0,
        spread: flock?.spread ?? 1,
      },
    };
    const m = signals.modulation;
    const program = score.routes;
    if (!m || !program) return layout;
    // Envelopes add to the original score and decay back to its exact
    // pose. Never swap targets halfway through a scripted morph.
    const extra = clamp(m.abstract);
    layout.cue.abstract += (1 - layout.cue.abstract) * extra;
    if (m.morph > 0 && program.morphTarget !== null) {
      const dest = program.morphTarget;
      if (kind === 'morph' && to === dest) {
        layout.phase += (1 - layout.phase) * clamp(m.morph);
        layout.cue.arc = 2 * Math.sqrt(layout.phase * (1 - layout.phase));
      } else if (kind !== 'morph' && id !== dest) {
        layout.next = dest;
        layout.target = forms[dest];
        layout.phase = clamp(m.morph);
        layout.cue.arc = 2 * Math.sqrt(layout.phase * (1 - layout.phase));
        layout.cue.kind = 'morph';
        layout.cue.twist = 0.28;
      }
    }
    if (m.scatter > 0 && program.scatterTarget !== null) {
      if (!layout.cue.member) {
        layout.cue.member = forms[program.scatterTarget];
        layout.cue.count = 96;
        layout.cue.spread = 1.14;
      }
      layout.flight += (1 - layout.flight) * clamp(m.scatter);
    }
    return layout;
  }
  // Sample an applied or checked draft without swapping the live render plan.
  // The scene preview, the Stage renderer and Milk's conductor call this path.
  function motionAt(seconds, score = current, signals = {}) {
    const recall = recallAt(seconds,score);
    if (!recall?.weight) return rawAt(seconds,score,signals);
    // Evaluate the source directly, without recursively following its links.
    // The host can supply archived features. Live gesture inputs are retained.
    const past = signals.refrainSignals?.(recall.sourceTime) ?? {};
    const memory = rawAt(recall.sourceTime,score,{ ...signals,...past });
    variations.pose(memory,recall.evolution);
    const present = recall.weight < 1 ? rawAt(seconds,score,signals) : null;
    return { ...(recall.weight >= 0.5 ? memory : present), recall,
      replay: {memory,present,past} };
  }
  function rawAt(seconds, score, signals) {
    const group = groups.get(score);
    if (!group) return voiceAt(seconds,score,signals);
    const layers = group.map(track => voiceAt(seconds,track,signals));
    refreshViews();
    for (let i=0; i<layers.length; i++) {
      const row = group[i].voice ?? { name:'lead', x:0, y:0, size:0.64, coupling:0 };
      layers[i].voice = row.name;
      ensembleInput.view.set([row.x,row.y,row.size,row.coupling,
        Math.min(1,Math.max(0,layers[i].cue.arc)),Math.min(1,Math.max(0,layers[i].flight))], i*6);
    }
    const n = wasm.mleko_ensemble(ensembleInput.ptr, layers.length * 6,
      ensembleOutput.ptr, ensembleOutput.size);
    if (Number(n) !== layers.length) throw Error('Invalid ensemble geometry');
    for (let i=0; i<layers.length; i++) {
      const [x,y,size] = ensembleOutput.view.subarray(i*3,i*3+3);
      layers[i].placement = {x,y,size};
    }
    return { ...layers[group.indexOf(score)], ensemble: layers };
  }
  function voiceAt(seconds, score, signals) {
    if (
      !score?.swarm?.timeline?.reactions ||
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds > 1e12
    )
      throw Error('Expected a section scene and a valid recording time');
    refreshViews();
    const grid = styleClock.resolve(score).timeline;
    const beat = Math.max(0, grid.beatAt(seconds));
    let native = plan,
      track = arrangement;
    if (score !== current) {
      if (!draftTracks.has(grid))
        draftTracks.set(grid, arrangeSections(score.swarm.timeline, structure));
      track = draftTracks.get(grid);
      native = scenePlan;
      native.view.set(scenePrograms.get(score.swarm));
    }
    const input = { ...signals, time: seconds };
    const base = cueAt(beat, track, input, score, native);
    if (!score.motion) return base;
    const level = score.swarm.timeline.initial({
      time: 0,
      beat: 0,
      air: 0,
      kick: 0,
      bass: 0,
      touch: 0,
      pan: 0,
      energy: 0,
      strength: 0,
      tension: 0,
      flight: 0,
    });
    return motionClock.apply(score, seconds, base, Math.max(0, Math.min(1, level)));
  }
  return {
    module,
    modulate,
    wasm,
    compile,
    sync:typeof createCarbonSync==='function'?createCarbonSync(wasm,reserve,refreshViews):undefined,
    isCarbon,
    imports: modules.imports,
    link(source, options = {}) {
      if(isCarbon(source)){
        const result=carbonCore().check(source);
        return result.ok ? {ok:true,source,imports:[]} : result;
      }
      return modules.compile(source, { ...defaults, ...options, preview: true }, true);
    },
    check(source, options) {
      return compile(source, { ...options, preview: true });
    },
    scan,
    scanDeck,
    stretchDeck,splitDeck,
    get carbon(){return carbonCore();},
    setStructure,
    styleSections,
    styleTimeline(score = current) {
      if (!score?.ok) throw Error('Expected a checked score');
      return styleClock.resolve(score).timeline;
    },
    blendAt,
    refrains,
    rests,
    restPose,
    restLevel,
    recallAt,
    varyTap(tap,match) {
      const result = variations.varyTap(tap,match);
      if (!match.alignment) return result;
      return {...result,alignedTime:echo.map(match.alignment.times,result.delta,false)};
    },
    motionAt,
    voiceAt,
    motionTimeline(score = current) {
      return score?.motion ? motionClock.resolve(score).timeline : null;
    },
    get recordingDuration() {
      return structure?.duration ?? data.frames / data.sr;
    },
    musicalBeat: (time) => musicClock(time).beat,
    get sections() {
      return arrangement?.events ?? unlayeredEvents;
    },
    previewCue(score, track, beat, signals = {}) {
      refreshViews();
      const stage = scenePrograms.get(score?.swarm);
      if (!stage || !track?.cues?.length) throw Error('Expected a checked choreography');
      if (!Number.isFinite(beat) || beat < 0 || beat > 1e7)
        throw Error('Invalid choreography clock');
      scenePlan.view.set(stage);
      return cueAt(beat, track, signals, score, scenePlan);
    },
    swarm(beat, offset = 0, manual = -1, signals = {}) {
      refreshViews();
      if (!current?.swarm) return null;
      if (current.swarm.timeline) {
        if (!Number.isFinite(beat) || beat < 0 || beat > 1e7)
          throw Error('Invalid choreography clock');
        if (current.motion) {
          const time =
            signals.time ??
            (beat === 0 ? 0 : styleClock.resolve(current).timeline.secondsAt(beat));
          return motionAt(time, current, signals);
        }
        return cueAt(beat, arrangement ?? current.swarm.timeline, signals);
      }
      if (
        wasm.mleko_swarm(
          plan.ptr,
          plan.size,
          beat,
          offset,
          manual,
          swarmState.ptr,
          swarmState.size
        ) !== 4
      )
        throw Error('Invalid swarm clock');
      const [index, next, phase, flight] = swarmState.view;
      const { forms } = current.swarm;
      return { index, next, phase, flight, source: forms[index], target: forms[next] };
    },
    dance(beat, move, hit = 0, air = 0, touch = 0) {
      refreshViews();
      // As with frame(), the result is a view reused by the next call.
      if (wasm.mleko_dance(beat, move, hit, air, touch, pose.ptr, pose.size) !== 36)
        throw Error('Invalid pose');
      return pose.view;
    },
    beginInput,
    analyse,
    get listening() {
      refreshViews();
      return listen.view.subarray(0, 12);
    },
    get slots() {
      refreshViews();
      return cuts.view;
    },
    frame,
    mesh,
    pluck,
    get pins() {
      refreshViews();
      return pins.view;
    },
    get current() {
      return current;
    },
  };
}
