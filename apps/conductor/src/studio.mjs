// The desktop panel sits next to the real performance surface. It only
// commits on Apply. Closing the panel keeps the entire draft in memory.
export function createScoreStudio({
  archive,
  createScoreDraft,
  sceneEditor,
  canvas,
  notify,
  current,
  commit,
}) {
  const $ = (id) => document.getElementById(id);
  const panel = $('modules'),
    trigger = $('imports'),
    list = $('moduleList');
  const editor = $('moduleEditor'),
    code = $('moduleCode'),
    lines = $('lineNumbers');
  const swap = $('moduleSwap'),
    status = $('moduleStatus');
  const positions = new Map();
  let base, draft, path, files, result, linked, timer, menuTimer, previous;
  const scene = sceneEditor({
    code: showCode,
    edit(changes) {
      patch.forget();
      for (const [file, text] of Object.entries(changes)) draft.edit(file, text);
      check(Object.keys(changes)[0]);
    },
  });
  const patch = canvas({
    code: showCode,
    edit(text) {
      scene.forget();
      draft.edit(entry(), text);
      check(entry());
    },
  });
  const patching = () => panel.classList.contains('patching');
  const scening = () => panel.classList.contains('scening');
  function mode(visual) {
    const isScene = visual === 'scene';
    visual = !!visual;
    panel.classList.toggle('scening', isScene);
    $('sceneMode').setAttribute('aria-pressed', String(isScene));
    panel.classList.toggle('patching', visual);
    $('patchCode').setAttribute('aria-pressed', String(!visual));
    $('patchMode').setAttribute('aria-pressed', String(visual && !isScene));
    $('patchOpen').setAttribute('aria-expanded', String(visual && panel.open));
    trigger.setAttribute('aria-expanded', String(!visual && panel.open));
    $('moduleTitle').textContent = isScene
      ? 'Scene studio'
      : visual
        ? 'Patch canvas'
        : 'Score studio';
    if (!visual || isScene) patch.hide();
    if (!isScene) scene.hide();
  }
  function showCode(name = entry(), range) {
    mode(false);
    if (!result?.ok && result) return jump();
    choose(name);
    editor.focus();
    if (!range) return;
    const raw = draft.read(name);
    const pos = (n) => normalized(raw.slice(0, n)).length;
    editor.setSelectionRange(pos(range.start), pos(range.end));
    const line = normalized(raw.slice(0, range.start)).split('\n').length;
    editor.scrollTop = Math.max(0, line - 4) * parseFloat(getComputedStyle(editor).lineHeight);
    editor.scrollLeft = 0;
    scroll();
  }
  let committing = false,
    redo = false;
  const pending = () => !!draft?.changed().length;
  const entry = () => base.options.filename;
  const normalized = (text) => text.replace(/\r\n?/g, '\n');

  // Native textareas expose LF. Keep original line endings outside the edit
  // (including mixed imported Milk text) and reuse local style for insertions.
  function editedText(raw, text) {
    if (!raw.includes('\r')) return text;
    const before = normalized(raw);
    if (before === text) return raw;
    let a = 0,
      b = 0;
    while (a < Math.min(before.length, text.length) && before[a] === text[a]) a++;
    while (b < Math.min(before.length, text.length) - a && before.at(-1 - b) === text.at(-1 - b))
      b++;
    function offset(n) {
      let i = 0;
      while (n-- > 0) i += raw[i] === '\r' && raw[i + 1] === '\n' ? 2 : 1;
      return i;
    }
    const eol = raw.match(/\r\n?|\n/)[0];
    return (
      raw.slice(0, offset(a)) +
      text.slice(a, text.length - b).replaceAll('\n', eol) +
      raw.slice(offset(before.length - b))
    );
  }
  function scroll() {
    code.scrollTop = lines.scrollTop = editor.scrollTop;
    code.scrollLeft = editor.scrollLeft;
  }
  function paint() {
    const text = draft.read(path);
    const count = text.split(/\r\n|\n|\r/).length;
    lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
    const shown = count - Number(/[\r\n]$/.test(text));
    $('moduleInfo').textContent = shown + (shown === 1 ? ' line' : ' lines');
    // Keep shader strings and comments inert, even for an untrusted ZIP.
    if (text.length > 65536) code.textContent = text;
    else {
      const tokens =
        /#[^\r\n]*|"[^"\r\n]*"|\b(?:score|source|import|from|with|let|bind|on|as|entity|repeat|conduct|choreograph|envelope)\b|\b[A-Z]\w*\b|\b\d+(?:\.\d+)?(?:beat|ms|samples|s)?\b/g;
      const fragment = document.createDocumentFragment();
      let offset = 0;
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
      code.replaceChildren(fragment);
    }
    scroll();
  }

  function buttons() {
    const changed = draft.changed();
    const dirty = changed.length > 0;
    trigger.classList.toggle('edited', dirty);
    for (const item of list.children) {
      const name = item.dataset.module;
      item.setAttribute('aria-pressed', String(name === path));
      item.classList.toggle('dirty', changed.includes(name));
      item.classList.toggle('fault', !!result && !result.ok && result.file === name);
    }
    $('moduleReset').disabled = !dirty;
    const unlinked = detached().includes(path);
    $('moduleReset').textContent = unlinked ? 'Reset file' : 'Reset draft';
    $('moduleReset').title = unlinked
      ? 'Discard changes to this unlinked file'
      : 'Discard all unapplied changes';
    $('moduleUndo').disabled = !previous || dirty;
    $('moduleUndo').textContent = redo ? 'Redo apply' : 'Undo apply';
    $('moduleUndo').title = redo
      ? 'Restore the last applied project'
      : 'Return to the previous applied project';
    $('moduleApply').disabled = !dirty;
    $('projectSave').disabled = !result?.ok || detached().length > 0;
  }
  function detached() {
    return draft.changed().filter((name) => !files.has(name));
  }
  function report(message, state, jump = false) {
    status.textContent = message;
    status.dataset.state = state;
    status.disabled = !jump;
    status.title = jump ? 'Go to the error' : '';
    editor.setAttribute('aria-invalid', String(jump && result?.file === path));
  }
  function describe() {
    if (!result) return report('Checking draft…', 'wait');
    if (!result.ok) {
      const at = result.file + ':' + result.line + ':' + result.column + ' · ';
      return report(
        result.message.startsWith(at) ? result.message : at + result.message,
        'bad',
        true
      );
    }
    if (detached().length)
      return report(
        'An edited file is no longer linked. Restore its import or reset that file.',
        'bad'
      );
    const count = draft.changed().length;
    const summary = [
      count ? count + (count === 1 ? ' file ready' : ' files ready') : 'Applied',
      result.rows && result.rows + ' grooves',
      result.weave && result.weave.threads + ' threads',
      result.routes && result.routes.targets.length + ' bindings',
    ].filter(Boolean);
    report(summary.join('  ·  '), count ? 'ready' : 'live');
  }

  function menu() {
    clearTimeout(menuTimer);
    swap.hidden = true;
    if (!result?.ok || path === entry() || !panel.open || patching()) return;
    const direct = base.engine.imports(draft.read(entry()), entry()).filter((e) => e.path === path);
    if (!direct.length) return;
    swap.hidden = false;
    swap.disabled = true;
    swap.replaceChildren(new Option('Checking…', ''));
    // Only check replacements for the file being viewed. These previews
    // use the actual linker, with the current overrides and draft edits.
    const items = [];
    function* replacements() {
      for (const { role } of direct) {
        for (const candidate of draft.candidates(path, role)) {
          if (candidate.ok) {
            const label = direct.length === 1 ? candidate.path : role + ' · ' + candidate.path;
            const item = new Option(label, candidate.path);
            item.dataset.role = role;
            items.push(item);
          }
          yield;
        }
      }
    }
    const checks = replacements();
    function step() {
      if (!checks.next().done) {
        menuTimer = setTimeout(step, 0);
        return;
      }
      swap.replaceChildren(
        new Option(
          items.length ? 'Swap ' + (direct.length === 1 ? direct[0].role : 'import') : 'No matches',
          ''
        ),
        ...items
      );
      swap.disabled = !items.length;
      swap.title = items.length
        ? 'Only compatible replacements are listed'
        : 'No other file satisfies these bindings';
    }
    menuTimer = setTimeout(step, 120);
  }

  function choose(name) {
    if (path !== name || editor.value !== normalized(draft.read(name))) {
      if (path)
        positions.set(path, [
          editor.selectionStart,
          editor.selectionEnd,
          editor.scrollTop,
          editor.scrollLeft,
        ]);
      path = name;
      $('moduleName').textContent = name;
      $('moduleName').title = name;
      editor.value = draft.read(name);
      const [a, b, y, x] = positions.get(name) ?? [0, 0, 0, 0];
      editor.setSelectionRange(a, b);
      editor.scrollTop = y;
      editor.scrollLeft = x;
      paint();
    }
    buttons();
    describe();
    menu();
    $('sceneMode').hidden = !scening() && !linked?.swarm?.timeline?.reactions;
    if (patching() && panel.open) (scening() ? scene : patch).show({ base, draft, result });
    const tab = [...list.children].find((el) => el.dataset.module === name);
    if (tab && panel.open) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function tabs(plan, preferred) {
    files = new Map([[entry(), 'entry']]);
    for (const { role, path } of plan.imports ?? []) {
      const existing = files.get(path);
      if (!existing) files.set(path, role);
      else if (!existing.split(' + ').includes(role)) files.set(path, existing + ' + ' + role);
    }
    const names = new Map(files);
    for (const name of detached()) names.set(name, 'unlinked');
    if (result && !result.ok && result.file && !names.has(result.file))
      names.set(result.file, 'error');
    list.replaceChildren();
    for (const [name, role] of names) {
      const button = document.createElement('button');
      const tag = document.createElement('small');
      const label = document.createElement('span');
      tag.textContent = role;
      label.textContent = name.split('/').pop();
      button.dataset.module = name;
      button.title = name;
      button.append(tag, label);
      button.onclick = () => choose(name);
      list.append(button);
    }
    choose(names.has(preferred) ? preferred : entry());
  }
  function check(preferred = path) {
    clearTimeout(timer);
    result = draft.check();
    if (result.ok) linked = result;
    tabs(linked, preferred);
    return result.ok;
  }
  function jump() {
    if (!result || result.ok) return;
    mode(false);
    choose(result.file);
    const text = draft.read(path);
    const at = normalized(text.slice(0, result.offset)).length;
    const token = editor.value.slice(at).match(/^\w+/)?.[0] ?? ' ';
    editor.focus();
    editor.setSelectionRange(at, at + token.length);
    const h = parseFloat(getComputedStyle(editor).lineHeight);
    editor.scrollTop = Math.max(0, result.line - 4) * h;
    scroll();
  }
  function begin(next, preferred) {
    clearTimeout(timer);
    base = next;
    draft = createScoreDraft(base.engine, base.source, base.options, base.plan);
    path = null;
    result = linked = base.plan;
    tabs(result, preferred);
  }
  function close() {
    clearTimeout(menuTimer);
    const opener = patching() ? $('patchOpen') : trigger;
    panel.close();
    mode(false);
    opener.focus();
  }
  function open(visual = false) {
    if (!panel.open) panel.show();
    mode(visual);
    if (!draft) begin(current());
    else if (!result) check();
    else choose(path);
  }
  function sync() {
    if (committing || current().plan === base?.plan) return;
    clearTimeout(timer);
    clearTimeout(menuTimer);
    positions.clear();
    patch.reset();
    scene.reset();
    previous = draft = base = linked = result = null;
    redo = false;
    if (panel.open) {
      if (trigger.hidden) close();
      else begin(current());
    }
  }
  function conflict() {
    open();
    const message = 'Apply or reset your studio draft before changing scores.';
    notify(message);
    return { ok: false, message, conflict: true, offset: 0, line: 1, column: 1 };
  }
  function install(next, undo = false) {
    const old = { source: base.source, options: base.options };
    positions.set(path, [
      editor.selectionStart,
      editor.selectionEnd,
      editor.scrollTop,
      editor.scrollLeft,
    ]);
    const preferred = path;
    committing = true;
    try {
      const plan = commit(next);
      if (!plan.ok) {
        result = { ...plan, file: plan.file ?? entry() };
        tabs(base.plan, preferred);
        return jump();
      }
      previous = old;
      redo = undo && !redo;
      begin(current(), preferred);
      (scening() ? $('scenePlay') : patching() ? $('patchCanvas') : editor).focus({
        preventScroll: true,
      });
    } finally {
      committing = false;
    }
  }
  function applyProject() {
    if (!pending()) return;
    if (!check()) return jump();
    if (detached().length) return choose(detached()[0]);
    const next = draft.snapshot();
    // Import edits are private to the composition. Other bundled scores
    // still follow edits in their own tabs unless explicitly overridden.
    const overrides = { ...base.options.overrides };
    for (const name of draft.changed()) if (name !== entry()) overrides[name] = draft.read(name);
    next.options.overrides = Object.freeze(overrides);
    install(next);
  }
  function download(name, data, type) {
    const link = document.createElement('a');
    link.download = name.split('/').pop();
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  function save() {
    if (!check()) return jump();
    if (detached().length) return choose(detached()[0]);
    try {
      const bytes = archive.pack(draft.project());
      download(entry().replace(/\.mleko$/, '.zip'), bytes, 'application/zip');
    } catch (error) {
      report(error.message, 'bad');
    }
  }
  editor.onscroll = scroll;
  new ResizeObserver(scroll).observe(editor);
  editor.oninput = () => {
    scene.forget();
    patch.forget();
    draft.edit(path, editedText(draft.read(path), editor.value));
    result = null;
    clearTimeout(timer);
    clearTimeout(menuTimer);
    swap.hidden = true;
    paint();
    buttons();
    describe();
    timer = setTimeout(check, 220);
  };
  swap.onchange = () => {
    const candidate = swap.value;
    if (!candidate) return;
    try {
      patch.forget();
      scene.forget();
      draft.swap(path, candidate, swap.selectedOptions[0].dataset.role);
      check(candidate);
    } catch (error) {
      report(error.message, 'bad');
    }
  };
  trigger.onclick = () => (panel.open && !patching() ? close() : open());
  $('patchOpen').onclick = () => (panel.open && patching() ? close() : open(true));
  $('patchMode').onclick = () => open(true);
  $('sceneMode').onclick = () => open('scene');
  $('patchCode').onclick = () =>
    scening() ? scene.reveal() : patching() ? patch.reveal() : editor.focus();
  $('moduleClose').onclick = close;
  $('moduleApply').onclick = applyProject;
  $('moduleUndo').onclick = () => {
    if (previous && !pending()) install(previous, true);
  };
  $('moduleReset').onclick = () => {
    patch.forget();
    scene.forget();
    draft.reset(detached().includes(path) ? path : undefined);
    const preferred = path;
    path = null;
    check(preferred);
  };
  $('moduleSave').onclick = () => download(path, draft.read(path), 'text/plain;charset=utf-8');
  $('projectSave').onclick = save;
  status.onclick = jump;
  document.addEventListener('keydown', (e) => {
    if (!panel.open || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.ctrlKey || e.metaKey) {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyProject();
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      }
    }
  });
  return { sync, pending, conflict, agents: scene.agents };
}
