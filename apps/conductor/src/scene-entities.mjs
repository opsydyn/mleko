// Physical ranges are UTF-16 offsets into one source file, never into a linked
// score. Each edit returns a proposed file delta for the project compiler.
export function createSceneEntities(files) {
  const actors = [],
    definitions = [],
    anchors = [];
  const paints = ['ice', 'rose', 'gold', 'lime', 'orange', 'cream'];
  const finishes = ['enamel', 'metal', 'pearl', 'neon', 'matte'];
  const convertible = ['sphere', 'box', 'tube', 'cone', 'ring', 'gem', 'petal'];
  const primitives = [...convertible, 'link', 'lathe', 'mesh'];
  const shapes = [...primitives, 'group', 'repeat'];
  const templates = ['Helix', 'Orbit', 'Seed'];
  const dimensions = ['x', 'y', 'z'];
  const fields = new Map(),
    bindings = new Map(),
    types = new Map();
  const colors = ['ink', ...paints];
  const expect = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const slice = ({ path, start, end }) => files[path].slice(start, end);
  const splice = ({ path, start, end }, text) => ({
    [path]: files[path].slice(0, start) + text + files[path].slice(end),
  });

  // Skip whole Milk programs before pairing delimiters. Braces and comments
  // inside shader text, score titles and hex literals have no structural role.
  function scan(text) {
    const list = [],
      stack = [];
    const lexer = /\s+|#[^\r\n]*|"""|"[^"\r\n]*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gu;
    const fence = /^[ \t]*"""[ \t]*$/gm;
    let m;
    while ((m = lexer.exec(text))) {
      const word = m[0];
      if (/^\s|^#/.test(word)) continue;
      if (word === '"""') {
        fence.lastIndex = lexer.lastIndex;
        expect(fence.exec(text), 'Unclosed Milk program');
        lexer.lastIndex = fence.lastIndex;
        continue;
      }
      const token = { word, start: m.index, end: lexer.lastIndex };
      if ('({['.includes(word)) stack.push(token);
      if (')}]'.includes(word)) {
        const open = stack.pop();
        expect(open && '({['.indexOf(open.word) === ')}]'.indexOf(word), 'Unbalanced scene');
        open.close = list.length;
      }
      list.push(token);
    }
    expect(!stack.length, 'Unclosed scene');
    return list;
  }

  // A local Number has no trailing punctuation. Walk one arithmetic expression
  // to find its end, leaving name resolution and argument types to the engine.
  function expression(tokens, i, depth = 0) {
    expect(depth <= 32, 'Expression nested too deeply');
    const peek = () => tokens[i]?.word;
    do {
      while (peek() === '-') i++;
      const word = peek();
      if (word === '(') {
        i = expression(tokens, i + 1, depth + 1);
        expect(peek() === ')', 'Expected a closing parenthesis');
        i++;
      } else {
        expect(word && /^(?:[A-Za-z_]\w*|\d+(?:\.\d+)?)$/.test(word), 'Expected a Number');
        i++;
        if (peek() === '(' && ['sin', 'cos', 'abs', 'min', 'max', 'mix', 'clamp'].includes(word)) {
          do i = expression(tokens, i + 1, depth + 1);
          while (peek() === ',');
          expect(peek() === ')', 'Expected a closing parenthesis');
          i++;
        }
      }
      if (!['+', '-', '*', '/'].includes(peek())) return i;
      i++;
    } while (true);
  }

  function index(path, text) {
    const tokens = scan(text);
    const word = (i) => tokens[i]?.word;
    const span = (i, j = i + 1) => ({ path, start: tokens[i].start, end: tokens[j - 1].end });
    function field(owner, key, range, type = 'number', options, missing) {
      let value = missing ? missing.value : slice(range);
      if (type === 'color') {
        value = value.replaceAll('"', '');
        if (value.startsWith('#')) options = [...options, value];
      }
      const f = { ...range, key, type, value, options, missing: !!missing };
      fields.set(f, missing);
      owner.fields.push(f);
    }
    function args(owner, open, kind) {
      const close = tokens[open].close;
      const used = new Set();
      for (let k = open + 1; k < close; ) {
        if (kind === 'use' && k === open + 1) {
          owner.ref = word(k);
          owner.label = 'use ' + owner.ref;
          k += 2;
          continue;
        }
        const key = word(k);
        used.add(key);
        expect(word(k + 1) === ':', 'Expected a named field');
        const i = k + 2;
        k = i;
        while (k < close && word(k) !== ',') k = (tokens[k].close ?? k) + 1;
        const range = span(i, k);
        if (['at', 'turn', 'size', 'from', 'to'].includes(key) && word(i) === '[') {
          let start = i + 1;
          for (const axis of dimensions) {
            const end = expression(tokens, start);
            field(owner, key + '.' + axis, span(start, end));
            start = end + 1;
          }
        } else if (kind === 'actor' && key === 'ink') field(owner, key, range, 'ink', paints);
        else if (kind === 'actor' && owner.type === 'robot' && key === 'move')
          field(owner, key, range, 'move', ['lock', 'wave', 'stomp', 'reach']);
        else if (primitives.includes(kind) && key === 'color')
          field(owner, key, range, 'color', colors);
        else if (primitives.includes(kind) && key === 'finish')
          field(owner, key, range, 'finish', finishes);
        else if (word(i) !== '[') field(owner, key, range);
        // Vertex and profile arrays remain in Code. Material and transforms
        // still target their own exact ranges on these primitives.
        k++;
      }
      if (kind === 'actor') return;
      const start = tokens[close].start;
      const add = (key, value, axis, type, options) => {
        if (used.has(key)) return;
        field(owner, axis ? key + '.' + axis : key, { path, start, end: start }, type, options, {
          key,
          axis,
          value,
          comma: open + 1 < close,
        });
      };
      if (kind !== 'link') {
        for (const key of ['at', 'turn', 'size'])
          for (const a of dimensions) add(key, key === 'size' ? '1' : '0', a);
        add('scale', '1');
      }
      if (primitives.includes(kind)) {
        add('color', 'ink', null, 'color', colors);
        add('finish', 'enamel', null, 'finish', finishes);
        add('glow', '0');
      }
    }
    function parts(def, open, depth) {
      expect(depth < 12, 'Maximum nesting depth is 12');
      let i = open + 1;
      while (i < tokens[open].close) {
        const kind = word(i);
        const part = { ...span(i), kind, depth, label: kind, fields: [] };
        def.parts.push(part);
        if (kind === 'let') {
          part.label = 'let ' + word(i + 1);
          const end = expression(tokens, i + 5);
          field(part, 'value', span(i + 5, end));
          i = end;
        } else {
          if (kind === 'repeat') {
            field(part, 'count', span(i + 1), 'count');
            part.label = 'repeat ' + word(i + 1) + ' as ' + word(i + 3);
            i += 4;
          } else {
            expect(word(i + 1) === '(', 'Expected a part');
            args(part, i + 1, kind);
            i = tokens[i + 1].close + 1;
          }
          if (kind === 'repeat' || kind === 'group') {
            expect(word(i) === '{', 'Expected a group body');
            parts(def, i, depth + 1);
            i = tokens[i].close + 1;
          }
        }
        part.end = tokens[i - 1].end;
      }
    }
    expect(word(0) === 'score' && word(2) === '{', 'Expected a score');
    for (let i = 3; i < tokens[2].close; ) {
      const token = word(i);
      if (token === 'entity' && ['(', '{'].includes(word(i + 2))) {
        const open = word(i + 2) === '(' ? tokens[i + 2].close + 1 : i + 2;
        expect(word(open) === '{', 'Expected an entity body');
        const def = { ...span(i, tokens[open].close + 1), name: word(i + 1), parts: [] };
        types.set(def, span(i + 1));
        definitions.push(def);
        parts(def, open, 0);
        i = tokens[open].close + 1;
      } else if (token === 'let' && word(i + 2) === ':' && word(i + 3) === 'Entity') {
        const actor = {
          ...span(i, tokens[i + 6].close + 1),
          name: word(i + 1),
          type: word(i + 5),
          fields: [],
        };
        bindings.set(actor, { variable: span(i + 1), type: span(i + 5) });
        actors.push(actor);
        args(actor, i + 6, 'actor');
        i = tokens[i + 6].close + 1;
      } else {
        if (['choreograph', 'swarm'].includes(token) && word(i + 1) === '(')
          anchors.push({ ...span(i), kind: token });
        i = (tokens[i].close ?? i) + 1;
      }
    }
    anchors.push({ ...span(tokens[2].close), kind: 'end' });
  }
  for (const [path, text] of Object.entries(files)) index(path, text);
  const lookup = (name, path) =>
    definitions.find((d) => d.name === name && d.path === path) ??
    definitions.find((d) => d.name === name) ??
    null;
  for (const actor of actors) actor.definition = lookup(actor.type, actor.path);

  function set(f, value) {
    expect(fields.has(f), 'Select a current field');
    let text = String(value).trim();
    if (text === f.value) return { [f.path]: files[f.path] };
    if (f.type === 'color' && /^(?:"#[\da-f]{6}"|#[\da-f]{6})$/i.test(text))
      text = '"' + text.replaceAll('"', '') + '"';
    else if (f.options) expect(f.options.includes(text), 'Choose a valid ' + f.type);
    else if (f.type === 'count')
      expect(
        /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 64,
        'Repeat count must be 1–64'
      );
    else {
      const tokens = scan(text);
      expect(
        tokens[0]?.start === 0 &&
          tokens.at(-1)?.end === text.length &&
          expression(tokens, 0) === tokens.length,
        'Expected one Number expression'
      );
    }
    const missing = fields.get(f);
    if (missing) {
      const { key, axis, comma } = missing;
      if (axis)
        text = '[' + dimensions.map((d) => (d === axis ? text : missing.value)).join(',') + ']';
      text = (comma ? ', ' : '') + key + ': ' + text;
    }
    return splice(f, text);
  }
  function line(text, at) {
    const start = Math.max(text.lastIndexOf('\n', at - 1), text.lastIndexOf('\r', at - 1)) + 1;
    const prefix = text.slice(start, at);
    return { start, pad: prefix.match(/^[ \t]*/)[0], own: /^[ \t]*$/.test(prefix) };
  }
  function insert(path, at, lines, child = false) {
    const text = files[path],
      eol = text.match(/\r\n?|\n/)?.[0] ?? '\n';
    const { start, pad, own } = line(text, at);
    const pos = own ? start : at;
    const code = lines.map((s) => (s ? pad + (child ? '  ' : '') + s : '')).join(eol);
    return splice({ path, start: pos, end: pos }, (own ? '' : eol) + code + eol + (own ? '' : pad));
  }
  function remove(part) {
    expect(
      definitions.some((def) => def.parts.includes(part)),
      'Select a current part'
    );
    const text = files[part.path],
      { start, own } = line(text, part.start);
    const ending = /^[ \t]*(?:\r\n?|\n)/.exec(text.slice(part.end));
    const range = own && ending ? { ...part, start, end: part.end + ending[0].length } : part;
    return splice(range, '');
  }
  function changeShape(part, kind) {
    expect(
      definitions.some((def) => def.parts.includes(part)) &&
        convertible.includes(part.kind) &&
        convertible.includes(kind),
      'Choose two compatible primitives'
    );
    return splice({ ...part, end: part.start + part.kind.length }, kind);
  }
  function add(def, shape, parent = null) {
    expect(types.has(def), 'Select a custom entity');
    expect(shapes.includes(shape), 'Choose a primitive');
    expect(
      !parent || (def.parts.includes(parent) && ['group', 'repeat'].includes(parent.kind)),
      'Insert into a group, repeat or entity'
    );
    const at = (parent ?? def).end - 1;
    if (shape === 'group') {
      return insert(
        def.path,
        at,
        [
          'group(at: [0,0.42,0], turn: [0,beat*42,0]) {',
          '  box(size: [0.18,0.18,0.18], color: ink, finish: metal)',
          '}',
        ],
        true
      );
    }
    if (shape === 'repeat') {
      // A repeat may be added inside another repeat or a scope with locals.
      const names = new Set(slice(def).match(/[A-Za-z_]\w*/g));
      let i = 0;
      while (names.has('copy' + i)) i++;
      const id = 'copy' + i;
      return insert(
        def.path,
        at,
        [
          'repeat 8 as ' + id + ' {',
          '  group(turn: [0,0,' + id + '*45+beat*15]) {',
          '    gem(at: [0,0.64,0], scale: 0.1+0.04*kick, color: ink, finish: pearl)',
          '  }',
          '}',
        ],
        true
      );
    }
    const params = {
      link: 'from: [-0.25,0,0], to: [0.25,0,0], radius: 0.02',
      mesh: 'vertices: [[0,0.22,0],[-0.2,-0.1,0.1],[0.2,-0.1,0.1],[0,-0.1,-0.2]], faces: [[0,1,2],[0,2,3],[0,3,1],[1,3,2]]',
      lathe: 'profile: [[0,-0.2],[0.12,-0.12],[0.17,0],[0.06,0.18],[0,0.2]]',
      ring: 'size: [1.32,1.32,0.32]',
      petal: 'at: [0,0.32,0], size: [0.22,0.55,0.35]',
    };
    const args = params[shape] ?? 'at: [0,0,0], scale: 0.28';
    return insert(def.path, at, [shape + '(' + args + ', color: ink, finish: pearl)'], true);
  }
  function names(input) {
    const id = String(input).trim();
    expect(
      /^[A-Za-z]\w{0,79}$/.test(id),
      'Use a letter followed by letters, digits or underscores'
    );
    const type = id[0].toUpperCase() + id.slice(1);
    const name = id[0].toLowerCase() + id.slice(1);
    expect(
      !definitions.some((d) => d.name === type) && !actors.some((a) => a.name === name),
      'Choose a new Entity name'
    );
    return { name, type };
  }
  function create(input, template = 'Helix', ink = 'ice') {
    const { name, type } = names(input);
    expect(templates.includes(template) && paints.includes(ink), 'Choose a template and ink');
    const place =
      anchors.find((a) => a.kind === 'choreograph') ??
      anchors.find((a) => a.kind === 'swarm') ??
      anchors[0];
    expect(place, 'Choose a scene score');
    const body = {
      Helix: [
        'group(turn: [12+10*sin(beat*27),0,-28+12*sin(beat*18)]) {',
        '  let r : Number = 0.32 + 0.037*sin(beat*90) + 0.04*kick',
        '  repeat 24 as i {',
        '    group(at: [0,i*0.066-0.792,0], turn: [0,i*30+beat*36,0]) {',
        '      let pulse : Number = 0.5 + 0.5*cos(beat*120-i*30)',
        '      link(from: [r,0,0], to: [r*cos(30),0.066,-r*sin(30)], radius: 0.014, color: ink, finish: neon)',
        '      link(from: [-r,0,0], to: [-r*cos(30),0.066,r*sin(30)], radius: 0.014, color: rose, finish: neon)',
        '      sphere(at: [r,0,0], scale: 0.085+0.058*pulse, color: ink, finish: pearl, glow: 0.32*pulse)',
        '      sphere(at: [-r,0,0], scale: 0.085+0.058*(1-pulse), color: rose, finish: pearl, glow: 0.32*(1-pulse))',
        '      link(from: [-r,0,0], to: [r,0,0], radius: 0.008, color: gold, finish: metal)',
        '      gem(at: [0,0,0], turn: [0,0,i*31], scale: 0.052+0.036*pulse, color: cream, finish: neon)',
        '      petal(at: [r+0.086,0,0], turn: [i*20+beat*42,0,-90], size: [0.063,0.17+0.09*pulse,0.12], color: ink, finish: pearl)',
        '      petal(at: [-r-0.086,0,0], turn: [i*20+beat*42,0,90], size: [0.063,0.17+0.09*(1-pulse),0.12], color: rose, finish: pearl)',
        '    }',
        '  }',
        '}',
      ],
      Orbit: [
        'sphere(scale: 0.36+kick*0.08, color: ink, finish: pearl)',
        'repeat 6 as i {',
        '  group(turn: [i*30,beat*15+i*30,beat*48+i*60]) {',
        '    ring(size: [1.5,1.5,0.2], color: ink, finish: metal)',
        '    gem(at: [0,0.68,0], scale: 0.15+0.08*air, color: gold, finish: neon)',
        '  }',
        '}',
      ],
      Seed: ['sphere(at: [0,0,0], scale: 0.67+0.2*kick, color: ink, finish: pearl)'],
    };
    return insert(place.path, place.start, [
      'entity ' + type + ' {',
      ...body[template].map((s) => '  ' + s),
      '}',
      'let ' + name + ' : Entity = ' + type + '(ink: ' + ink + ')',
      '',
    ]);
  }
  function duplicate(actor, input) {
    expect(bindings.has(actor), 'Choose a current actor');
    const { name, type } = names(input);
    const { variable, type: ref } = bindings.get(actor);
    const decl = actor.definition;
    let code = '';
    if (decl) {
      const t = types.get(decl);
      code =
        files[decl.path].slice(decl.start, t.start) +
        type +
        files[decl.path].slice(t.end, decl.end) +
        '\n';
    }
    const text = files[actor.path];
    code +=
      text.slice(actor.start, variable.start) +
      name +
      text.slice(variable.end, ref.start) +
      (decl ? type : actor.type) +
      text.slice(ref.end, actor.end);
    // Keep multi-line indentation from the copied declarations, including
    // comments, while adapting their line endings to the destination.
    const { pad } = line(text, actor.start);
    const lines = code.split(/\r\n?|\n/).map((s) => (s.startsWith(pad) ? s.slice(pad.length) : s));
    return insert(actor.path, actor.start, [...lines, '']);
  }
  // An actor need not be cast to audition it. Build a throwaway input for
  // readEntityScore using the exact same declarations and all use() dependencies.
  function preview(actor) {
    expect(bindings.has(actor), 'Choose a current actor');
    const code = ['score "Preview" {'];
    const seen = new Set();
    function visit(def) {
      if (!def || seen.has(def)) return;
      seen.add(def);
      for (const p of def.parts) if (p.ref) visit(lookup(p.ref, def.path));
      code.push(slice(def));
    }
    visit(actor.definition);
    code.push(slice(actor), 'choreograph(ring, start: ' + actor.name + ') { hold(1beat) }', '}');
    return code.join('\n');
  }
  return {
    actors,
    definitions,
    paints,
    finishes,
    shapes,
    convertible,
    changeShape,
    templates,
    set,
    add,
    remove,
    create,
    duplicate,
    preview,
  };
}
