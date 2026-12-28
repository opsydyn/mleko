// A typed, data-only extension to the existing .mleko score. It produces
// scene graphs for the host and a source-mapped score for the fixed Wasm ABI.
export function readEntityScore(source, milk = null, catalogue = [], presetAt) {
  const tokens = [];
  const grammar = /\s+|#[^\n\r]*|"[^"\n\r]*"?|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gu;
  for (const m of source.matchAll(grammar)) {
    if (/^\s|^#/.test(m[0])) continue;
    tokens.push({ value: m[0], at: m.index, end: m.index + m[0].length });
  }
  const eof = { value: '', at: source.length, end: source.length };
  let pos = 0,
    steps = 0,
    slots = 0,
    depth = 0;
  const token = (k = 0) => tokens[pos + k] || eof,
    peek = (k = 0) => token(k).value;
  class Fault extends Error {
    constructor(message, at) {
      super(message);
      this.at = at;
    }
  }
  function fail(message, where = token()) {
    throw new Fault(message, where.sourceOffset ?? where.at);
  }
  function take(s) {
    if (peek() !== s) return false;
    pos++;
    return true;
  }
  function need(s) {
    if (!take(s)) fail('Expected `' + s + '`');
  }
  function name() {
    if (!/^[A-Za-z_]\w{0,79}$/.test(peek())) fail('Expected an identifier');
    return tokens[pos++].value;
  }
  function literal(low, high, integer = false) {
    const t = token(),
      sign = take('-') ? -1 : 1;
    if (!(integer ? /^\d+$/ : /^\d+(?:\.\d+)?$/).test(peek()))
      fail(integer ? 'Expected a whole number' : 'Expected a numeric literal');
    if (peek().length > 80) fail('Token exceeds 80 bytes');
    const x = sign * Number(tokens[pos++].value);
    if (!(x >= low && x <= high)) fail('Value must be between ' + low + ' and ' + high, t);
    return x;
  }
  const defs = new Map(),
    actors = new Map(),
    forms = new Map(),
    order = [],
    edits = [];
  const builtins = ['robot', 'butterfly', 'prism'];
  const paints = ['gold', 'lime', 'ice', 'cream', 'orange', 'rose'];
  const signals = [
    'beat',
    'time',
    'bass',
    'air',
    'kick',
    'touch',
    'pan',
    'flight',
    'energy',
    'tension',
    'strength',
  ];
  const ops = new Map([
    ['sin', [1, (x) => Math.sin((x * Math.PI) / 180)]],
    ['cos', [1, (x) => Math.cos((x * Math.PI) / 180)]],
    ['abs', [1, Math.abs]],
    ['min', [2, Math.min]],
    ['max', [2, Math.max]],
    ['clamp', [3, (x, l, h) => Math.max(l, Math.min(h, x))]],
    ['mix', [3, (a, b, t) => a + (b - a) * t]],
  ]);
  const prec = new Map([
    ['+', 1],
    ['-', 1],
    ['*', 2],
    ['/', 2],
  ]);
  const bound = (x) => (Number.isFinite(x) ? Math.max(-1e7, Math.min(1e7, x)) : 0);
  function variable(env) {
    const t = token(),
      s = name();
    if (signals.includes(s) || ops.has(s) || env.has(s))
      fail('Duplicate or reserved variable `' + s + '`', t);
    return s;
  }
  // Expressions are parsed once into closed operations over numeric slots.
  // No JS, Wasm or shader source is compiled from an authored expression.
  function expression(env, priority = 0, nesting = 0) {
    if (nesting > 24) fail('Expression exceeds 24 levels');
    let left;
    const t = token(),
      rec = (p = 0) => expression(env, p, nesting + 1);
    steps++;
    if (take('-')) {
      const f = rec(3);
      left = (s) => -f(s);
    } else if (take('(')) {
      left = rec();
      need(')');
    } else if (/^\d/.test(peek())) {
      const value = literal(0, 100000);
      left = () => value;
    } else {
      if (!/^[A-Za-z_]/.test(peek())) fail('Expected a Number');
      const id = name();
      if (ops.has(id)) {
        const [arity, fn] = ops.get(id);
        const args = [];
        need('(');
        for (let k = 0; k < arity; k++) {
          if (k) need(',');
          args.push(rec());
        }
        need(')');
        left = (s) => bound(fn(...args.map((a) => a(s))));
      } else if (env === null) {
        if (!signals.includes(id) && !musical.includes(id))
          fail('Unknown musical signal ' + id, t);
        left = (s) => s[id];
      } else if (signals.includes(id)) left = (s) => s[id];
      else if (env.has(id)) {
        const slot = env.get(id);
        left = (s) => s.vars[slot];
      } else fail('Unknown Number `' + id + '`', t);
    }
    let chain = 0;
    while ((prec.get(peek()) ?? 0) > priority) {
      if (++chain > 48) fail('Split long expressions into local numbers');
      const op = tokens[pos++].value,
        a = left,
        b = rec(prec.get(op));
      if (op === '+') left = (s) => bound(a(s) + b(s));
      if (op === '-') left = (s) => bound(a(s) - b(s));
      if (op === '*') left = (s) => bound(a(s) * b(s));
      if (op === '/')
        left = (s) => {
          const d = b(s);
          return Math.abs(d) < 1e-8 ? 0 : bound(a(s) / d);
        };
    }
    return left;
  }
  function vector(env) {
    if (!take('[')) fail('Expected a Vec3 such as [1, 1, 1]');
    const a = expression(env);
    need(',');
    const b = expression(env);
    need(',');
    const c = expression(env);
    need(']');
    return (s) => [a(s), b(s), c(s)];
  }
  function tuples(width, low, high, min, max, integer = false) {
    const result = [];
    need('[');
    do {
      if (result.length >= max) fail('At most ' + max + ' entries are allowed');
      const row = [];
      need('[');
      for (let j = 0; j < width; j++) {
        if (j) need(',');
        row.push(literal(low, high, integer));
      }
      need(']');
      result.push(row);
    } while (take(','));
    if (result.length < min) fail('Expected at least ' + min + ' entries');
    need(']');
    return result;
  }
  // Bind declared Number parameters in the caller's lexical scope. Inserting
  // a numeric assignment before the shared body lets a repeat vary each copy.
  function parameter(def, key, env, where) {
    if (!def.params.has(key)) fail('Unknown ' + def.name + ' parameter `' + key + '`', where);
    const start = steps,
      value = expression(env);
    return {
      kind: 'let',
      slot: def.params.get(key),
      value,
      cost: steps - start + 1,
      sourceOffset: where.at,
    };
  }
  function bind(def, args, where) {
    for (const key of def.params.keys()) {
      if (!args.has(key))
        fail('Missing Number parameter `' + key + '` for ' + def.name, where);
    }
    return args.size ? [...args.values(), ...def.body] : def.body;
  }
  const shapes = [
    'sphere',
    'box',
    'tube',
    'link',
    'cone',
    'ring',
    'gem',
    'petal',
    'lathe',
    'mesh',
  ];
  const finishes = ['enamel', 'metal', 'pearl', 'neon', 'matte'];
  function node(env) {
    const start = token(),
      kind = name();
    const item = { kind, sourceOffset: start.at };
    if (kind === 'let') {
      const id = variable(env);
      need(':');
      need('Number');
      need('=');
      item.value = expression(env);
      item.slot = slots++;
      env.set(id, item.slot);
      return item;
    }
    if (kind === 'repeat') {
      item.count = literal(1, 64, true);
      need('as');
      const scope = new Map(env),
        id = variable(env);
      item.slot = slots++;
      scope.set(id, item.slot);
      item.body = block(scope);
      return item;
    }
    const group = kind === 'group' || kind === 'use';
    let part;
    const args = new Map();
    if (!group && !shapes.includes(kind)) fail('Unknown shape `' + kind + '`', start);
    need('(');
    if (kind === 'use') {
      const ref = token(),
        id = name();
      if (!defs.has(id))
        fail('Use an entity declared earlier. Unknown entity `' + id + '`', ref);
      part = defs.get(id);
      if (peek() !== ')') need(',');
    }
    const seen = new Set();
    if (peek() !== ')')
      do {
        const k = token(),
          key = name();
        if (seen.has(key)) fail('Duplicate property `' + key + '`', k);
        seen.add(key);
        need(':');
        if (part?.params.has(key)) args.set(key, parameter(part, key, env, k));
        else if (kind === 'link' && ['from', 'to'].includes(key)) item[key] = vector(env);
        else if (kind === 'link' && key === 'radius') item.radius = expression(env);
        else if (kind === 'link' && ['at', 'turn', 'size', 'scale'].includes(key))
          fail('Place a link with from, to and radius', k);
        else if (['at', 'turn', 'size'].includes(key)) item[key] = vector(env);
        else if (key === 'scale' || (!group && key === 'glow')) item[key] = expression(env);
        else if (key === 'color' && !group) {
          if (
            !paints.includes(peek()) &&
            peek() !== 'ink' &&
            !/^"#[0-9a-f]{6}"$/i.test(peek())
          )
            fail('Expected a Color such as ink, gold or "#24dbee"');
          item.color = tokens[pos++].value.replaceAll('"', '');
        } else if (key === 'finish' && !group) {
          if (!finishes.includes(peek())) fail('Choose enamel, metal, pearl, neon or matte');
          item.finish = finishes.indexOf(name());
        } else if (key === 'profile' && kind === 'lathe') {
          item.profile = tuples(2, -4, 4, 2, 24);
          if (item.profile.some(([r]) => r < 0) || !item.profile.some(([r]) => r > 0))
            fail('A profile needs non-negative radii and at least one positive radius', k);
        } else if (key === 'vertices' && kind === 'mesh')
          item.vertices = tuples(3, -4, 4, 3, 128);
        else if (key === 'faces' && kind === 'mesh')
          item.faces = tuples(3, 0, 127, 1, 128, true);
        else fail('Unknown ' + kind + ' property `' + key + '`', k);
      } while (take(','));
    need(')');
    if (kind === 'link' && (!item.from || !item.to || !item.radius))
      fail('link needs from, to and radius', start);
    if (kind === 'lathe' && !item.profile) fail('lathe needs a profile', start);
    if (kind === 'mesh') {
      if (!item.faces || !item.vertices) fail('mesh needs vertices and faces', start);
      if (
        item.faces.some(
          (f) => f.some((i) => i >= item.vertices.length) || new Set(f).size !== 3
        )
      )
        fail('Each face needs three distinct vertex indices in range', start);
    }
    if (kind === 'group') item.body = block(new Map(env));
    if (part) item.body = bind(part, args, start);
    return item;
  }
  function block(env) {
    need('{');
    if (++depth > 12) fail('Maximum nesting depth is 12');
    const body = [];
    while (!take('}')) {
      if (!peek()) fail('Missing closing brace in entity');
      const prev = steps,
        part = node(env);
      part.cost = steps - prev + 1;
      body.push(part);
    }
    depth--;
    return body;
  }
  // Prove bounds before allocating any geometry or replacing a live plan.
  function measure(body, where) {
    let parts = 0,
      work = 0,
      vertices = 0;
    function walk(nodes, n) {
      if (n > 12) fail('Entity expansion exceeds 12 levels', where);
      for (const item of nodes) {
        work += item.cost + (item.count ?? 0);
        if (work > 32000) fail('Entity expansion exceeds its operation budget', item);
        if (item.body) for (let k = 0; k < (item.count ?? 1); k++) walk(item.body, n + 1);
        else if (item.kind !== 'let') {
          parts++;
          if (parts > 256) fail('At most 256 visible parts per entity', item);
          vertices += item.profile
            ? item.profile.length * 41
            : item.faces
              ? item.faces.length * 3
              : 561;
          if (vertices > 150000) fail('Entity exceeds its vertex budget', item);
        }
      }
    }
    walk(body, 1);
    if (!parts) fail('An entity needs at least one visible part', where);
    return parts;
  }
  const edit = (start, end, str, origin = start) => edits.push({ start, end, str, origin });
  function declaration() {
    const start = token();
    need('entity');
    const at = token(),
      id = name();
    if (defs.has(id) || builtins.includes(id))
      fail('Duplicate or reserved entity `' + id + '`', at);
    const params = new Map();
    if (take('(')) {
      if (peek() !== ')')
        do {
          const t = token(),
            key = variable(params);
          if (['at', 'turn', 'scale', 'size', 'ink'].includes(key))
            fail('Reserved parameter `' + key + '`', t);
          need(':');
          need('Number');
          params.set(key, slots++);
        } while (take(','));
      need(')');
    }
    const body = block(new Map(params));
    defs.set(id, { name: id, body, params, parts: measure(body, at), slots });
    edit(start.at, token(-1).end, ' @template ' + id + ' ', at.at);
  }
  function actor(id) {
    const start = token(),
      type = name();
    if (!defs.has(type)) fail('Unknown entity `' + type + '`. Declare it before use.', start);
    need('(');
    need('ink');
    need(':');
    if (!paints.includes(peek())) fail('Choose cream, orange, ice, rose, lime or gold');
    const color = name(),
      def = defs.get(type),
      args = new Map();
    while (take(',')) {
      const t = token(),
        key = name();
      if (args.has(key)) fail('Duplicate argument `' + key + '`', t);
      need(':');
      args.set(key, parameter(def, key, new Map(), t));
    }
    need(')');
    const body = bind(def, args, start);
    actors.set(id, args.size ? { ...def, body, parts: measure(body, start) } : def);
    // Keep the template reference in the lowered code. Blood checks its
    // kind and emits the native custom-actor tag and the actual ink.
    edit(start.at, token(-1).end, '@actor(' + type + ', ink: ' + color + ')');
  }
  // Read only the binding and scheduling information needed to match
  // geometry to the Wasm plan. Blood still validates the original grammar.
  // A null slot means a name that will be checked by the engine.
  function match(...pattern) {
    if (!pattern.every((word, i) => (word === null ? !!peek(i) : peek(i) === word)))
      return false;
    pos += pattern.length;
    return true;
  }
  function composite(id) {
    const start = token(),
      solo = take('solo');
    if (solo) {
      need('(');
      const refToken = token(),
        ref = name();
      need(')');
      forms.set(id, { ref, solo: true });
      edit(start.at, refToken.at, 'assemble(mirrorball, from: ');
      edit(refToken.end, token(-1).end, ', count: 48)');
    } else if (match('assemble', '(', null, ',', 'from', ':')) {
      forms.set(id, { ref: peek(), solo: false });
    }
  }
  // A choreography names ordinary Entity bindings (or existing solos). Give
  // each unique actor one slot in the unchanged Blood form table. The timing
  // track is addressed by beat, so seeking never replays previous events.
  let timeline, deferred;
  const entities = new Set();
  function choreography() {
    const where = token();
    if (timeline || order.length) fail('Use one choreograph or swarm instruction per score');
    need('choreograph');
    need('(');
    const at = token(),
      surface = name();
    const roster = new Map(),
      bindings = [];
    const existing = new Set(tokens.map((t) => t.value));
    let serial = 0;
    function role() {
      const t = token();
      return bindRole(name(), t);
    }
    function bindRole(id, t) {
      const form = forms.get(id);
      const ref = form?.solo ? form.ref : id;
      if (!entities.has(ref)) fail('Expected an earlier Entity or solo for `' + id + '`', t);
      if (!roster.has(ref)) {
        if (roster.size === 8) fail('Use at most 8 actors in one choreography', t);
        roster.set(ref, roster.size);
        let slot = id;
        if (!form) {
          const solo = [...forms].find(([, f]) => f.solo && f.ref === ref);
          if (solo) {
            order.push(solo[0]);
            return roster.get(ref);
          }
          do slot = '_cue' + serial++;
          while (existing.has(slot));
          bindings.push(
            'let ' + slot + ' : Composite = assemble(mirrorball, from: ' + ref + ', count: 48)'
          );
          forms.set(slot, { ref, solo: true });
        }
        order.push(slot);
      }
      return roster.get(ref);
    }
    function beats() {
      const n = literal(0.125, 256);
      need('beat');
      return n;
    }
    function level() {
      const t = token(),
        i = pos,
        v = expression(new Map());
      if (
        (pos - i === 1 && /^\d/.test(t.value) && Number(t.value) > 1) ||
        (pos - i === 2 && t.value === '-' && /^\d/.test(tokens[i + 1].value))
      )
        fail('Abstract ranges from 0 to 1', t);
      return v;
    }
    function options(read) {
      const seen = new Set();
      while (!take(')')) {
        need(',');
        const t = token(),
          key = name();
        need(':');
        if (seen.has(key)) fail('Duplicate argument `' + key + '`', t);
        seen.add(key);
        if (!read(key)) fail('Unexpected cue argument `' + key + '`', t);
      }
    }
    need(',');
    need('start');
    need(':');
    const start = role();
    let loop,
      sensitivity,
      initial = () => 0,
      folds = 5;
    options((key) => {
      if (key === 'loop') {
        if (!['true', 'false'].includes(peek())) fail('Choose true or false');
        loop = name() === 'true';
      } else if (key === 'abstract') initial = level();
      else if (key === 'sensitivity') sensitivity = literal(0.6, 1.5);
      else if (key === 'folds') folds = literal(2, 12, true);
      else return false;
      return true;
    });
    let countCues = 0;
    function sequence(body, amount) {
      const cues = [];
      let flock = null,
        length = 0;
      need('{');
      while (!take('}')) {
        if (!peek()) fail('Missing closing brace in choreography');
        const t = token(),
          kind = name();
        if (kind === 'on') fail('Keep section handlers separate from fixed cues', t);
        if (++countCues > 64) fail('Use at most 64 cues', t);
        if (!['hold', 'morph', 'explode', 'reassemble'].includes(kind))
          fail('Choose hold, morph, explode or reassemble', t);
        if (flock && (kind === 'morph' || kind === 'explode'))
          fail('Reassemble the swarm before ' + kind, t);
        if (!flock && kind === 'reassemble') fail('Use explode before reassemble', t);
        need('(');
        const from = body;
        let duration,
          twist = 0,
          dest = body,
          count = 128,
          spread = 1,
          member = body;
        const before = amount;
        if (kind === 'hold') duration = beats();
        else if (kind === 'explode') {
          need('into');
          need(':');
          member = role();
        } else dest = role();
        options((key) => {
          if (key === 'over' && kind !== 'hold') duration = beats();
          else if (key === 'abstract') amount = level();
          else if (kind === 'morph' && key === 'twist') twist = literal(-2, 2);
          else if (kind === 'explode' && key === 'spread') spread = literal(0.2, 2.5);
          else if (kind === 'explode' && key === 'count') count = literal(8, 2048, true);
          else return false;
          return true;
        });
        if (!duration) fail('Supply a duration such as over: 2beat', t);
        if (kind === 'explode') flock = { member, count, spread };
        cues.push({
          kind,
          start: length,
          over: duration,
          from,
          to: dest,
          flock,
          twist,
          before,
          after: amount,
        });
        length += duration;
        body = dest;
        if (kind === 'reassemble') flock = null;
      }
      if (!cues.length) fail('A choreography needs a cue', where);
      if (flock) fail('Finish the swarm with reassemble', token(-1));
      if (loop && body !== start) fail('A loop must return to the starting entity', token(-1));
      if (loop && cues.at(-1).before === cues.at(-1).after) cues.at(-1).after = initial;
      return Object.freeze({
        cues: Object.freeze(
          cues.map((c) => {
            if (c.flock) Object.freeze(c.flock);
            return Object.freeze(c);
          })
        ),
        length,
      });
    }
    if (peek() === '{' && peek(1) === 'on') {
      if (loop !== undefined) fail('Section handlers follow the track. Remove loop', where);
      need('{');
      const reactions = {};
      while (!take('}')) {
        if (!take('on')) fail('Keep section handlers separate from fixed cues');
        const t = token(),
          event = name();
        if (!['buildup', 'drop', 'breakdown'].includes(event))
          fail('Choose buildup, drop or breakdown', t);
        if (reactions[event]) fail('Duplicate handler for ' + event, t);
        // Negative roles and null curves inherit whatever the previous
        // detected section left on stage, regardless of declaration order.
        reactions[event] = sequence(-1, null);
      }
      timeline = Object.freeze({
        reactions: Object.freeze(reactions),
        initial,
        start,
        folds,
        sensitivity: sensitivity ?? 1,
      });
    } else {
      if (sensitivity !== undefined)
        fail('Choreography sensitivity needs section handlers', where);
      timeline = Object.freeze({ ...sequence(start, initial), folds, loop: loop ?? false });
    }
    // Add entities named only by adaptive keys, after the original roster.
    // Blood parses the keys and type-checks references against the bindings.
    // Reading the original token stream here also handles imported scenes,
    // where the linker's motion block precedes the scene definition.
    let depth = 0,
      inside = false;
    for (let i = 0; i < tokens.length; i++) {
      const w = tokens[i].value;
      if (w === '{') depth++;
      else if (w === '}') {
        depth--;
        if (depth === 1) inside = false;
      } else if (depth === 1 && (w === 'motion' || w === 'voice') && tokens[i + 1]?.value === '(') {
        inside = true;
        if (!timeline.reactions) fail('Motion requires a section choreography', tokens[i]);
        if (w === 'motion' && tokens[i + 2]?.value !== surface)
          fail('Use the choreographed surface', tokens[i + 2] ?? tokens[i]);
      } else if (
        inside &&
        depth === 2 &&
        tokens[i + 1]?.value === '(' &&
        ['show', 'morph', 'explode', 'reassemble'].includes(w)
      ) {
        const name = tokens[i + (w === 'explode' ? 4 : 2)];
        if (name && entities.has(name.value)) bindRole(name.value, name);
      }
    }
    bindings.push(
      'swarm(' + surface + ', forms: [' + order.join(', ') + '], every: 0beat, scatter: 1beat)'
    );
    // Synthetic solos go at the end of the score. That leaves all of
    // Blood's local binding slots available to the nested audio handlers.
    deferred = { at: at.at, code: ' ' + bindings.join(' ') + ' ' };
    edit(where.at, token(-1).end, ' @timeline ');
  }
  // The host validates typed connections before the fixed Blood grammar runs.
  // Keep the actual functions outside the serialised Milk.Preset (worker data).
  let conduct;
  const musical = [
    'tempo',
    'sectionBeat',
    'sectionPhase',
    'buildup',
    'drop',
    'breakdown',
    'abstract',
    'morph',
    'explode',
    'reassemble',
    'cuePhase',
  ];
  function connections() {
    const where = token();
    if (conduct) fail('Use one conduct block per score');
    need('conduct');
    need('(');
    if (!milk || peek() !== milk.name) fail('Expected the name of a Milk.Preset source');
    name();
    let layer = false,
      scale = 1,
      opacity = 1;
    const options = new Set();
    while (take(',')) {
      const t = token(),
        k = name();
      if (options.has(k)) fail('Duplicate conduct option ' + k, t);
      options.add(k);
      need(':');
      if (k === 'layer') {
        if (peek() !== 'true' && peek() !== 'false') fail('Expected true or false');
        layer = name() === 'true';
      } else if (k === 'scale') scale = literal(0.05, 2);
      else if (k === 'opacity') opacity = literal(0, 1);
      else fail('Unknown conduct option ' + k, t);
    }
    need(')');
    if (!layer && (options.has('scale') || options.has('opacity')))
      fail('Scale and opacity require layer: true', where);
    const groups = new Map();
    const startCost = steps;
    let cueInput;
    function bindings(section) {
      const list = [];
      groups.set(section, list);
      need('{');
      while (!take('}')) {
        if (take('on')) {
          if (section) fail('Section handlers cannot be nested');
          const kind = peek();
          if (!['buildup', 'drop', 'breakdown'].includes(kind))
            fail('Expected buildup, drop or breakdown');
          if (groups.has(kind)) fail('Duplicate conduct handler for ' + kind);
          pos++;
          bindings(kind);
          continue;
        }
        const t = token();
        let path = name();
        while (take('.')) path += '.' + name();
        const q = /^q(?:[1-9]|[12]\d|3[0-2])$/.test(path);
        const field = q ? null : catalogue.find((f) => f.path === path);
        if (
          !q &&
          (!field?.register ||
            field.slot !== null ||
            !field.contexts.includes('frame') ||
            field.kind !== 'number')
        )
          fail('Expected a numeric Milk frame property or q1 through q32', t);
        const target = q ? path : field.register;
        if (list.some((b) => b.target === target)) fail('Duplicate connection for ' + path, t);
        need(':');
        const type = token();
        let actual = name();
        if (take('.')) actual += '.' + name();
        const expected = field?.type ?? 'Number';
        if (actual !== expected) fail(path + ' requires ' + expected, type);
        need('=');
        const begin = pos;
        const evaluate = expression(null);
        if (steps - startCost > 512) fail('Conduct expressions exceed 512 operations', t);
        const min = field?.min ?? -1e7,
          max = field?.max ?? 1e7;
        const inputs = tokens
          .slice(begin, pos)
          .filter((t) => signals.includes(t.value) || musical.includes(t.value));
        cueInput ??= inputs.find((t) =>
          ['flight', 'abstract', 'morph', 'explode', 'reassemble', 'cuePhase'].includes(
            t.value
          )
        );
        if (!inputs.length) {
          const x = evaluate({});
          if (x < min || x > max || (field?.nonZero && !x))
            fail('Invalid constant for ' + path, tokens[begin]);
        }
        list.push({ target, at: t.at, evaluate, min, max, nonZero: field?.nonZero });
      }
      if (section && !list.length) fail('Empty conduct handler', token(-1));
    }
    bindings('');
    if (!groups.get('').length && groups.size === 1) fail('Expected a connection', where);
    function values(input, section) {
      const out = {};
      function apply(list) {
        for (const b of list) {
          const value = Math.max(b.min, Math.min(b.max, bound(b.evaluate(input))));
          out[b.target] = b.nonZero && Math.abs(value) < 1e-6 ? 1e-6 : value;
        }
      }
      apply(groups.get(''));
      if (section && groups.has(section)) apply(groups.get(section));
      return out;
    }
    conduct = Object.freeze({
      layer,
      scale,
      opacity,
      values,
      where,
      cueInput,
      groups: [...groups.keys()].slice(1),
      outputs: [...groups.values()].flat().map(({ target, at }) => ({ target, at })),
    });
    edit(where.at, token(-1).end, ' @conduct ' + milk.name + ' ');
  }
  try {
    const reserved = tokens.find((t) => t.value === '@');
    if (reserved) fail('Reserved compiler token', reserved);
    let level = 0;
    while (peek()) {
      if (level === 1) {
        if (peek() === 'conduct' && peek(1) === '(') {
          connections();
          continue;
        }
        if (peek() === 'entity' && ['{', '('].includes(peek(2))) {
          declaration();
          continue;
        }
        if (peek() === 'choreograph' && peek(1) === '(') {
          choreography();
          continue;
        }
        if (peek() === '}' && deferred) {
          edit(token().at, token().at, deferred.code, deferred.at);
          deferred = null;
        }
        const binding = peek(1);
        if (match('let', null, ':', 'Entity', '=')) {
          entities.add(binding);
          if (defs.size && !builtins.includes(peek())) actor(binding);
          continue;
        }
        if (match('let', null, ':', 'Composite', '=')) {
          composite(binding);
          continue;
        }
        if (match('swarm', '(', null, ',', 'forms', ':', '[')) {
          if (timeline) fail('Use one choreograph or swarm instruction per score', token(-7));
          while (peek() && peek() !== ']') {
            order.push(tokens[pos++].value);
            if (!take(',')) break;
          }
          continue;
        }
      }
      if (peek() === '{') level++;
      if (peek() === '}') level--;
      pos++;
    }
    if (conduct?.cueInput && !timeline)
      fail('A cue input needs a section-driven choreograph block', conduct.cueInput);
    if (conduct?.layer && !timeline?.reactions)
      fail('A combined layer needs a section-driven choreograph block', conduct.where);
    if (conduct && timeline && !timeline.reactions)
      fail(
        'Conduct uses musical sections. Use on buildup, on drop or on breakdown',
        conduct.where
      );
    if (conduct && timeline) {
      for (const name of conduct.groups) {
        if (!timeline.reactions[name])
          fail('Add a matching on ' + name + ' to choreograph', conduct.where);
      }
    }
    const sequence = order.map((id) => {
      const form = forms.get(id);
      return { model: actors.get(form?.ref), solo: form?.solo };
    });
    if (milk && presetAt !== undefined) {
      // Preserve source order even when the preset follows other declarations.
      edit(presetAt, presetAt, ' @preset ' + milk.name + ' ');
      edits.sort((a, b) => a.start - b.start);
    }
    let cursor = 0,
      code = '';
    for (const entry of edits) {
      code += source.slice(cursor, entry.start);
      entry.out = code.length;
      code += entry.str;
      cursor = entry.end;
    }
    code += source.slice(cursor);
    function address(offset, statement = false) {
      let delta = 0;
      for (const e of edits) {
        if (offset < e.out) break;
        if (offset < e.out + e.str.length) return statement ? e.start : e.origin;
        delta = e.end - e.out - e.str.length;
      }
      return offset + delta;
    }
    return {
      code,
      address,
      sequence,
      timeline,
      conduct,
      actorNames: order.map((id) => forms.get(id)?.ref),
    };
  } catch (e) {
    if (e instanceof Fault) return { message: e.message, offset: e.at };
    throw e;
  }
}
