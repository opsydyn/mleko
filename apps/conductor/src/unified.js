// The parent owns exactly one compiler and one active record. The two
// performance surfaces keep independent DOM, playback and rendering lifecycles.
const $ = (id) => document.getElementById(id);
const sessions = new Map();
const views = new Map(),
  files = { stage: null, weave: null };
let engine,
  source,
  active,
  selected,
  recordingFile = null,
  options = {},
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
function recording(view, file) {
  // Share the source file by reference. Weave retains native sample positions
  // while Stage decodes its own 48 kHz performance copy when first displayed.
  if (!active || active === view) {
    files[view] = recordingFile = file;
    if (view === 'stage') connect();
  }
}
let generation = 0;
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
    stage.installSignals(input);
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
  if (code === scores[tab]) sessions.delete(tab);
  else sessions.set(tab, { source: code, options });
}
function revision(code) {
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
function apply(code, settings = {}, tab = undefined) {
  const prior = engine.current;
  const plan = engine.compile(code, settings);
  if (!plan.ok) return plan;
  notify('');
  options = settings;
  if (tab === undefined) {
    const original = Object.keys(scores).find((name) => scores[name] === code);
    tab = original ?? (prior.kind === plan.kind ? selected : null);
  }
  remember(code, tab);
  const target = plan.routes && (code === scores[tab] || !prior.routes) ? 'stage' : active;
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
function attempt(code, settings = {}, tab = null) {
  ++request;
  const plan = apply(code, settings, tab);
  if (!plan.ok) notify('Line ' + plan.line + ', column ' + plan.column + ' · ' + plan.message);
}
for (const el of document.querySelectorAll('[data-score]'))
  el.onclick = () => {
    const tab = el.dataset.score,
      saved = sessions.get(tab);
    attempt(saved?.source ?? scores[tab], saved?.options, tab);
  };
for (const el of document.querySelectorAll('[data-view]'))
  el.onclick = () => {
    if (el.dataset.view !== active) display(el.dataset.view);
  };
$('open').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const [file] = e.target.files;
  if (!file) return;
  e.target.value = '';
  const ticket = ++request;
  try {
    if (file.size > milkCore.maxScoreBytes + 3) throw Error('Score exceeds 512 KiB');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (ticket === request) attempt(text);
  } catch (error) {
    if (ticket === request) notify(error.message);
  }
};
try {
  engine = await makeEngine(
    Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)),
    track
  );
  source = scores.Moire;
  selected = 'Moire';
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
    lib,
    scores,
    track,
    music,
    apply: (code, settings) => apply(code, settings),
    open: (code) => apply(code, {}, null),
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
  });
  $('weave').srcdoc = pages.weave;
} catch (error) {
  fail(error);
}
