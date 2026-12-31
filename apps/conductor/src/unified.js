// The parent owns exactly one compiler and one active record. The two
// performance surfaces keep independent DOM, playback and rendering lifecycles.
const $ = (id) => document.getElementById(id);
const sessions = new Map();
const archive = createScoreArchive();
const library = Object.freeze(
  Object.fromEntries(Object.entries(scores).map(([name, text]) => [name + '.mleko', text]))
);
const defaults = { files: library, filename: initialScore + '.mleko' };
const views = new Map(),
  files = { stage: null, weave: null };
let engine,
  source,
  active,
  selected,
  recordingFile = null,
  options = defaults,
  request = 0,
  timer;
function notify(message, persistent = false) {
  clearTimeout(timer);
  $('notice').textContent = message;
  $('notice').hidden = !message;
  if (message && !persistent) timer = setTimeout(() => notify(''), 6000);
}
function fail(error) {
  notify('Could not load the instrument. ' + error.message, true);
  console.error(error);
}
let auditionPlan = null;
const genres = createGenreProfile(
  createGenreTags(),
  (profile) => {
    mixer.sync(profile);
    if (engine.current?.routes?.genre) views.get('stage')?.refreshGenre();
  },
  (time, weights) => engine.blendAt(time, weights, auditionPlan ?? engine.current)
);
const mixer = createStyleMixer(genres.profile, (fraction) =>
  views.get('stage')?.styleSeek(fraction)
);
function styleFrame(time) {
  const snapshot = genres.sample(time);
  mixer.paint(genres.profile);
  return snapshot;
}
function recording(view, file) {
  // Share the source file by reference. Weave retains native sample positions
  // while Stage decodes its own 48 kHz performance copy when first displayed.
  if (!active || active === view) {
    files[view] = recordingFile = file;
    genres.load(file);
    if (view === 'stage') connect();
  }
}
let generation = 0;
let welcome = ['Relay', 'Orbit', 'Continuum', 'Momentum', 'Dynamics', 'Ensemble','Refrain','Variations','Echo'].includes(initialScore);
function cancelWelcome() {
  welcome = false;
}
document.addEventListener('pointerdown', cancelWelcome, { once: true, capture: true });
document.addEventListener('keydown', cancelWelcome, { once: true, capture: true });
async function connect() {
  const id = ++generation;
  const stage = views.get('stage'),
    weave = views.get('weave');
  const plan = engine.current,
    file = recordingFile;
  stage.installSignals(null);
  if (!plan.routes || files.stage !== file) {
    weave.cancelSignals();
    return;
  }
  try {
    const input = await weave.prepareSignals(file, plan.weave ?? plan.analysis ?? null);
    if (
      !input ||
      generation !== id ||
      active !== 'stage' ||
      engine.current !== plan ||
      file !== recordingFile
    )
      return;
    files.weave = file;
    genres.attach(input);
    stage.installSignals(input);
    // The standalone demos open on a resolved phrase without starting audio.
    if (
      welcome &&
      selected === initialScore &&
      !file &&
      !stage.playing &&
      matchMedia('(min-width:1200px)').matches
    ) {
      cancelWelcome();
      if (['Orbit', 'Continuum', 'Momentum', 'Dynamics', 'Ensemble','Refrain','Variations','Echo'].includes(selected)) studio.openMotion();
      else studio.openTimeline(plan.styles.findIndex((r) => r.unit === 'phrase'));
    }
  } catch (error) {
    if (generation === id && active === 'stage')
      notify('Stereo analysis unavailable. ' + error.message);
  }
}
function update(plan) {
  document.title = plan.title + ' · Mleko';
  const style = document.documentElement.style;
  style.setProperty('--base', active === 'stage' ? plan.ground : '#080b15');
  style.setProperty('--accent', active === 'stage' ? plan.accent : '#85e6e3');
  $('view').hidden = plan.kind !== 'hybrid';
  $('genreBar').hidden = !plan.routes?.genre || active !== 'stage';
  // A standalone section scene has no genre bar or Imports button.
  const motionHost = $('genreBar').hidden ? $('tools') : $('mixTools');
  if ($('motionOpen').parentElement !== motionHost) motionHost.append($('motionOpen'));
  $('motionOpen').hidden = active !== 'stage' || !plan.swarm?.timeline?.reactions;
  if (!$('genreBar').hidden) mixer.sync(genres.profile);
  else mixer.close();
  const count = plan.imports?.length ?? 0;
  $('imports').hidden = $('patchOpen').hidden = !count;
  $('importCount').textContent = count + (count === 1 ? ' import' : ' imports');
  $('imports').title =
    'Open score studio · ' + (plan.imports?.map((link) => link.path).join(', ') ?? '');
  studio.sync();
  for (const b of document.querySelectorAll('[data-score]')) {
    const name = b.dataset.score;
    const edited = sessions.has(name);
    b.setAttribute('aria-pressed', String(name === selected));
    b.classList.toggle('edited', edited);
    b.setAttribute('aria-label', b.textContent + (edited ? ' · edited' : ''));
  }
  for (const b of document.querySelectorAll('[data-view]'))
    b.setAttribute('aria-pressed', String(b.dataset.view === active));
}
// Accepted edits travel with the selected example until the page closes.
// Opening a different file never overwrites an example's session.
function remember(code, tab) {
  ++request;
  source = code;
  selected = tab;
  if (!tab) return;
  if (code === scores[tab] && !Object.keys(options.overrides ?? {}).length)
    sessions.delete(tab);
  else sessions.set(tab, { source: code, options });
}
function revision(code) {
  if (studio.pending()) return studio.conflict();
  const plan = engine.compile(code, options);
  if (plan.ok) {
    remember(code, selected);
    update(plan);
  }
  return plan;
}
function display(target, initial = false) {
  const plan = engine.current;
  if (active && target !== active) {
    views.get(active).suspend();
    $(active).inert = true;
  }
  active = target;
  const view = views.get(target);
  $(target).inert = false;
  if (!initial) view.activate(source, plan, options);
  if (target === 'stage') connect();
  else ++generation;
  if (files[target] !== recordingFile) view.loadAudio(recordingFile, false);
  update(plan);
  $(target).contentWindow.focus();
}
// Snapshot the accepted examples when a tab is opened. Reopening its parent
// picks up any session edits to dependencies. A file selection is independent.
function example(tab) {
  const files = { ...library };
  for (const [name, saved] of sessions) files[name + '.mleko'] = saved.source;
  return {
    ...sessions.get(tab)?.options,
    filename: tab + '.mleko',
    files: Object.freeze({ ...files, ...sessions.get(tab)?.options.overrides }),
  };
}
function apply(code, settings = {}, tab = undefined, fromStudio = false) {
  if (!fromStudio && studio.pending()) return studio.conflict();
  const prior = engine.current;
  // Edits from either view keep the project that supplied the live program.
  // A Stage edit can also supply a new texture map.
  if (tab === undefined) {
    const original = selected && Object.keys(scores).find((name) => scores[name] === code);
    if (original && original !== selected) {
      tab = original;
      settings = { ...example(tab), ...settings };
    } else settings = { ...options, ...settings };
  }
  // Keep the accepted dependency text stable even if an API caller later
  // mutates its Map or plain object.
  if (settings.files instanceof Map)
    settings.files = Object.freeze(Object.fromEntries(settings.files));
  else if (settings.files && !Object.isFrozen(settings.files))
    settings.files = Object.freeze({ ...settings.files });
  const plan = engine.compile(code, settings);
  if (!plan.ok) return plan;
  notify('');
  options = settings;
  if (tab === undefined) tab = prior.kind === plan.kind ? selected : null;
  remember(code, tab);
  const target =
    !fromStudio && plan.routes && (code === scores[tab] || !prior.routes) ? 'stage' : active;
  display(plan.kind === 'hybrid' ? target : plan.kind);
  return plan;
}
function ready(view, key = 'stage') {
  views.set(key, view);
  if (key === 'weave') {
    view.suspend();
    $('stage').srcdoc = pages.stage;
  } else {
    display('stage', true);
    document.querySelector('nav').inert = false;
    notify('');
  }
}
function attempt(code, settings, tab = null) {
  ++request;
  const plan = apply(code, settings, tab);
  if (!plan.ok && !plan.conflict)
    notify(
      plan.file && plan.file !== settings.filename
        ? plan.message
        : 'Line ' + plan.line + ', column ' + plan.column + ' · ' + plan.message
    );
}
for (const el of document.querySelectorAll('[data-score]'))
  el.onclick = () => {
    const tab = el.dataset.score,
      saved = sessions.get(tab);
    attempt(saved?.source ?? scores[tab], example(tab), tab);
  };
for (const el of document.querySelectorAll('[data-view]'))
  el.onclick = () => {
    if (el.dataset.view !== active) display(el.dataset.view);
  };
// The compiler supplies canonical import paths, including nested imports
// through bundled files. Picker order and file titles play no role.
function entryFile(names, files) {
  if (names.length === 1) return names[0];
  const incoming = new Set(),
    graph = new Map();
  function visit(path) {
    if (graph.has(path) || !Object.hasOwn(files, path)) return;
    let edges;
    try {
      edges = engine.imports(files[path], path);
    } catch (error) {
      const skip = Number(files[path].startsWith('\ufeff'));
      const lines = files[path].slice(skip, error.offset ?? 0).split(/\r\n|\r|\n/);
      const position = path + ':' + lines.length + ':' + ([...lines.at(-1)].length + 1);
      throw Error(position + ' · ' + error.message);
    }
    graph.set(path, edges);
    for (const edge of edges) {
      incoming.add(edge.path);
      visit(edge.path);
    }
  }
  names.forEach(visit);
  const roots = names.filter((name) => !incoming.has(name));
  if (!roots.length) throw Error('Circular imports in the selection. Check ' + names[0] + '.');
  const reachable = new Set();
  function mark(path) {
    if (reachable.has(path)) return;
    reachable.add(path);
    for (const edge of graph.get(path) ?? []) mark(edge.path);
  }
  mark(roots[0]);
  if (roots.length !== 1 || names.some((name) => !reachable.has(name)))
    throw Error('Select one main score and only the .mleko files it imports.');
  return roots[0];
}
$('open').onclick = () => $('file').click();
$('openFolder').hidden = !('webkitdirectory' in $('folder'));
$('openFolder').onclick = () => $('folder').click();
$('file').onchange = $('folder').onchange = async (e) => {
  const folder = e.target === $('folder');
  const batch = Array.from(e.target.files).filter(
    (file) => !folder || file.name.endsWith('.mleko')
  );
  e.target.value = '';
  const ticket = ++request;
  try {
    if (!batch.length) {
      if (folder) notify('No .mleko files in this folder.');
      return;
    }
    if (!folder && batch.some((f) => /\.zip$/i.test(f.name))) {
      if (batch.length !== 1) throw Error('Open one project ZIP at a time.');
      if (batch[0].size > 4 * 1024 * 1024) throw Error('Project ZIP exceeds 4 MiB.');
      const zip = await archive.unpack(await batch[0].arrayBuffer());
      if (ticket !== request) return;
      // Resolve *only* within this archive. A broken ZIP must never silently
      // substitute a same-named library instrument. After verifying the
      // project, make the library available for explicit Studio swaps.
      const filename = entryFile(Object.keys(zip), zip);
      const plan = engine.check(zip[filename], { filename, files: zip });
      if (!plan.ok) throw Error(plan.message);
      attempt(zip[filename], { filename, files: Object.freeze({ ...library, ...zip }) });
      return;
    }
    if (batch.length > 32) throw Error('A project can contain up to 32 files.');
    const chosen = new Map();
    let size = 0;
    for (const file of batch) {
      const path = folder ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name;
      if (!path) throw Error('Could not read the relative path of ' + file.name);
      if (chosen.has(path)) throw Error('Duplicate file name · ' + path);
      if (file.size > milkCore.maxScoreBytes) throw Error(path + ' exceeds 512 KiB.');
      size += file.size;
      if (size > 2 * 1024 * 1024) throw Error('The selected files exceed 2 MiB.');
      chosen.set(path, file);
    }
    const files = Object.assign(Object.create(null), library);
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    for (const [name, file] of chosen) {
      const buffer = await file.arrayBuffer();
      if (ticket !== request) return;
      try {
        files[name] = decoder.decode(buffer);
      } catch {
        throw Error('Invalid UTF-8 in ' + name);
      }
    }
    const filename = entryFile([...chosen.keys()], files);
    attempt(files[filename], { filename, files: Object.freeze(files) });
  } catch (error) {
    if (ticket === request) notify(error.message);
  }
};

// The studio owns drafts. The parent still owns the live engine and is the
// only place where a checked composition is handed to the performance views.
const studio = createScoreStudio({
  archive,
  createScoreDraft,
  blendEditor: (actions) =>
    createBlendEditor({
      ...actions,
      createBlendSource,
      profile: genres.profile,
      stage: () => (active === 'stage' ? views.get('stage') : null),
      audition(plan, dragging = false) {
        if (auditionPlan === plan) return;
        auditionPlan = plan;
        if (dragging) {
          genres.sample(genres.profile.position);
          views.get('stage')?.refreshGenre();
        } else genres.refresh();
      },
    }),
  sceneEditor: (actions) =>
    createSceneEditor({
      ...actions,
      createSceneClock,
      createMotionEditor,
      createMotionSource,
      readEnsemble,
      createBlendSource,
      profile: genres.profile,
      stage: () => (active === 'stage' ? views.get('stage') : null),
      createSceneEntities,
      createSceneCues,
      createPatchPorts,
      arrangeSections,
      preview: (canvas, onInvalidate, onPick) =>
        createScenePreview(
          canvas,
          {
            engine,
            readEntityScore,
            makeMachine,
            arrangeSections,
            makeAssembly,
            shaders: sceneShaders,
          },
          onInvalidate,
          onPick
        ),
    }),
  canvas: (actions) =>
    createPatchCanvas({
      ...actions,
      model: (state) => createPatchModel(state, createPatchSource, createPatchPorts),
      meters: () => (active === 'stage' ? views.get('stage')?.modulation : null),
    }),
  notify,
  current: () => ({ engine, source, options, plan: engine.current }),
  commit: (next) => apply(next.source, next.options, selected, true),
});

try {
  engine = await makeEngine(
    Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)),
    track,
    defaults
  );
  selected = initialScore;
  source = scores[selected];
  const first = engine.compile(source);
  if (!first.ok) throw Error(first.message);
  const lib = {
    milkCore,
    createMilkEquations,
    createMilkRuntime,
    makeStageCadence,
    makeStageAudit,
    makeMilkGraph,
    makeMilkWarpGL,
    makeMilkScale,
  };
  window.mleko = Object.freeze({
    engine,
    agents: studio.agents,
    genre: genres.profile,
    styleFrame,
    get styleGrid() {
      const plan = auditionPlan ?? engine.current;
      return plan?.styles || plan?.motion ? engine.styleTimeline(plan) : null;
    },
    lib,
    scores,
    track,
    music,
    apply: (code, settings) => apply(code, settings),
    check: (code, settings) => engine.check(code, { ...options, ...settings }),
    open: (code, settings) => apply(code, { ...defaults, ...settings }, null),
    ready,
    revision,
    recording,
    fail,
    get modulation() {
      return views.get('stage')?.modulation ?? null;
    },
    get points() {
      return views.get('stage')?.points ?? [];
    },
    get active() {
      return active;
    },
    get source() {
      return source;
    },
    get filename() {
      return options.filename;
    },
    get imports() {
      return engine.current.imports ?? [];
    },
  });
  $('weave').srcdoc = pages.weave;
} catch (error) {
  fail(error);
}
