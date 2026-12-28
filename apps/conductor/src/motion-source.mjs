// The visual editor edits the original .mleko text, never the linked score.
// Offsets are UTF-16 for textarea selection. Blood checks the resulting program,
// including the surface and actor types which may live in other files.
export function createMotionSource(text, surface = 'ring', voiceName = null) {
  function check(condition, message) {
    if (!condition) throw Error(message);
  }
  check(typeof text === 'string', 'Expected a .mleko score');
  const tokens = [];
  const lexer =
    /\s+|#[^\r\n]*|"""|"(?:[^"\\\r\n]|\\.)*"|"[^"\r\n]*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gy;
  const fence = /^[ \t]*"""[ \t]*$/gm;
  let m;
  while ((m = lexer.exec(text))) {
    const word = m[0];
    if (/^\s|^#/.test(word)) continue;
    check(word !== '"', 'Unclosed string');
    if (word === '"""') {
      fence.lastIndex = lexer.lastIndex;
      check(fence.exec(text), 'Unclosed Milk program');
      lexer.lastIndex = fence.lastIndex;
      continue;
    }
    tokens.push({ word, start: m.index, end: lexer.lastIndex });
  }
  const word = (i) => tokens[i]?.word;
  check(word(0) === 'score' && word(2) === '{', 'Expected an entry score');
  let depth = 1,
    block,
    finish,
    dynamicsSpan,
    dynamics;
  const voice = voiceName != null;
  for (let i = 3; i < tokens.length; i++) {
    check(depth > 0, 'Unexpected text after score');
    if (word(i) === '{') depth++;
    else if (word(i) === '}') depth--;
    else if (
      depth === 1 &&
      word(i + 1) === '(' &&
      (voice
        ? word(i) === 'voice' && word(i + 2) === voiceName
        : word(i) === 'motion' && word(i + 4) === '{')
    ) {
      check(
        !block,
        voice ? 'Duplicate voice ' + voiceName : 'Only one motion block is allowed'
      );
      block = i;
    }
  }
  check(depth === 0, 'Unclosed score or motion block');
  check(!voice || block, 'Unknown voice ' + voiceName);

  const rows = [],
    slots = [],
    targets = [];
  const actions = {
    show: ['target'],
    morph: ['target', 'over', 'twist'],
    explode: ['target', 'count', 'spread', 'over'],
    reassemble: ['target', 'over'],
    abstract: ['to', 'over'],
  };
  const labels = (kind, key) => (key === 'target' ? (kind === 'explode' ? 'into' : '') : key);
  const fields = (kind) => {
    check(
      typeof kind === 'string' && Object.hasOwn(actions, kind),
      'Expected a motion action'
    );
    return actions[kind];
  };
  const durations = ['beat', 'bar', 'phrase'];
  const sectional = (r) => ['buildup', 'drop', 'breakdown'].includes(r.unit);
  const keys = (r) => [
    'start',
    'end',
    'unit',
    'kind',
    ...(sectional(r) ? ['occurrence', 'offset'] : ['time']),
    ...fields(r.kind),
    ...(r.kind === 'morph' ? ['momentum'] : []),
    ...(r.kind === 'show' ? [] : ['durationUnit']),
  ];
  const limits = {
    count: [8, 2048, true],
    spread: [0.2, 2.5],
    twist: [-2, 2],
    over: [0, 256],
    to: [0, 1],
    time: [0, 86400],
    occurrence: [1, 1024, true],
    offset: [-1024, 1024],
    inertia: [0, 1],
    damping: [0, 1],
    spring: [0, 1],
  };
  const defaults = { inertia: 0.75, damping: 0.5, spring: 0.4 };
  const controls = Object.keys(defaults);
  const dynamicsSlots = {};
  function coefficient(key, value) {
    bounded(key, value);
    return Math.round(value * 1000) / 1000;
  }
  function name(value) {
    check(
      typeof value === 'string' && /^[A-Za-z_]\w{0,79}$/.test(value),
      'Expected an identifier'
    );
    return value;
  }
  // Numbers in Blood contain up to ten characters, excluding a separate
  // minus sign. Avoid exponents and reject offsets that round to zero.
  function bounded(key, value) {
    const [min, max, whole] = limits[key];
    check(
      Number.isFinite(value) && value >= min && value <= max,
      key + ' must be between ' + min + ' and ' + max
    );
    if (whole) check(Number.isInteger(value), key + ' must be a whole number');
    const places = 9 - String(Math.floor(Math.abs(value))).length;
    const result = Number(value.toFixed(places));
    if (key === 'over') check(result > 0, 'Duration must be positive');
    if (key === 'offset') check(!value || result, 'Offset is too small');
    return result;
  }
  const decimal = (n) =>
    String(n).includes('e') ? n.toFixed(8).replace(/0+$/, '') : String(n);
  function validate(r) {
    const allowed = keys(r);
    for (const k of Object.keys(r)) check(allowed.includes(k), 'Unexpected motion field ' + k);
    if (sectional(r)) {
      if (r.occurrence === undefined) r.occurrence = 1;
      if (r.occurrence !== 'last') bounded('occurrence', r.occurrence);
      r.offset = bounded('offset', r.offset === undefined ? 0 : r.offset);
    } else {
      check(
        r.unit === 's' || durations.includes(r.unit),
        'Expected s, beat, bar, phrase or a section'
      );
      r.time = bounded('time', r.time);
    }
    if (r.kind !== 'show')
      check(durations.includes(r.durationUnit), 'Use beat, bar or phrase for over');
    if (r.momentum !== undefined)
      check(['carry', 'reset'].includes(r.momentum), 'Expected carry or reset for momentum');
    for (const key of fields(r.kind)) {
      if (key === 'target') name(r.target);
      else r[key] = bounded(key, r[key]);
    }
    return r;
  }

  if (block) {
    let i = block + 2;
    const take = (key) => {
      check(word(i) === key, 'Expected ' + key + ' in motion');
      return tokens[i++];
    };
    function number(key) {
      const value = word(i++);
      check(value && /^\d/.test(value) && value.length <= 10, 'Expected a decimal for ' + key);
      if (limits[key][2]) check(!value.includes('.'), key + ' must be a whole number');
      return Number(value);
    }
    if (voice) {
      // The ensemble header is validated by the score compiler. Its parameters
      // belong to the voice, so motion edits leave this entire span untouched.
      take(voiceName);
      while (i < tokens.length && ![')', '{', '}'].includes(word(i))) i++;
    } else surface = name(word(i++));
    take(')');
    take('{');
    if (word(i) === 'dynamics') {
      dynamicsSpan = { start: take('dynamics').start };
      dynamics = {};
      take('(');
      for (const key of controls) {
        take(key);
        take(':');
        dynamicsSlots[key] = tokens[i];
        dynamics[key] = coefficient(key, number(key));
        take(',');
      }
      take('acceleration');
      take(':');
      dynamics.acceleration = take('continuous').word;
      dynamicsSpan.end = take(')').end;
    }
    while (word(i) !== '}') {
      check(rows.length < 64, 'At most 64 motion keys');
      const verb = tokens[i++];
      check(
        ['at', 'before', 'after'].includes(verb?.word),
        'Expected at, before or after in motion'
      );
      const row = { start: verb.start, unit: word(i) };
      const map = { verb };
      if (sectional(row)) {
        map.unit = tokens[i++];
        take('(');
        map.occurrence = tokens[i];
        row.occurrence = word(i) === 'last' ? take('last').word : number('occurrence');
        map.close = take(')');
        row.offset = 0;
        if (verb.word !== 'at') {
          take('by');
          map.offset = tokens[i];
          const n = number('offset');
          check(n > 0, 'A before or after offset must be positive');
          row.offset = verb.word === 'before' ? -n : n;
          map.beat = take('beat');
        }
      } else {
        check(verb.word === 'at', 'Expected a section for before or after');
        map.time = tokens[i];
        row.time = number('time');
        row.unit = word(i);
        map.unit = tokens[i++];
        check(!sectional(row), 'Use s, beat, bar or phrase after a number');
      }
      row.kind = word(i);
      const args = fields(row.kind);
      map.kind = tokens[i++];
      take('(');
      for (const [j, key] of args.entries()) {
        if (j) take(',');
        const label = labels(row.kind, key);
        if (label) {
          take(label);
          take(':');
        }
        if (key === 'twist' && word(i) === '-') map.sign = take('-');
        map[key] = tokens[i];
        if (key === 'target') {
          row.target = name(word(i++));
          targets.push({ ...map.target, index: rows.length });
        } else {
          row[key] = number(key);
          if (key === 'twist' && map.sign) row.twist *= -1;
          if (key === 'over') {
            row.durationUnit = word(i);
            map.durationUnit = tokens[i++];
          }
        }
      }
      if (row.kind === 'morph' && word(i) === ',') {
        map.momentumStart = take(',');
        take('momentum');
        take(':');
        map.momentum = tokens[i];
        row.momentum = word(i++);
      }
      row.end = take(')').end;
      rows.push(validate(row));
      slots.push(map);
    }
    finish = take('}');
    check(rows.length, 'The motion block needs at least one key');
  }

  const eol = text.match(/\r\n?|\n/)?.[0] ?? '\n';
  const pad = (span) => text.slice(0, span.start).match(/(?:^|[\r\n])([ \t]*)$/)?.[1];
  const comments = (span) =>
    text.slice(span.start, span.end).match(/#[^\r\n]*(?:\r\n?|\n)/g) ?? [];
  const verb = (r) => (r.offset < 0 ? 'before' : r.offset > 0 ? 'after' : 'at');
  const by = (r) => (r.offset ? ' by ' + decimal(Math.abs(r.offset)) + 'beat' : '');
  const position = (r) =>
    sectional(r) ? r.unit + '(' + r.occurrence + ')' + by(r) : decimal(r.time) + r.unit;
  function action(r) {
    const args = fields(r.kind).map((key) => {
      const label = labels(r.kind, key);
      const value = key === 'target' ? r.target : decimal(r[key]);
      return (label ? label + ': ' : '') + value + (key === 'over' ? r.durationUnit : '');
    });
    if (r.momentum !== undefined) args.push('momentum: ' + r.momentum);
    return r.kind + '(' + args.join(', ') + ')';
  }
  function insert(data) {
    check(rows.length < 64, 'At most 64 motion keys');
    const row = validate({ ...data });
    const close = tokens.at(-1);
    const anchor = finish ?? close;
    const indent = (tokens[3] !== close ? pad(tokens[3]) : null) ?? (pad(close) ?? '') + '  ';
    const tab = indent.includes('\t') ? '\t' : '  ';
    const line = verb(row) + ' ' + position(row) + ' ' + action(row);
    const margin = block ? (pad(rows[0]) ?? indent + tab) : indent;
    const code = block
      ? line
      : 'motion(' + name(surface) + ') {' + eol + indent + tab + line + eol + indent + '}';
    const gap = pad(anchor);
    if (gap === undefined)
      return text.slice(0, anchor.start) + code + ' ' + text.slice(anchor.start);
    const at = anchor.start - gap.length;
    return text.slice(0, at) + margin + code + eol + text.slice(at);
  }
  function get(index) {
    check(Number.isInteger(index) && rows[index], 'Unknown motion key');
    return rows[index];
  }
  function remove(index) {
    const row = get(index);
    return removeSpan(rows.length === 1 ? span : row);
  }
  function removeSpan(span) {
    const margin = pad(span);
    const tail = text.slice(span.end).match(/^[ \t]*(?:\r\n?|\n)/);
    if (margin !== undefined && tail)
      return (
        text.slice(0, span.start - margin.length) +
        comments(span)
          .map((line) => margin + line)
          .join('') +
        text.slice(span.end + tail[0].length)
      );
    const gap = margin === undefined && text[span.end] === ' ' ? 1 : 0;
    return text.slice(0, span.start) + comments(span).join('') + text.slice(span.end + gap);
  }
  // Keep the dynamics declaration outside the key index. Toggling it must
  // preserve key selection, comments, line endings and every other track.
  function setDynamics(patch) {
    if (patch === null) return dynamicsSpan ? removeSpan(dynamicsSpan) : text;
    check(block, 'Add a motion key before enabling dynamics');
    check(typeof patch === 'object' && !Array.isArray(patch), 'Expected dynamics settings');
    const updated = { ...(dynamics ?? defaults) };
    for (const key of Object.keys(patch)) {
      if (key === 'acceleration') check(patch[key] === 'continuous', 'Expected continuous');
      else {
        check(controls.includes(key), 'Unexpected dynamics field ' + key);
        updated[key] = coefficient(key, patch[key]);
      }
    }
    if (dynamicsSpan) {
      return splice(
        controls
          .filter((key) => updated[key] !== dynamics[key])
          .map((key) => [dynamicsSlots[key], updated[key]])
      );
    }
    const line =
      'dynamics(' +
      controls.map((key) => key + ': ' + decimal(updated[key])).join(', ') +
      ', acceleration: continuous)';
    const first = rows[0],
      indent = pad(first);
    const gap = indent === undefined ? ' ' : eol + indent;
    return text.slice(0, first.start) + line + gap + text.slice(first.start);
  }
  function update(index, patch) {
    const old = get(index);
    const row = { ...old, ...patch };
    const allowed = keys(row);
    for (const key of keys(old)) if (!allowed.includes(key)) delete row[key];
    validate(row);
    const map = slots[index];
    const edits = [];
    function field(key) {
      if (old[key] !== row[key]) edits.push([map[key], row[key]]);
    }
    if (verb(old) !== verb(row)) edits.push([map.verb, verb(row)]);
    if (sectional(old) !== sectional(row)) {
      const span = {
        start: (map.time ?? map.unit).start,
        end: (map.beat ?? map.close ?? map.unit).end,
      };
      // The parenthesis in at drop(1)morph(...) can touch the next token.
      // Keep at least one separator if the replacement ends in a unit.
      const gap = span.end === map.kind.start && (!sectional(row) || row.offset) ? ' ' : '';
      edits.push([span, comments(span).join('') + position(row) + gap]);
    } else {
      field('unit');
      if (!sectional(row)) field('time');
      else {
        field('occurrence');
        if (!old.offset && row.offset) {
          const at = map.close.end;
          edits.push([{ start: at, end: at }, by(row) + (at === map.kind.start ? ' ' : '')]);
        } else if (old.offset && !row.offset) {
          const span = { start: map.close.end, end: map.beat.end };
          edits.push([span, comments(span).join('')]);
        } else if (Math.abs(old.offset) !== Math.abs(row.offset)) {
          edits.push([map.offset, Math.abs(row.offset)]);
        }
      }
    }
    if (old.kind !== row.kind) {
      const span = { start: map.kind.start, end: old.end };
      edits.push([span, comments(span).join('') + action(row)]);
    } else {
      for (const key of fields(row.kind)) {
        if (key !== 'twist') field(key);
        else if (row.twist !== old.twist) {
          if (map.sign && row.twist >= 0) edits.push([map.sign, '']);
          if (!map.sign && row.twist < 0) {
            const at = map.twist.start;
            edits.push([{ start: at, end: at }, '-']);
          }
          if (Math.abs(old.twist) !== Math.abs(row.twist))
            edits.push([map.twist, Math.abs(row.twist)]);
        }
      }
      if (row.kind !== 'show') field('durationUnit');
      // Omission preserves legacy behaviour and source. Keep a trailing
      // comment on twist outside the optional argument's edit span.
      if (row.kind === 'morph' && old.momentum !== row.momentum) {
        if (!map.momentum) {
          const at = map.twist.end;
          edits.push([{ start: at, end: at }, ', momentum: ' + row.momentum]);
        } else if (row.momentum === undefined) {
          const span = { start: map.momentumStart.start, end: map.momentum.end };
          edits.push([span, comments(span).join('')]);
        } else field('momentum');
      }
    }
    return splice(edits);
  }
  function splice(edits) {
    // A replacement may start where an insertion belongs. Apply the longer
    // span first so neither edit consumes text introduced by the other.
    edits.sort(([a], [b]) => b.start - a.start || b.end - a.end);
    let result = text;
    for (const [span, value] of edits) {
      const code = typeof value === 'number' ? decimal(value) : value;
      result = result.slice(0, span.start) + code + result.slice(span.end);
    }
    return result;
  }
  const locate = (offset) => rows.findLastIndex((r) => r.start <= offset && offset <= r.end);
  const span = block ? { start: tokens[block].start, end: finish.end } : undefined;
  return {
    rows,
    update,
    insert,
    remove,
    locate,
    targets,
    surface,
    span,
    dynamics,
    dynamicsSpan,
    setDynamics,
  };
}
