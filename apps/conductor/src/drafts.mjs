// Keep edits separate from both the library and the last accepted performance.
// The offline packer embeds this function directly, without a module loader.
export function createScoreDraft(engine, source, options, plan) {
  if (!plan?.ok) throw Error('A draft needs an accepted score');
  const { filename = 'main.mleko', files = {}, ...settings } = options;
  const base = new Map(files instanceof Map ? files : Object.entries(files));
  // The entry can already have edits made in Stage or Weave.
  base.set(filename, source);
  const edits = new Map();

  function read(path) {
    if (!base.has(path)) throw Error('Unknown score file ' + path);
    return edits.get(path) ?? base.get(path);
  }
  function edit(path, text) {
    if (!base.has(path)) throw Error('Unknown score file ' + path);
    if (typeof text !== 'string') throw Error('Expected score text');
    if (text === base.get(path)) edits.delete(path);
    else edits.set(path, text);
  }
  function reset(path) {
    if (path === undefined) edits.clear();
    else edits.delete(path);
  }
  function snapshot() {
    const files = Object.freeze(Object.fromEntries([...base, ...edits]));
    return { source: read(filename), options: { ...settings, filename, files } };
  }
  function preview(code, options) {
    try {
      const result = engine.check(code, options);
      return result.ok || result.file ? result : { ...result, file: filename };
    } catch (error) {
      return { ok: false, file: filename, offset: 0, line: 1, column: 1, message: error.message };
    }
  }
  function check() {
    const next = snapshot();
    return preview(next.source, next.options);
  }
  function project() {
    const result = check();
    if (!result.ok) throw Error(result.message);
    // The manifest contains edges, so a shared dependency can appear twice.
    // Never include unrelated library entries or detached draft files.
    const paths = new Set([filename]);
    for (const edge of result.imports ?? []) paths.add(edge.path);
    return Object.fromEntries([...paths].map((path) => [path, read(path)]));
  }

  // Paths in the file map are canonical. Write a specifier relative to the
  // entry, preserving its conventional "./" prefix for sibling files.
  function relative(path, original) {
    const dir = filename.split('/').slice(0, -1);
    const parts = path.split('/');
    if (
      !path.endsWith('.mleko') ||
      /[\\:"\x00-\x1f?#]/.test(path) ||
      parts.some((s) => !s || s === '.' || s === '..')
    )
      throw Error('Expected a local .mleko path');
    let shared = 0;
    while (shared < dir.length && dir[shared] === parts[shared]) shared++;
    const up = '../'.repeat(dir.length - shared);
    return (up || (original.startsWith('./') ? './' : '')) + parts.slice(shared).join('/');
  }
  function replacement(path, role) {
    const { source, options } = snapshot();
    const direct = engine.imports(source, filename, true);
    const matches = direct.filter((e) => e.path === path && (!role || role === e.role));
    if (matches.length !== 1) throw Error('Choose a single direct import');
    // The linker provides the UTF-16 range *inside* the quotes. Never search the
    // score for a matching string, which can occur in a comment or title.
    const { start, stop } = matches[0];
    return (candidate) => {
      if (!base.has(candidate) || candidate === filename || candidate === path)
        throw Error('Choose a different score file');
      const specifier = relative(candidate, source.slice(start, stop));
      const code = source.slice(0, start) + specifier + source.slice(stop);
      // Check the whole composition, including override values, local
      // bindings and any pending edits to transitive dependencies.
      const result = preview(code, options);
      if (!result.ok) throw Error(result.message);
      if (!role && direct.some((e) => e.path === candidate))
        throw Error('Choose a role to use the same file twice');
      return code;
    };
  }
  // Yield between compiler checks so a browser can schedule painting and
  // audio callbacks while enumerating alternatives to a large composition.
  function* candidates(path, role) {
    let tryFile;
    try {
      tryFile = replacement(path, role);
    } catch {
      return;
    }
    for (const name of [...base.keys()].sort()) {
      if (name === filename || name === path || !name.endsWith('.mleko')) continue;
      try {
        tryFile(name);
        yield { path: name, ok: true, message: '' };
      } catch (error) {
        yield { path: name, ok: false, message: error.message };
      }
    }
  }
  function choices(path, role) {
    return [...candidates(path, role)];
  }
  function swap(path, candidate, role) {
    const code = replacement(path, role)(candidate);
    edit(filename, code);
    return code;
  }
  return {
    read,
    edit,
    changed: () => [...edits.keys()],
    reset,
    check,
    snapshot,
    project,
    candidates,
    proposedSwap: (path, candidate, role) => replacement(path, role)(candidate),
    choices,
    swap,
  };
}
