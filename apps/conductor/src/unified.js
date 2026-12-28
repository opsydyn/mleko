// The parent owns exactly one compiler and one active record. The two
// performance surfaces keep independent DOM, playback and rendering lifecycles.
const $ = (id) => document.getElementById(id);
const sessions = new Map();
const library = Object.freeze(
  Object.fromEntries(Object.entries(scores).map(([name, text]) => [name + '.mleko', text]))
);
const defaults = { files: library, filename: 'Moire.mleko' };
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
  const count = plan.imports?.length ?? 0;
  $('imports').hidden = !count;
  $('importCount').textContent = count + (count === 1 ? ' import' : ' imports');
  $('imports').title = plan.imports?.map((link) => link.path).join(', ') ?? '';
  if ($('modules').open) $('modules').close();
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
// Snapshot the accepted examples when a tab is opened. Reopening its parent
// picks up any session edits to dependencies. A file selection is independent.
function example(tab) {
  const files = { ...library };
  for (const [name, saved] of sessions) files[name + '.mleko'] = saved.source;
  return {
    ...sessions.get(tab)?.options,
    filename: tab + '.mleko',
    files: Object.freeze(files),
  };
}
function apply(code, settings = {}, tab = undefined) {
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
function attempt(code, settings, tab = null) {
  ++request;
  const plan = apply(code, settings, tab);
  if (!plan.ok)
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

// Inspect the exact files used by the accepted score. All tokens reach the
// DOM as text nodes, including user comments and embedded Milk shaders.
function showCode(text) {
  const pre = $('moduleCode');
  pre.textContent = text;
  if (text.length <= 65536) {
    const tokens =
      /#[^\r\n]*|"[^"\r\n]*"|\b(?:score|source|import|from|with|let|bind|on|as|entity|repeat)\b|\b[A-Z]\w*\b|\b\d+(?:\.\d+)?(?:beat|ms|samples|s)?\b/g;
    let offset = 0;
    const fragment = document.createDocumentFragment();
    for (const match of text.matchAll(tokens)) {
      const word = match[0];
      const token = document.createElement('span');
      token.className = word.startsWith('#')
        ? 'comment'
        : word.startsWith('"')
          ? 'literal'
          : /^[A-Z]/.test(word)
            ? 'type'
            : /^\d/.test(word)
              ? 'number'
              : 'keyword';
      token.textContent = word;
      fragment.append(text.slice(offset, match.index), token);
      offset = match.index + word.length;
    }
    fragment.append(text.slice(offset));
    pre.replaceChildren(fragment);
  }
  pre.scrollTop = pre.scrollLeft = 0;
}
$('imports').onclick = () => {
  const list = $('moduleList');
  const modules = [...engine.current.imports, { role: 'entry', path: options.filename }];
  list.replaceChildren();
  for (const { role, path } of modules) {
    const button = document.createElement('button');
    const tag = document.createElement('small');
    const name = document.createElement('span');
    tag.textContent = role;
    name.textContent = path;
    button.dataset.module = path;
    button.title = path;
    button.append(tag, name);
    button.onclick = () => {
      const text = role === 'entry' ? source : options.files[path];
      for (const item of list.children) item.setAttribute('aria-pressed', String(item === button));
      $('moduleName').textContent = path;
      const count = text.split(/\r\n|\r|\n/).length - Number(/[\r\n]$/.test(text));
      $('moduleInfo').textContent = count + (count === 1 ? ' line' : ' lines');
      showCode(text);
      $('moduleSave').onclick = () => {
        const link = document.createElement('a');
        link.download = path.split('/').pop();
        link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      };
    };
    list.append(button);
  }
  list.firstElementChild.click();
  list.scrollTop = list.scrollLeft = 0;
  $('modules').showModal();
};
$('moduleClose').onclick = () => $('modules').close();

try {
  engine = await makeEngine(
    Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)),
    track,
    defaults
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
