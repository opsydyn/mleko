// Physical entry offsets, in the same UTF-16 units as the Code editor.
// The shared compiler checks the complete linked score before any draft edit.
export function createRefrainSource(text) {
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
  let depth = 1, block, track;
  for (let i = 3; i < tokens.length; ++i) {
    check(depth > 0, 'Unexpected text after score');
    if (word(i) === '{') depth++;
    else if (word(i) === '}') depth--;
    else if (depth === 1 && word(i) === 'refrain' && word(i + 1) === '(') {
      check(!block, 'Use one refrain per score');
      block = i;
    } else if (depth === 1 && word(i) === 'source' && word(i + 2) === ':' && word(i + 3) === 'Track')
      track = word(i + 1);
  }
  check(depth === 0, 'Unclosed score or refrain');
  const slots = {};
  const defaults = { span: 8, step: 4, threshold: 0.7, mix: 1, fade: 1, gestures: 'recorded', gain: 0.8 };
  const id = (v) => typeof v === 'string' && /^[A-Za-z_]\w{0,79}$/.test(v);
  function checked(row) {
    for (const key of Object.keys(row))
      check(Object.hasOwn(defaults, key), 'Unknown refrain field ' + key);
    for (const [k, low, high, whole] of [
      ['span', 4, 64, true],
      ['step', 1, Math.min(16, row.span), true],
      ['threshold', 0.5, 1],
      ['mix', 0, 1],
      ['fade', 0, row.span / 2],
      ['gain', 0, 1],
    ]) {
      const n = row[k];
      check(
        Number.isFinite(n) && n >= low && n <= high && (!whole || Number.isInteger(n)),
        'Refrain ' + k + ' expects ' + (whole ? 'whole ' : '') + 'values from ' + low + ' to ' + high
      );
    }
    check(['recorded', 'off'].includes(row.gestures), 'Choose recorded or off for gestures');
    return Object.freeze(row);
  }
  let span, config;
  if (block) {
    let i = block;
    const take = (key) => {
      check(word(i) === key, 'Expected ' + key + ' in refrain');
      return tokens[i++];
    };
    const number = (key, beat = false) => {
      take(key);
      take(':');
      const value = word(i);
      check(value && /^\d/.test(value) && value.length <= 10, 'Expected a decimal for ' + key);
      if (key === 'step' || key === 'span')
        check(!value.includes('.'), key + ' must be a whole number');
      slots[key] = tokens[i++];
      if (beat) take('beat');
      return Number(value);
    };
    const start = take('refrain').start;
    take('(');
    track = word(i++);
    check(id(track), 'Expected a Track name in refrain');
    take(',');
    const beats = number('span', true);
    take(',');
    const step = number('step', true);
    take(',');
    const threshold = number('threshold');
    take(')');
    take('{');
    take('visuals');
    take('(');
    const mix = number('mix');
    take(',');
    const fade = number('fade', true);
    take(')');
    take('gestures');
    take('(');
    take('mode');
    take(':');
    slots.gestures = tokens[i++];
    const gestures = slots.gestures?.word;
    take(',');
    const gain = number('gain');
    take(')');
    span = Object.freeze({ start, end: take('}').end });
    config = checked({ span: beats, step, threshold, mix, fade, gestures, gain });
  }

  const eol = text.match(/\r\n?|\n/)?.[0] ?? '\n';
  function decimal(n) {
    if (typeof n === 'string') return n;
    const text = String(n).includes('e') ? n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '') : String(n);
    check(text.length <= 10 && Number(text) === n, 'Use numbers up to 10 characters in Refrain');
    return text;
  }
  function update(patch, binding = track) {
    if (patch === null) {
      if (!span) return text;
      let { start, end } = span;
      const comments = text.slice(start, end).match(/#[^\r\n]*/g) ?? [];
      const indent = text.slice(0, start).match(/[ \t]*$/)[0];
      if (!comments.length && /(?:^|[\r\n])[ \t]*$/.test(text.slice(0, start)) &&
          text.startsWith(eol, end)) {
        start -= indent.length;
        end += eol.length;
      }
      const kept = comments.length ? comments.join(eol + indent) + eol + indent : '';
      return text.slice(0, start) + kept + text.slice(end);
    }
    check(patch && typeof patch === 'object' && !Array.isArray(patch), 'Expected refrain fields');
    const next = checked({ ...(config ?? defaults), ...patch });
    if (!span) {
      check(id(binding), 'Refrain needs a Track binding');
      const end = tokens.at(-1).start;
      const before = text.slice(0, end);
      const closingIndent = before.match(/(?:^|[\r\n])([ \t]*)$/)?.[1];
      const indent = closingIndent ?? '';
      const tab = before.match(/[\r\n]([ \t]+)\S/)?.[1] || '  ';
      const opening = 'refrain(' + binding + ', span: ' + next.span + 'beat, step: ' +
        next.step + 'beat, threshold: ' + decimal(next.threshold) + ') {';
      const body = [
        opening,
        tab + 'visuals(mix: ' + decimal(next.mix) + ', fade: ' + decimal(next.fade) + 'beat)',
        tab + 'gestures(mode: ' + next.gestures + ', gain: ' + decimal(next.gain) + ')',
        '}',
      ].join(eol + indent + tab);
      return before + (closingIndent == null ? eol : '') + tab + body + eol + indent + text.slice(end);
    }
    let result = text;
    const edits = Object.keys(patch)
      .filter((key) => next[key] !== config[key])
      .sort((a, b) => slots[b].start - slots[a].start);
    for (const key of edits) {
      const { start, end } = slots[key];
      const value = decimal(next[key]);
      result = result.slice(0, start) + value + result.slice(end);
    }
    return result;
  }

  return { track, span, config, update };
}
