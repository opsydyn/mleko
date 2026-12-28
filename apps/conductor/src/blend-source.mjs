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
    bind;
  const close = tokens.at(-1);
  for (let i = 3; i < tokens.length; i++) {
    const key = word(i);
    check(depth > 0, 'Unexpected text after score');
    if (key === '{') depth++;
    else if (key === '}') depth--;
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
  const rows = [],
    slots = [];
  function validate(row, skip = -1) {
    const timed = row.kind === 'at';
    check(timed || sections.includes(row.kind), 'Expected at, buildup, drop or breakdown');
    const keys = fields(row.kind);
    if (timed) keys.push('time');
    for (const key of Object.keys(row)) {
      check(
        keys.includes(key) || ['kind', 'start', 'end'].includes(key),
        'Unexpected mix field ' + key
      );
    }
    for (const key of keys) {
      const value = row[key];
      if (key === 'curve') {
        check(['smooth', 'linear', 'hold'].includes(value), 'Expected smooth, linear or hold');
      } else {
        const max = limits[key] ?? 100;
        check(
          Number.isFinite(value) && value >= 0 && value <= max,
          key + ' must be between 0 and ' + max
        );
        // Keep visual edits within Blood's ten-character decimal token limit.
        const precision = 9 - String(Math.floor(value)).length;
        row[key] = Number(value.toFixed(precision));
      }
    }
    check(
      weights.some((key) => row[key] > 0),
      'A blend needs at least one positive style weight'
    );
    const others = rows.filter((other, i) => i !== skip && other.kind === row.kind);
    if (timed) {
      check(others.length < 64, 'At most 64 style keys');
      check(
        !others.some((other) => other.time === row.time),
        'A style key already exists at ' + row.time + 's'
      );
    } else check(!others.length, 'Duplicate rule for ' + row.kind);
  }
  const decimal = (value) =>
    typeof value === 'number' && String(value).includes('e')
      ? value.toFixed(8).replace(/0+$/, '')
      : String(value);

  let finish;
  if (block) {
    let i = block + 2,
      previousTime = -1;
    const take = (key) => {
      check(word(i) === key, 'Expected ' + key + ' in styles');
      return tokens[i++];
    };
    while (word(i) !== '}') {
      const start = tokens[i].start;
      const timed = word(i) === 'at';
      take(timed ? 'at' : 'on');
      const row = { start, kind: 'at' },
        map = {};
      function read(key) {
        const token = tokens[i++];
        check(token, 'Expected a value for ' + key);
        map[key] = token;
        if (key === 'kind' || key === 'curve') row[key] = token.word;
        else {
          check(
            /^\d/.test(token.word) && token.word.length <= 10,
            'Expected a decimal of up to 10 characters for ' + key
          );
          row[key] = Number(token.word);
        }
      }
      if (timed) {
        read('time');
        take('s');
        check(row.time > previousTime, 'Style times must be strictly increasing');
        previousTime = row.time;
      } else {
        read('kind');
        check(sections.includes(row.kind), 'Expected buildup, drop or breakdown');
      }
      take('mix');
      take('(');
      for (const key of fields(row.kind)) {
        if (key !== weights[0]) take(',');
        take(key);
        take(':');
        read(key);
        if (key === 'attack' || key === 'release') take('beat');
      }
      row.end = take(')').end;
      validate(row);
      rows.push(row);
      slots.push(map);
    }
    finish = take('}');
    check(rows.length, 'The styles block needs at least one key or rule');
  }

  const newline = text.match(/\r\n|\n|\r/)?.[0] ?? '\n';
  const pad = (token) => text.slice(0, token.start).match(/(?:^|[\r\n])([ \t]*)$/)?.[1];
  const indent = pad(bind ?? tokens[3]) ?? '';
  const tab = indent.includes('\t') ? '\t' : '  ';
  function insertBefore(anchor, code, margin) {
    const line = pad(anchor);
    if (line == null)
      return text.slice(0, anchor.start) + code + ' ' + text.slice(anchor.start);
    const offset = anchor.start - line.length;
    return text.slice(0, offset) + margin + code + newline + text.slice(offset);
  }
  function add(data) {
    const row = { ...data };
    validate(row);
    const timed = row.kind === 'at';
    const prefix = timed ? 'at ' + decimal(row.time) + 's' : 'on ' + row.kind;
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
    let anchor = finish;
    if (timed) {
      anchor =
        rows.find((other) => other.kind === 'at' && other.time > row.time) ??
        rows[rows.findLastIndex((other) => other.kind === 'at') + 1] ??
        finish;
    }
    return insertBefore(anchor, code, pad(rows[0]) ?? (pad(tokens[block]) ?? '') + tab);
  }
  function get(index) {
    check(Number.isInteger(index) && rows[index], 'Unknown style key or rule');
    return rows[index];
  }
  const source = (row) => text.slice(row.start, row.end);
  function update(index, edits) {
    const old = get(index);
    const row = { ...old, ...edits };
    check(
      (row.kind === 'at') === (old.kind === 'at'),
      'Cannot switch a timed key and a section rule'
    );
    validate(row, index);
    let code = source(old);
    // Replace changed tokens from right to left so all other text, including
    // decimal spellings and comments between arguments, stays byte-identical.
    for (const [key, token] of Object.entries(slots[index]).reverse()) {
      if (old[key] === row[key]) continue;
      code =
        code.slice(0, token.start - old.start) +
        decimal(row[key]) +
        code.slice(token.end - old.start);
    }
    if (row.time === old.time) return text.slice(0, old.start) + code + text.slice(old.end);

    // Reorder only the timed row spans. Leave section rules and all trivia
    // between rows exactly where the author put them.
    const timed = rows.filter((item) => item.kind === 'at');
    const sorted = timed
      .map((item) => (item === old ? row : item))
      .sort((a, b) => a.time - b.time);
    let result = text;
    for (let i = timed.length - 1; i >= 0; i--) {
      if (timed[i] === sorted[i]) continue;
      const replacement = sorted[i] === row ? code : source(sorted[i]);
      result = result.slice(0, timed[i].start) + replacement + result.slice(timed[i].end);
    }
    return result;
  }
  function remove(index) {
    const row = get(index);
    const first = rows.length === 1 ? tokens[block] : row;
    const end = rows.length === 1 ? finish.end : row.end;
    const comments = text.slice(first.start, end).match(/#[^\r\n]*(?:\r\n|\r|\n)/g) ?? [];
    const margin = pad(first);
    const tail = text.slice(end).match(/^[ \t]*(?:\r\n|\n|\r)/);
    if (margin != null && tail) {
      return (
        text.slice(0, first.start - margin.length) +
        comments.map((line) => margin + line).join('') +
        text.slice(end + tail[0].length)
      );
    }
    // Inline insertions add one separator before the next row or brace.
    const offset = margin == null && /^ (?:at\b|on\b|bind\b|})/.test(text.slice(end)) ? 1 : 0;
    return text.slice(0, first.start) + comments.join('') + text.slice(end + offset);
  }
  return { rows, add, update, remove };
}
