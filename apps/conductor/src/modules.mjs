// Closed over the same Blood instance in Node and in the offline player.
// Only the caller supplies files. No module can fetch, evaluate JS, or name
// an absolute path. A project and its source maps live for one transaction.
export function createScoreLinker(wasm, reserve, refreshViews, compileUnit) {
  const encoder = new TextEncoder(),
    decoder = new TextDecoder();
  const header = reserve(Uint8Array, 16384);
  const rows = reserve(Uint32Array, 22);
  const message = reserve(Uint8Array, 512);
  const roles = ['', 'stage', 'weave', 'scene'];
  // See modules.blood and the typed statement dispatch in score.blood.
  const groups = [
    'routes',
    'stage',
    'fabricBind',
    'actor',
    'track',
    'surface',
    'field',
    'fabric',
    'bank',
    'discovery',
    'places',
    'monitor',
    'timeline',
    'preset',
    'conductor',
    'swarm',
    'end',
  ];
  const skipBom = (text) => Number(text.startsWith('\ufeff'));
  const fault = (message, offset = 0) => {
    throw Object.assign(Error(message), { offset });
  };

  function relative(file, path, at) {
    if (!path || path.startsWith('/') || /[\\:\0?#]/.test(path))
      fault('Imports require a local relative .mleko path', at);
    const dir = file.split('/').slice(0, -1);
    for (const piece of path.split('/')) {
      if (piece === '..') {
        if (!dir.length) fault('Import leaves the project directory', at);
        dir.pop();
      } else if (piece && piece !== '.') dir.push(piece);
    }
    const result = dir.join('/');
    if (!result.endsWith('.mleko')) fault('Expected a relative .mleko filename', at);
    return result;
  }

  function declarations(text, filename) {
    if (typeof text !== 'string') fault('Expected score text');
    if (text.length > 524288 || encoder.encode(text).length > 524288)
      fault('Score exceeds 512 KiB');
    if (!/\bimport\b/.test(text)) return [];
    const skip = skipBom(text);
    refreshViews();
    const { written } = encoder.encodeInto(text.slice(skip), header.view);
    const result = wasm.mleko_imports(
      header.ptr,
      written,
      rows.ptr,
      rows.size,
      message.ptr,
      message.size
    );
    refreshViews();
    const position = (byte) => skip + decoder.decode(header.view.subarray(0, byte)).length;
    if (result)
      fault(
        decoder.decode(message.view.subarray(0, message.view.indexOf(0))),
        position(result - 1)
      );
    const edges = [];
    for (let i = 0; i < rows.view[0]; i++) {
      const row = rows.view.subarray(1 + 7 * i, 8 + 7 * i);
      const [at, start, stop, key, value, end] = Array.from(row.subarray(1), position);
      const word = (pos) => text.slice(pos).match(/^\w+/)[0];
      edges.push({
        role: roles[row[0]],
        path: relative(filename, text.slice(start, stop), start),
        start,
        stop,
        at,
        end,
        option: row[4] ? { name: word(key), at: value, value: word(value) } : null,
      });
    }
    return edges;
  }
  function imports(text, filename = 'main.mleko', ranges = false) {
    return declarations(text, filename).map(({ role, path, start, stop }) =>
      ranges ? { role, path, start, stop } : { role, path }
    );
  }

  // A fragment retains the physical source and UTF-16 range that produced it.
  // Slicing an already linked module preserves the complete chain of origins.
  class Source {
    constructor(runs) {
      this.runs = runs;
      this.text = runs.map((r) => r.text).join('');
    }
    static join(items) {
      return new Source(items.flatMap((item) => item.runs));
    }
    slice(start, end = this.text.length) {
      const out = [];
      let offset = 0;
      for (const r of this.runs) {
        const a = Math.max(0, start - offset),
          b = Math.min(r.text.length, end - offset);
        if (b > a) out.push({ file: r.file, from: r.from + a, text: r.text.slice(a, b) });
        offset += r.text.length;
        if (offset >= end) break;
      }
      return new Source(out);
    }
    replace(token, fragment) {
      return Source.join([this.slice(0, token.at), fragment, this.slice(token.end)]);
    }
    locate(at, end = false) {
      for (const r of this.runs) {
        if (at < r.text.length || (end && at === r.text.length))
          return { file: r.file, offset: r.from + at };
        at -= r.text.length;
      }
      const last = this.runs.at(-1);
      return { file: last.file, offset: last.from + last.text.length };
    }
  }
  const literal = (file, from, text) => new Source([{ file, from, text }]);
  // Tokens constrain edits to fields in a known, type-checked statement.
  // No identifier substitution in unrelated code, comments or Milk blocks.
  const tokens = (source) =>
    Array.from(source.text.matchAll(/#[^\r\n]*|"[^"\r\n]*"|\w+|[^\s]/gu))
      .filter((m) => m[0][0] !== '#')
      .map((m) => ({ word: m[0], at: m.index, end: m.index + m[0].length }));
  function argument(stmt, name, value) {
    const list = tokens(stmt);
    const i = list.findIndex((t, k) => t.word === name && list[k + 1]?.word === ':');
    if (i >= 0) return stmt.replace(list[i + 2], value);
    const close = list.find((t) => t.word === ')');
    const { file, offset } = value.locate(0);
    return stmt.replace(
      { at: close.at, end: close.at },
      Source.join([literal(file, offset, ', ' + name + ': '), value])
    );
  }
  function firstArg(stmt, binding) {
    const list = tokens(stmt);
    const i = list.findIndex((t) => t.word === '(');
    return stmt.replace(list[i + 1], binding);
  }
  function firstMorph(stmt, section, actor, fail) {
    const list = tokens(stmt);
    const at = list.findIndex((t, i) => t.word === 'on' && list[i + 1]?.word === section);
    if (at >= 0) {
      for (let i = at + 3; i < list.length && list[i].word !== '}'; i++)
        if (list[i].word === 'morph' && list[i + 1]?.word === '(')
          return stmt.replace(list[i + 2], actor);
    }
    fail('The imported scene has no morph in ' + section);
  }
  function parts(source, index) {
    const data = [];
    for (let i = 0; i < index.length - 1; i++) {
      const { at, group } = index[i],
        end = index[i + 1].at;
      if (end > at) data.push({ kind: groups[group], code: source.slice(at, end) });
    }
    return data;
  }
  function binding(part) {
    const name = tokens(part.code)[1];
    return part.code.slice(name.at, name.end);
  }

  function compile(text, settings, expose = false) {
    const { files = {}, filename = 'main.mleko', preview = false, images, archiveOnly } = settings;
    const entries = new Map(),
      origins = new Map(),
      stack = [],
      cache = new Map(),
      manifest = [];
    const unitOptions = { images, archiveOnly };
    let size = 0;
    function problem(file, offset, message) {
      const physical = entries.get(file) ?? '';
      const lines = physical.slice(skipBom(physical), offset).split(/\r\n|\n|\r/);
      const line = lines.length,
        column = [...lines.at(-1)].length + 1;
      const error = { ok: false, file, line, column, offset, message };
      if (file !== filename) {
        error.message = file + ':' + line + ':' + column + ' · ' + message;
        error.rootOffset = origins.get(file) ?? 0;
      }
      throw Object.assign(Error(error.message), { diagnostic: error });
    }
    function visit(file, raw, root = false) {
      if (cache.has(file)) return cache.get(file);
      if (typeof raw !== 'string') problem(file, 0, 'Expected score text');
      entries.set(file, raw);
      if (entries.size > 32) problem(file, 0, 'Project exceeds 32 files');
      if (raw.length > 524288) problem(file, 0, 'Score exceeds 512 KiB');
      size += encoder.encode(raw).length;
      if (size > 2097152) problem(file, 0, 'Project exceeds 2 MiB');
      let edges;
      try {
        edges = declarations(raw, file);
      } catch (e) {
        problem(file, e.offset ?? 0, e.message);
      }
      const frame = { file };
      stack.push(frame);
      const actual = literal(file, 0, raw);
      let source = actual,
        mapWeave = () => {};
      if (edges.length) {
        const slots = {};
        for (const edge of edges) {
          const { role, path } = edge;
          if (!origins.has(path)) origins.set(path, root ? edge.at : origins.get(file));
          if (stack.some((s) => s.file === path))
            problem(
              file,
              edge.at,
              'Import cycle ' + [...stack.map((s) => s.file), path].join(' → ')
            );
          const code =
            files instanceof Map
              ? files.get(path)
              : Object.hasOwn(files, path)
                ? files[path]
                : undefined;
          if (typeof code !== 'string') problem(file, edge.at, 'Missing import ' + path);
          manifest.push(Object.freeze({ role, path }));
          const dep = visit(path, code);
          const supported =
            role === 'stage'
              ? dep.plan.rows
              : role === 'weave'
                ? dep.plan.weave
                : dep.plan.milk || dep.plan.swarm;
          if (!supported) problem(file, edge.at, path + ' does not provide ' + role);
          slots[role] = { ...dep, edge };
        }
        ({ source, mapWeave } = compose(actual, file, edges, slots, (at, msg) =>
          problem(file, at, msg)
        ));
      }
      const index = [];
      const project = edges.length ? { imports: Object.freeze([...manifest]), mapWeave } : null;
      const plan = compileUnit(source.text, {
        ...unitOptions,
        preview: !root || preview || expose,
        inspect: root ? null : index,
        project,
      });
      if (!plan.ok) {
        if (root && !edges.length) return { plan };
        const { file: origin, offset } = source.locate(plan.offset);
        problem(origin, offset, plan.message);
      }
      const result = { plan, source, parts: parts(source, index) };
      cache.set(file, result);
      stack.pop();
      return result;
    }
    try {
      const result = visit(filename, text, true);
      if (!result.plan.ok || !expose) return result.plan;
      return { ok: true, source: result.source.text, imports: result.plan.imports ?? [] };
    } catch (e) {
      if (e.diagnostic) return e.diagnostic;
      throw e;
    }
  }

  function compose(entry, file, edges, slots, fail) {
    const { weave, scene } = slots;
    const stage = slots.stage ?? scene;
    const body = edges.at(-1).end;
    const rest = entry.slice(body);
    const list = tokens(rest);
    const close = list.at(-1);
    if (close?.word !== '}') fail(entry.text.length, 'Expected a closing score brace');
    const before = [],
      after = [];
    const newline = literal(file, body, '\n');
    const push = (items, code) => items.push(code, newline);
    const replaceValue = (edge) =>
      entry.slice(edge.option.at, edge.option.at + edge.option.value.length);
    const take = (module, kind) => module?.parts.find((p) => p.kind === kind);
    const shared = take(stage ?? weave, 'track');
    if (!shared) fail(edges[0].at, 'A composition needs a Track');
    const track = binding(shared);
    push(before, shared.code);
    if (stage) {
      // A grid-only styles block supplies the Rest clock. It has no genre
      // routes to rebind. An explicit local styles block takes precedence.
      const inheritGrid = stage.plan.rest && stage.plan.grid && !stage.plan.styles &&
        !list.some((t, i) => t.word === 'styles' && list[i+1]?.word === '{');
      for (const { kind, code } of stage.parts) {
        if (inheritGrid && kind === 'routes' && tokens(code)[0]?.word === 'styles')
          push(before, code);
        if (kind === 'stage') push(before, code);
        if (kind === 'surface')
          push(
            before,
            slots.stage?.edge.option ? argument(code, 'lines', replaceValue(stage.edge)) : code
          );
      }
    }

    // Local discovery and placement directives are authored in the small
    // entry file. They must precede the remaining body, so edits are grouped
    // and can round-trip without rewriting an imported file.
    let cursor = 0;
    const directive = (kind) => {
      if (!weave || list[cursor]?.word !== kind) return null;
      const start = list[cursor].at;
      let end = cursor + 1;
      while (end < list.length && list[end].word !== ')') end++;
      if (end === list.length) fail(body + start, 'Unclosed ' + kind + ' directive');
      const code = rest.slice(start, list[end].end);
      cursor = end + 1;
      return code;
    };
    const custom = directive('discover'),
      pins = [];
    while (weave && list[cursor]?.word === 'place') pins.push(directive('place'));
    const keyOf = (code) => {
      const t = tokens(code);
      return Number(t[t.findIndex((x, i) => x.word === 'key' && t[i + 1]?.word === ':') + 2]?.word);
    };
    const pinned = new Set(pins.map(keyOf)),
      inherited = [];
    if (weave) {
      for (const { kind, code } of weave.parts) {
        if (kind === 'field' || kind === 'bank') push(before, firstArg(code, track));
        if (kind === 'fabricBind') push(before, code);
        if (kind === 'fabric')
          push(
            before,
            weave.edge.option ? argument(code, 'threads', replaceValue(weave.edge)) : code
          );
        if (kind === 'monitor') push(after, code);
      }
      const defaults = take(weave, 'discovery')?.code;
      if (custom || defaults) push(before, custom ?? defaults);
      const placements = take(weave, 'places')?.code;
      if (placements) {
        const t = tokens(placements);
        for (let i = 0; i < t.length; i++)
          if (t[i].word === 'place') {
            const start = t[i].at;
            while (i < t.length && t[i].word !== ')') i++;
            const code = placements.slice(start, t[i].end);
            const key = keyOf(code);
            if (!pinned.has(key)) {
              inherited.push(key);
              push(before, code);
            }
          }
      }
      for (const pin of pins) push(before, pin);
    }
    if (scene) {
      const surface = take(stage, 'surface');
      const { option } = scene.edge;
      if (option && !take(scene, 'timeline'))
        fail(option.at, 'This scene has no choreograph block');
      for (const { kind, code } of scene.parts) {
        if (kind === 'preset' || kind === 'actor') push(before, code);
        if (kind === 'conductor') push(after, code);
        if (kind === 'timeline' || kind === 'swarm') {
          if (!surface) fail(scene.edge.at, 'A scene needs a stage surface');
          let selected = firstArg(code, binding(surface));
          if (option && kind === 'timeline')
            selected = firstMorph(selected, option.name, replaceValue(scene.edge), (message) =>
              fail(option.at, message)
            );
          push(after, selected);
        }
      }
    }
    const source = Source.join([
      entry.slice(0, edges[0].at),
      newline,
      ...before,
      rest.slice(list[cursor].at, close.at),
      newline,
      ...after,
      rest.slice(close.at),
    ]);
    function mapWeave(plan) {
      // The decoded bank name comes from the linked program. Editor ranges
      // always point into the actual entry, even with UTF-8 comments and CRLF.
      if (weave) {
        // A directive written later in the body could have passed the plain
        // score grammar, but would create a second editor insertion point.
        if (plan.discovery && !custom && !take(weave, 'discovery'))
          fail(
            source.locate(plan.discoveryStart).offset,
            'Put discover immediately after the imports'
          );
        if (!pins.length && !inherited.length && plan.positions.some((p) => p !== null))
          fail(
            source.locate(plan.placementStart).offset,
            'Group place directives after the imports and discover'
          );
        plan.discoveryStart = body + list[0].at;
        plan.discoveryEnd = custom
          ? custom.locate(custom.text.length, true).offset
          : plan.discoveryStart;
        plan.inheritedDiscovery = !custom;
        plan.inheritedPins = Object.freeze(inherited);
        plan.placementStart = pins.length ? pins[0].locate(0).offset : body + list[cursor].at;
        plan.placementEnd = pins.length
          ? pins.at(-1).locate(pins.at(-1).text.length, true).offset
          : plan.placementStart;
      } else {
        for (const at of ['discoveryStart', 'discoveryEnd', 'placementStart', 'placementEnd'])
          plan[at] = source.locate(plan[at], at.endsWith('End')).offset;
      }
    }
    return { source, mapWeave };
  }
  return { compile, imports };
}
