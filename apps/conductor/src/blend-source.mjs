// Standalone source map for the entry score. Blood still checks the complete
// project on each edit. All spans here are UTF-16 offsets into the original text.
export function createBlendSource(text) {
  function check(ok, message) {
    if (!ok) throw Error(message);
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
    }
    tokens.push({ word, start: m.index, end: lexer.lastIndex });
  }
  const word = (i) => tokens[i]?.word;
  check(word(0) === 'score' && word(2) === '{', 'Expected an entry score');
  let depth = 1,
    block,
    motion,
    bind;
  const close = tokens.at(-1);
  for (let i = 3; i < tokens.length; i++) {
    const key = word(i);
    check(depth > 0, 'Unexpected text after score');
    if (key === '{') depth++;
    else if (key === '}') depth--;
    else if (depth === 1 && key === 'motion' && word(i + 1) === '(' && word(i + 4) === '{')
      motion = tokens[i];
    else if (depth === 1 && key === 'styles' && word(i - 1) !== 'as' && word(i + 1) === '{') {
      check(!block, 'Only one styles block is allowed');
      block = i;
    } else if (depth === 1 && key === 'bind' && word(i + 2) === '.') bind ??= tokens[i];
  }
  check(depth === 0, 'Unclosed score or styles block');

  const weights = ['trance', 'techno', 'metal', 'neutral'];
  const fields = (kind) => [
    ...weights,
    'amount',
    ...(kind === 'at' ? ['curve'] : ['attack', 'release']),
  ];
  const limits = { time: 86400, amount: 1, attack: 64, release: 64 };
  const sections = ['buildup', 'drop', 'breakdown'];
  const timed = (row) => row.kind === 'at';
  const seconds = (row) => timed(row) && !row.unit;
  const section = (row) => timed(row) && sections.includes(row.unit);
  const rows = [],
    slots = [];
  let grid = null,
    gridSpan,
    gridSlots,
    finish;

  // Numbers in the source must fit Blood's ten-character decimal token limit.
  // Never let rounding create a duplicate seconds key or a zero-weight mix.
  function bounded(key, value, max, min = 0, whole = false) {
    check(
      Number.isFinite(value) && value >= min && value <= max,
      key + ' must be between ' + min + ' and ' + max
    );
    if (whole) check(Number.isInteger(value), key + ' must be a whole number');
    const precision = 9 - String(Math.floor(value)).length;
    return Number(value.toFixed(precision));
  }
  const decimal = (value) =>
    typeof value === 'number' && String(value).includes('e')
      ? value.toFixed(8).replace(/0+$/, '')
      : String(value);

  function validateGrid(data) {
    for (const key of Object.keys(data))
      check(
        ['beats', 'bars', 'origin', 'tempo'].includes(key),
        'Unexpected grid field ' + key
      );
    const { beats, bars, origin, tempo } = data;
    return {
      beats: bounded('beats', beats, 16, 1, true),
      bars: bounded('bars', bars, 64, 1, true),
      origin: origin === 'auto' ? origin : bounded('origin', origin, 86400),
      ...(tempo === undefined ? {} : { tempo: bounded('tempo', tempo, 400, 20) }),
    };
  }
  function validate(row, skip = -1) {
    check(
      timed(row) || sections.includes(row.kind),
      'Expected at, buildup, drop or breakdown'
    );
    const keys = fields(row.kind);
    if (timed(row)) {
      if (row.unit === 's' || row.unit === undefined) delete row.unit;
      if (section(row)) {
        keys.push('unit', 'occurrence', 'offset');
        if (row.occurrence !== 'last') bounded('occurrence', row.occurrence, 1024, 1, true);
        if (row.offset === undefined) row.offset = 0;
        const distance = bounded('offset', Math.abs(row.offset), 1024);
        check(
          Number.isFinite(row.offset) && (row.offset === 0 || distance > 0),
          'Expected zero or a representable beat offset'
        );
        row.offset = Math.sign(row.offset) * distance;
      } else {
        check(
          !Object.hasOwn(row, 'unit') || ['beat', 'bar', 'phrase'].includes(row.unit),
          'Expected s, beat, bar, phrase or a section'
        );
        keys.push('time', 'unit');
        row.time = bounded('time', row.time, limits.time);
      }
    }
    for (const key of Object.keys(row)) {
      check(
        keys.includes(key) || ['kind', 'start', 'end'].includes(key),
        'Unexpected mix field ' + key
      );
    }
    for (const key of fields(row.kind)) {
      if (key === 'curve')
        check(
          ['smooth', 'linear', 'hold'].includes(row.curve),
          'Expected smooth, linear or hold'
        );
      else row[key] = bounded(key, row[key], limits[key] ?? 100);
    }
    check(
      weights.some((key) => row[key] > 0),
      'A blend needs at least one positive style weight'
    );
    const others = rows.filter((other, i) => i !== skip && other.kind === row.kind);
    if (timed(row)) {
      check(others.length < 64, 'At most 64 style keys');
      if (seconds(row))
        check(
          !others.some((other) => seconds(other) && other.time === row.time),
          'A style key already exists at ' + row.time + 's'
        );
    } else check(!others.length, 'Duplicate rule for ' + row.kind);
    return row;
  }

  if (block) {
    let i = block + 2,
      previousTime = -1;
    const take = (key) => {
      check(word(i) === key, 'Expected ' + key + ' in styles');
      return tokens[i++];
    };
    function number(key, whole = false) {
      const value = word(i++);
      check(
        value && /^\d/.test(value) && value.length <= 10,
        'Expected a decimal of up to 10 characters for ' + key
      );
      if (whole) check(!value.includes('.'), key + ' must be a whole number');
      return Number(value);
    }
    if (word(i) === 'grid') {
      const start = take('grid').start;
      const data = {};
      gridSlots = {};
      take('(');
      for (const key of ['beats', 'bars']) {
        take(key);
        take(':');
        gridSlots[key] = tokens[i];
        data[key] = number(key, true);
        take(',');
      }
      take('origin');
      take(':');
      gridSlots.origin = tokens[i];
      if (word(i) === 'auto') data.origin = take('auto').word;
      else {
        data.origin = number('origin');
        gridSlots.s = take('s');
      }
      if (word(i) === ',') {
        gridSlots.comma = take(',');
        take('tempo');
        take(':');
        gridSlots.tempo = tokens[i];
        data.tempo = number('tempo');
        gridSlots.bpm = take('bpm');
      }
      gridSlots.close = take(')');
      gridSpan = { start, end: gridSlots.close.end };
      grid = validateGrid(data);
    }
    while (word(i) !== '}') {
      const verb = tokens[i];
      const row = { start: verb.start, kind: 'at' };
      const map = { verb };
      if (word(i) === 'on') {
        take('on');
        map.kind = tokens[i++];
        row.kind = map.kind.word;
        check(sections.includes(row.kind), 'Expected buildup, drop or breakdown');
      } else {
        const exact = word(i) === 'at';
        check(
          exact || word(i) === 'before' || word(i) === 'after',
          'Expected at, on, before or after in styles'
        );
        i++;
        if (sections.includes(word(i))) {
          map.unit = tokens[i++];
          row.unit = map.unit.word;
          take('(');
          map.occurrence = tokens[i];
          row.occurrence = word(i) === 'last' ? take('last').word : number('occurrence', true);
          map.close = take(')');
          row.offset = 0;
          if (!exact) {
            map.by = take('by');
            map.offset = tokens[i];
            const distance = number('offset');
            check(distance > 0, 'A before or after offset must be positive');
            row.offset = verb.word === 'before' ? -distance : distance;
            map.beat = take('beat');
          }
        } else {
          check(exact, 'Expected buildup, drop or breakdown');
          map.time = tokens[i];
          row.time = number('time');
          map.unit = tokens[i++];
          if (map.unit.word === 's') {
            check(row.time > previousTime, 'Style times must be strictly increasing');
            previousTime = row.time;
          } else row.unit = map.unit.word;
        }
      }
      take('mix');
      take('(');
      for (const key of fields(row.kind)) {
        if (key !== weights[0]) take(',');
        take(key);
        take(':');
        map[key] = tokens[i];
        row[key] = key === 'curve' ? word(i++) : number(key);
        if (key === 'attack' || key === 'release') take('beat');
      }
      row.end = take(')').end;
      rows.push(validate(row));
      slots.push(map);
    }
    finish = take('}');
    check(rows.length || (motion && grid), 'The styles block needs at least one key or rule');
  }

  const newline = text.match(/\r\n|\n|\r/)?.[0] ?? '\n';
  const pad = (token) => text.slice(0, token.start).match(/(?:^|[\r\n])([ \t]*)$/)?.[1];
  const indent = pad(bind ?? tokens[3]) ?? '';
  const tab = indent.includes('\t') ? '\t' : '  ';
  const rowIndent = () => pad(rows[0] ?? gridSpan) ?? (pad(tokens[block]) ?? '') + tab;
  function insertBefore(anchor, code, margin) {
    const line = pad(anchor);
    if (line == null)
      return text.slice(0, anchor.start) + code + ' ' + text.slice(anchor.start);
    const offset = anchor.start - line.length;
    return text.slice(0, offset) + margin + code + newline + text.slice(offset);
  }
  const source = (span) => text.slice(span.start, span.end);
  const comments = (span) => source(span).match(/#[^\r\n]*(?:\r\n|\r|\n)/g) ?? [];
  function erase(span) {
    const { start, end } = span;
    const notes = comments(span);
    const margin = pad(span);
    const tail = text.slice(end).match(/^[ \t]*(?:\r\n|\n|\r)/);
    if (margin != null && tail) {
      return (
        text.slice(0, start - margin.length) +
        notes.map((line) => margin + line).join('') +
        text.slice(end + tail[0].length)
      );
    }
    const offset =
      margin == null && /^ (?:at\b|on\b|before\b|after\b|bind\b|})/.test(text.slice(end))
        ? 1
        : 0;
    return text.slice(0, start) + notes.join('') + text.slice(end + offset);
  }
  // Apply edits from the right so each source offset stays valid. Unchanged
  // tokens keep their original spelling, including trailing decimal zeroes.
  function rewrite(span, changes) {
    let code = source(span);
    for (const [part, value] of changes.sort(([a], [b]) => b.start - a.start)) {
      code =
        code.slice(0, part.start - span.start) +
        decimal(value) +
        code.slice(part.end - span.start);
    }
    return code;
  }
  const replaceSpan = (span, code) => text.slice(0, span.start) + code + text.slice(span.end);
  function setGrid(data) {
    if (data === null)
      return grid
        ? erase(rows.length ? gridSpan : { start: tokens[block].start, end: finish.end })
        : text;
    check(rows.length || motion, 'Add a key or reaction before setting the grid');
    const next = validateGrid(data);
    const origin = next.origin === 'auto' ? 'auto' : decimal(next.origin) + 's';
    const extra = next.tempo === undefined ? '' : ', tempo: ' + decimal(next.tempo) + 'bpm';
    if (!grid) {
      const code =
        'grid(beats: ' +
        next.beats +
        ', bars: ' +
        next.bars +
        ', origin: ' +
        origin +
        extra +
        ')';
      if (!rows.length) {
        const margin = pad(motion) ?? '';
        const body = 'styles {' + newline + margin + tab + code + newline + margin + '}';
        return insertBefore(motion, body, margin);
      }
      return insertBefore(rows[0], code, rowIndent());
    }
    const map = gridSlots,
      changes = [];
    for (const key of ['beats', 'bars'])
      if (grid[key] !== next[key]) changes.push([map[key], next[key]]);
    if (grid.origin !== next.origin) {
      changes.push([map.origin, grid.origin === 'auto' ? origin : next.origin]);
      if (next.origin === 'auto') changes.push([map.s, '']);
    }
    if (grid.tempo !== next.tempo) {
      if (!map.tempo) changes.push([{ start: map.close.start, end: map.close.start }, extra]);
      else if (next.tempo === undefined) {
        const part = { start: map.comma.start, end: map.bpm.end };
        changes.push([part, comments(part).join('')]);
      } else changes.push([map.tempo, next.tempo]);
    }
    return replaceSpan(gridSpan, rewrite(gridSpan, changes));
  }
  const verb = (r) => (r.offset < 0 ? 'before' : r.offset > 0 ? 'after' : 'at');
  function position(r) {
    if (!section(r)) return decimal(r.time) + (r.unit ?? 's');
    const by = r.offset ? ' by ' + decimal(Math.abs(r.offset)) + 'beat' : '';
    return r.unit + '(' + r.occurrence + ')' + by;
  }
  function insertion(row) {
    if (!timed(row)) return rows.length;
    if (seconds(row)) {
      const next = rows.findIndex((other) => seconds(other) && other.time > row.time);
      if (next >= 0) return next;
    }
    return rows.findLastIndex(timed) + 1;
  }
  const addIndex = (data) => insertion(validate({ ...data }));
  function add(data) {
    const row = validate({ ...data });
    const prefix = timed(row) ? verb(row) + ' ' + position(row) : 'on ' + row.kind;
    const args = fields(row.kind).map((key) => {
      const unit = key === 'attack' || key === 'release' ? 'beat' : '';
      return key + ': ' + decimal(row[key]) + unit;
    });
    const code = prefix + ' mix(' + args.join(', ') + ')';
    if (!block) {
      const margin =
        (tokens[3] !== close ? pad(bind ?? tokens[3]) : null) ?? (pad(close) ?? '') + tab;
      const body = 'styles {' + newline + margin + tab + code + newline + margin + '}';
      return insertBefore(bind ?? close, body, margin);
    }
    return insertBefore(rows[insertion(row)] ?? finish, code, rowIndent());
  }
  function get(index) {
    check(Number.isInteger(index) && rows[index], 'Unknown style key or rule');
    return rows[index];
  }
  function patched(index, edits) {
    const old = get(index);
    const row = { ...old, ...edits };
    check(timed(row) === timed(old), 'Cannot switch a timed key and a section rule');
    if (section(old) !== section(row)) {
      if (section(row)) delete row.time;
      else {
        delete row.occurrence;
        delete row.offset;
      }
    }
    return validate(row, index);
  }
  function statement(index, row) {
    const old = rows[index],
      map = slots[index],
      changes = [];
    const field = (key) => {
      if (old[key] !== row[key]) changes.push([map[key], row[key]]);
    };
    fields(row.kind).forEach(field);
    if (!timed(row)) field('kind');
    else {
      if (verb(old) !== verb(row)) changes.push([map.verb, verb(row)]);
      if (section(old) !== section(row)) {
        const part = {
          start: (map.time ?? map.unit).start,
          end: (map.beat ?? map.close ?? map.unit).end,
        };
        // A closing parenthesis may touch "mix". A unit suffix needs a separator.
        const space = !section(row) && text.startsWith('mix', part.end) ? ' ' : '';
        changes.push([part, comments(part).join('') + position(row) + space]);
      } else {
        if (old.unit !== row.unit) changes.push([map.unit, row.unit ?? 's']);
        if (!section(row)) field('time');
        else {
          field('occurrence');
          if (!old.offset && row.offset) {
            const at = map.close.end;
            changes.push([
              { start: at, end: at },
              ' by ' +
                decimal(Math.abs(row.offset)) +
                'beat' +
                (text.startsWith('mix', at) ? ' ' : ''),
            ]);
          } else if (old.offset && !row.offset) {
            const part = { start: map.close.end, end: map.beat.end };
            changes.push([part, comments(part).join('')]);
          } else if (Math.abs(old.offset) !== Math.abs(row.offset)) {
            changes.push([map.offset, Math.abs(row.offset)]);
          }
        }
      }
    }
    return rewrite(old, changes);
  }
  // A relative key's time can change with the recording. Only seconds have
  // source ordering. Preserve the slots of rules and all other anchors.
  function ordering(index, row) {
    const original = rows.filter((other, i) => i === index || seconds(other));
    const sorted = original
      .map((other) => (other === rows[index] ? row : other))
      .sort((a, b) => a.time - b.time);
    return { original, sorted };
  }
  function updateIndex(index, edits) {
    const row = patched(index, edits);
    if (!seconds(row)) return index;
    const { original, sorted } = ordering(index, row);
    return rows.indexOf(original[sorted.indexOf(row)]);
  }
  function update(index, edits) {
    const row = patched(index, edits);
    const old = rows[index];
    const code = statement(index, row);
    if (!seconds(row) || (seconds(old) && row.time === old.time))
      return replaceSpan(old, code);
    const { original, sorted } = ordering(index, row);
    let result = text;
    for (let i = original.length - 1; i >= 0; i--) {
      if (original[i] === sorted[i]) continue;
      const replacement = sorted[i] === row ? code : source(sorted[i]);
      result =
        result.slice(0, original[i].start) + replacement + result.slice(original[i].end);
    }
    return result;
  }
  function remove(index) {
    const row = get(index);
    return erase(
      rows.length === 1 && !(grid && motion)
        ? { start: tokens[block].start, end: finish.end }
        : row
    );
  }
  return { rows, grid, gridSpan, setGrid, add, addIndex, update, updateIndex, remove };
}
