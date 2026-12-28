// Project the checked choreography onto the physical source files. A section
// override changes only the first morph target. Its duration, shape and
// abstract expression still belong to the imported scene. Each transaction
// returns changed texts for the studio's whole-project compiler check.
export function createSceneCues(files, entry, motion = []) {
  function requireThat(ok, message) {
    if (!ok) throw Error(message);
  }
  function relative(file, ref) {
    requireThat(
      !ref.startsWith('/') && !/[\\:\0?#]/.test(ref),
      'Expected a local scene import'
    );
    const parts = file.split('/').slice(0, -1);
    for (const part of ref.split('/')) {
      if (part === '..') requireThat(parts.pop(), 'Scene import leaves this project');
      else if (part && part !== '.') parts.push(part);
    }
    requireThat(parts.at(-1)?.endsWith('.mleko'), 'Expected a relative .mleko filename');
    return parts.join('/');
  }
  function scan(path) {
    const source = files[path];
    requireThat(
      Object.hasOwn(files, path) && typeof source === 'string',
      'Missing scene ' + path
    );
    // Skip comments and Milk scripts before counting braces. A shader
    // can contain cue-shaped text. Keep offsets in UTF-16 for the editor.
    const tokens = [];
    const lexer = /\s+|#[^\r\n]*|"""|"[^"\r\n]*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gu;
    const fence = /^[ \t]*"""[ \t]*$/gm;
    let m;
    while ((m = lexer.exec(source))) {
      const word = m[0];
      if (/^\s|^#/.test(word)) continue;
      if (word === '"""') {
        fence.lastIndex = lexer.lastIndex;
        requireThat(fence.exec(source), 'Unclosed Milk program');
        lexer.lastIndex = fence.lastIndex;
      }
      tokens.push({ word, path, start: m.index, end: lexer.lastIndex });
    }
    const names = [],
      links = [],
      word = (i) => tokens[i]?.word;
    let depth = 0,
      index,
      child,
      override;
    for (let i = 0; i < tokens.length; i++) {
      const key = word(i);
      if (key === '{') depth++;
      else if (key === '}') depth--;
      else if (depth === 1) {
        if (key === 'import' && word(i + 1) === 'scene' && word(i + 2) === 'from') {
          child = relative(path, word(i + 3).slice(1, -1));
          if (word(i + 4) === 'with')
            override = { section: word(i + 6), token: tokens[i + 8] };
        } else if (key === 'choreograph' && word(i + 1) === '(') index = i;
        else if (key === 'let' && word(i + 2) === ':' && index == null) {
          if (word(i + 3) === 'Entity') names.push(word(i + 1));
          if (word(i + 3) === 'Composite' && word(i + 5) === 'solo') {
            names.push(word(i + 1));
            solos.set(word(i + 1), word(i + 7));
          }
        } else if (
          key === 'bind' &&
          word(i + 2) === '.' &&
          ['morph', 'scatter'].includes(word(i + 3)) &&
          word(i + 4) === '('
        ) {
          links.push({ key: word(i + 1) + '.' + word(i + 3), token: tokens[i + 5] });
        }
      }
    }
    return { path, source, tokens, names, links, index, child, override };
  }
  // A scene may itself import a scene. The outermost override is the one
  // visible in the final score. Inner files cannot name actors in their parent.
  const chain = [],
    solos = new Map(),
    overrides = new Map();
  let doc;
  for (let path = entry; path; ) {
    requireThat(!chain.some((d) => d.path === path), 'Circular scene import');
    doc = scan(path);
    chain.push(doc);
    if (doc.index != null) break;
    const o = doc.override;
    if (o && !overrides.has(o.section)) overrides.set(o.section, o.token);
    path = doc.child;
  }
  requireThat(doc?.index != null, 'Choose a score with a choreograph block');
  const { tokens, source, path, names: actors } = doc;
  const overrideActors = chain.flatMap((d) => d.names);
  const scope = (targetPath) =>
    chain.slice(chain.findIndex((d) => d.path === targetPath)).flatMap((d) => d.names);
  const token = (i) => tokens[i];
  const word = (i) => token(i)?.word;
  let index = doc.index;

  // Read an argument list without splitting nested calls in a Number expression.
  // Leave the beat unit and surrounding comments outside the numeric span.
  function call() {
    const head = token(index++);
    requireThat(word(index) === '(', 'Expected a cue');
    const args = new Map();
    do {
      const delimiter = token(index++);
      let key =
        head.word === 'choreograph' ? 'surface' : head.word === 'hold' ? 'beats' : 'target';
      if (word(index + 1) === ':') {
        key = word(index);
        index += 2;
        if (key === 'into') key = 'target';
        if (key === 'over') key = 'beats';
      }
      const first = token(index);
      let nesting = 0;
      while (token(index) && (nesting > 0 || ![',', ')'].includes(word(index)))) {
        if (word(index) === '(') nesting++;
        if (word(index) === ')') nesting--;
        index++;
      }
      const last = token(index - 1);
      requireThat(first && last.start >= first.start && token(index), 'Unclosed cue');
      const end = key === 'beats' ? first.end : last.end;
      const text = source.slice(first.start, end);
      args.set(key, { path, start: first.start, end, delimiter: delimiter.start, raw: text });
    } while (word(index) === ',');
    const close = token(index++);
    const value = (key, fallback) => args.get(key)?.raw ?? fallback;
    const numeric = (key, fallback) =>
      Number(
        value(key, fallback)
          .toString()
          .replace(/#[^\r\n]*|\s+/g, '')
      );
    return {
      kind: head.word,
      start: head.start,
      end: close.end,
      close: close.start,
      args,
      value,
      numeric,
    };
  }
  const header = call();
  const start = header.value('start'),
    sensitivity = header.numeric('sensitivity', 1),
    folds = header.numeric('folds', 5),
    abstract = header.value('abstract', '0');
  const timed = word(index + 1) === 'on';
  const sections = {},
    calls = new Map(),
    closing = new Map(),
    pairs = new WeakMap();
  if (timed) index++;
  do {
    let section = 'fixed';
    if (timed) {
      requireThat(word(index++) === 'on', 'Expected a musical section');
      section = word(index++);
      requireThat(
        ['buildup', 'drop', 'breakdown'].includes(section),
        'Unknown musical section'
      );
    }
    requireThat(word(index++) === '{', 'Expected a cue sequence');
    let length = 0,
      flock,
      override = overrides.get(section);
    const cues = [];
    while (word(index) !== '}') {
      requireThat(token(index), 'Unclosed cue sequence');
      const c = call(),
        kind = c.kind;
      requireThat(
        ['morph', 'hold', 'explode', 'reassemble'].includes(kind),
        'Unknown choreography cue'
      );
      const overridden = kind === 'morph' && !!override;
      if (overridden) {
        c.args.set('target', { ...override, raw: override.word });
        override = null;
      }
      const target = c.args.get('target');
      const row = {
        kind,
        beat: length,
        beats: c.numeric('beats'),
        start: c.start,
        end: c.end,
        target: target?.raw ?? null,
        override: overridden,
        targetPath: target?.path ?? path,
        targetStart: target?.start,
        targetEnd: target?.end,
        twist: c.numeric('twist', 0),
        count: c.numeric('count', 128),
        spread: c.numeric('spread', 1),
        abstract: c.value('abstract', ''),
      };
      if (kind === 'explode') flock = row;
      if (kind === 'reassemble') {
        requireThat(flock, 'Use explode before reassemble');
        pairs.set(row, flock);
        pairs.set(flock, row);
        flock = null;
      }
      calls.set(row, c);
      cues.push(row);
      length += row.beats;
    }
    sections[section] = { cues, length };
    closing.set(section, token(index++).start);
  } while (timed && word(index) !== '}');

  // Apply edits right-to-left per file, preserving source gaps and offsets.
  function update(edits) {
    const result = {};
    for (const [span, value] of edits.sort(([a], [b]) => b.start - a.start)) {
      const code = result[span.path] ?? files[span.path];
      result[span.path] = code.slice(0, span.start) + value + code.slice(span.end);
    }
    return result;
  }
  const limits = {
    sensitivity: [0.6, 1.5],
    folds: [2, 12, true],
    beats: [0.125, 256],
    twist: [-2, 2],
    spread: [0.2, 2.5],
    count: [8, 2048, true],
  };
  function format(key, value, where = path) {
    requireThat(['string', 'number'].includes(typeof value), 'Enter a value for ' + key);
    const text = String(value).trim();
    if (key === 'start' || key === 'target') {
      requireThat(scope(where).includes(text), 'Choose an actor available in ' + where);
    } else if (key === 'abstract') {
      // The compiler checks the actual math. Keep the edit inside one value.
      requireThat(!/[^\w.()+*/\s,-]/.test(text), 'Expected an abstraction expression');
      let depth = 0;
      for (const ch of text) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        requireThat(
          depth >= 0 && (ch !== ',' || depth > 0),
          'Enter one abstraction expression'
        );
      }
      requireThat(depth === 0, 'Unclosed abstraction expression');
    } else {
      const [min, max, integer] = limits[key];
      requireThat(
        (integer ? /^\d+$/ : /^-?\d+(?:\.\d+)?$/).test(text) && +text >= min && +text <= max,
        key +
          ' must be ' +
          (integer ? 'a whole number ' : '') +
          'between ' +
          min +
          ' and ' +
          max
      );
    }
    return text;
  }
  const keys = {
    choreograph: ['start', 'folds', 'abstract', ...(timed ? ['sensitivity'] : [])],
    hold: ['beats', 'abstract'],
    morph: ['target', 'beats', 'twist', 'abstract'],
    explode: ['target', 'beats', 'count', 'spread', 'abstract'],
    reassemble: ['target', 'beats', 'abstract'],
  };
  // Signal cables reference actual actors, even when a cue uses a solo.
  // Removing their last cue reference requires an explicit, atomic relink.
  // An edit proposes the new actor. A deletion proposes the start actor.
  function relink(removed, proposed, allow) {
    const actor = (name) => solos.get(name) ?? name;
    const target = actor(proposed);
    const survivors = new Set([target]);
    // The native cast also includes actors referenced only by motion keys.
    // Avoid proposing a cable change while the actor still has that role.
    for (const key of motion) if (key.target) survivors.add(key.target);
    for (const item of [header, ...calls.values()]) {
      if (!removed.includes(item))
        survivors.add(actor(item.value(item === header ? 'start' : 'target')));
    }
    const affected = chain[0].links.filter((l) => !survivors.has(l.token.word));
    if (affected.length && !allow) {
      const names = affected.map((l) => l.key + '(' + l.token.word + ')').join(' and ');
      throw Object.assign(
        Error('This would disconnect ' + names + '. Route to ' + target + ' instead?'),
        { retarget: true }
      );
    }
    return affected.map((l) => [l.token, target]);
  }
  function change(c, changes, allowRetarget = false) {
    const edits = [];
    let extra = '';
    for (const [key, value] of Object.entries(changes)) {
      requireThat(keys[c.kind].includes(key), 'Cannot set ' + key + ' for ' + c.kind);
      const old = c.args.get(key);
      if (old && old.raw === String(value)) continue;
      const text = format(key, value, old?.path);
      if ((key === 'target' || key === 'start') && text !== old.raw)
        edits.push(...relink([c], text, allowRetarget));
      if (!text) {
        if (old) edits.push([{ ...old, start: old.delimiter }, '']);
      } else if (old) edits.push([old, text]);
      else extra += ', ' + key + ': ' + text;
    }
    if (extra) edits.push([{ path, start: c.close, end: c.close }, extra]);
    return update(edits);
  }
  function rows(section) {
    requireThat(Object.hasOwn(sections, section), 'Choose a musical section');
    return sections[section].cues;
  }
  function cue(section, i) {
    const list = rows(section);
    requireThat(Number.isInteger(i) && list[i], 'Select a cue');
    return list[i];
  }
  function edit(section, i, changes, retarget = false) {
    return change(calls.get(cue(section, i)), changes, retarget);
  }
  function settings(changes, retarget = false) {
    return change(header, changes, retarget);
  }
  // Holds may move into or out of a burst. Preserve each pair's identity
  // so a reassembly can never be silently assigned a different swarm.
  function validate(sequence) {
    requireThat(sequence.length, 'Keep at least one cue per section');
    const override = sequence.find((c) => c.override);
    requireThat(
      !override || sequence.find((c) => c.kind === 'morph') === override,
      'Keep the imported morph first in this section'
    );
    let flock;
    for (const c of sequence) {
      if (c.kind === 'hold') continue;
      if (c.kind === 'reassemble') {
        requireThat(flock && pairs.get(c) === flock, 'Keep each swarm with its reassembly');
        flock = null;
      } else {
        requireThat(!flock, 'Reassemble the swarm before ' + c.kind);
        if (c.kind === 'explode') flock = c;
      }
    }
    requireThat(!flock, 'Finish the swarm with reassemble');
  }
  const eol = source.match(/\r\n?|\n/)?.[0] ?? '\n';
  const prefix = (at) =>
    source.slice(
      Math.max(source.lastIndexOf('\n', at - 1), source.lastIndexOf('\r', at - 1)) + 1,
      at
    );
  function insert(section, i, kind, changes = {}) {
    const list = rows(section);
    requireThat(
      Number.isInteger(i) && i >= 0 && i <= list.length,
      'Choose an insertion point'
    );
    requireThat(
      ['morph', 'hold', 'explode'].includes(kind),
      'Add an explosion to create a reassembly'
    );
    const lines = [],
      added = [];
    function append(kind, options) {
      for (const key of Object.keys(options))
        requireThat(keys[kind].includes(key), 'Cannot set ' + key + ' for ' + kind);
      const beats = format('beats', options.beats ?? (kind === 'explode' ? 1 : 2)) + 'beat';
      const target =
        kind === 'hold'
          ? ''
          : format(
              'target',
              options.target ??
                (kind === 'reassemble' ? start : (actors.find((a) => a !== start) ?? start))
            );
      const args =
        kind === 'hold'
          ? [beats]
          : [(kind === 'explode' ? 'into: ' : '') + target, 'over: ' + beats];
      if (kind === 'explode') {
        args.push(
          'count: ' + format('count', options.count ?? 128),
          'spread: ' + format('spread', options.spread ?? 1)
        );
      }
      if (options.twist != null) args.push('twist: ' + format('twist', options.twist));
      if (options.abstract != null && String(options.abstract).trim())
        args.push('abstract: ' + format('abstract', options.abstract));
      lines.push(kind + '(' + args.join(', ') + ')');
      added.push({ kind });
    }
    if (kind === 'explode') {
      const { returnTo, returnBeats, ...params } = changes;
      append(kind, params);
      append('reassemble', { target: returnTo, beats: returnBeats });
      pairs.set(added[1], added[0]);
    } else append(kind, changes);
    validate([...list.slice(0, i), ...added, ...list.slice(i)]);
    const at = list[i]?.start ?? closing.get(section);
    const pad = prefix(list[0].start).match(/^[ \t]+$/)?.[0] ?? '      ';
    const lead = prefix(at);
    const ownLine = /^[ \t]*$/.test(lead);
    const pos = ownLine ? at - lead.length : at;
    const block = lines.map((line) => pad + line + eol).join('');
    return update([[{ path, start: pos, end: pos }, (ownLine ? '' : eol) + block]]);
  }
  function remove(section, i, retarget = false) {
    const list = rows(section),
      row = cue(section, i);
    requireThat(!row.override, 'Keep the first morph referenced by the scene import');
    const cut = [row, pairs.get(row)].filter(Boolean);
    validate(list.filter((c) => !cut.includes(c)));
    const edits = cut.map((c) => {
      const lead = prefix(c.start);
      const line = /^[ \t]*(?:\r\n?|\n)/.exec(source.slice(c.end));
      if (/^[ \t]*$/.test(lead) && line)
        return [{ path, start: c.start - lead.length, end: c.end + line[0].length }, ''];
      return [{ path, start: c.start, end: c.end }, ''];
    });
    return update([
      ...edits,
      ...relink(
        cut.map((c) => calls.get(c)),
        start,
        retarget
      ),
    ]);
  }
  function move(section, i, j) {
    const list = rows(section),
      row = cue(section, i),
      next = list.slice();
    cue(section, j);
    next.splice(i, 1);
    next.splice(j, 0, row);
    validate(next);
    return update(
      list.flatMap((c, k) =>
        c === next[k]
          ? []
          : [[{ path, start: c.start, end: c.end }, source.slice(next[k].start, next[k].end)]]
      )
    );
  }
  return {
    path,
    start,
    sensitivity,
    folds,
    abstract,
    startOffset: header.start,
    endOffset: header.end,
    actors,
    overrideActors,
    sections,
    settings,
    edit,
    insert,
    remove,
    move,
  };
}
