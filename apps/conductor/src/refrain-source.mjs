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
  const followDefaults = { tempo: 0.3, key: 6, arrangement: 0.5 };
  function checkedFollow(row) {
    for (const key of Object.keys(row))
      check(Object.hasOwn(followDefaults, key), 'Unknown follow field ' + key);
    for (const [key, max] of [['tempo', 0.5], ['key', 6], ['arrangement', 1]]) {
      const n = row[key];
      check(Number.isFinite(n) && n >= 0 && n <= max && (key !== 'key' || Number.isInteger(n)),
        key === 'key' ? 'Use 0 to 6 whole semitones' : 'Follow ' + key + ' must be between 0 and ' + max);
    }
    return Object.freeze(row);
  }
  const id = (v) => typeof v === 'string' && /^[A-Za-z_]\w{0,79}$/.test(v);
  function checked(row) {
    for (const key of Object.keys(row))
      check(key === 'follow' || Object.hasOwn(defaults, key), 'Unknown refrain field ' + key);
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
  // An evolve rule is a sum of signed products with a typed coefficient.
  // Keep the physical spans of the sign, input and number independently so
  // changing a weight does not reprint comments or reorder other inputs.
  const targets = {
    turn: ['turn', 1], hue: ['turn', 1], spread: ['', 2], abstract: ['', 2],
    shift: ['pad', 8], swing: ['beat', 0.5], pressure: ['', 2],
  };
  const inputs = ['visits', 'energy', 'bass', 'brightness', 'contrast'];
  const followInputs = ['tempo', 'transpose', 'arrangement'];
  const rules = {};
  function checkTerm(target, input, value) {
    check(Object.hasOwn(targets, target), 'Unknown evolution target ' + target);
    check(inputs.includes(input), 'Unknown evolution input ' + input);
    const [unit, max] = targets[target];
    check(Number.isFinite(value) && Math.abs(value) <= max,
      'Use a coefficient between −' + max + ' and ' + max + unit + ' for ' + target);
  }
  let span, config, evolve, follow, gesturesToken;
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
      if (key === 'step' || key === 'span' || key === 'key')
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
    gesturesToken = take('gestures');
    take('(');
    take('mode');
    take(':');
    slots.gestures = tokens[i++];
    const gestures = slots.gestures?.word;
    take(',');
    const gain = number('gain');
    take(')');
    const policy = { span: beats, step, threshold, mix, fade, gestures, gain };
    if (word(i) === 'follow') {
      const start = take('follow').start;
      take('(');
      const tempo = number('tempo');
      take(',');
      const key = number('key');
      take('st');
      take(',');
      const arrangement = number('arrangement');
      follow = { start, end: take(')').end };
      policy.follow = checkedFollow({ tempo, key, arrangement });
      inputs.push(...followInputs);
    }
    if (word(i) === 'evolve') {
      const start = take('evolve').start;
      take('{');
      do {
        const target = word(i);
        check(Object.hasOwn(targets, target), 'Expected an evolution target');
        check(!Object.hasOwn(rules, target), 'Duplicate evolution target ' + target);
        const start = take(target).start;
        const [unit] = targets[target];
        take('<');
        take('-');
        const terms = [];
        do {
          const sign = word(i) === '-' || (terms.length && word(i) === '+') ? tokens[i++] : null;
          const input = tokens[i++];
          const name = input?.word;
          check(!terms.some(t => t.name === name), 'Duplicate evolution input ' + name);
          take('*');
          const coefficient = tokens[i++];
          check(coefficient && /^\d/.test(coefficient.word) && coefficient.word.length <= 10,
            'Expected a coefficient for ' + target);
          const value = Number(coefficient.word) * (sign?.word === '-' ? -1 : 1);
          checkTerm(target, name, value);
          const end = unit ? take(unit).end : coefficient.end;
          terms.push({ name, value, input, sign, coefficient, start: (sign ?? input).start, end });
        } while (word(i) === '+' || word(i) === '-');
        rules[target] = { start, end: terms.at(-1).end, terms };
      } while (word(i) !== '}');
      evolve = { start, end: take('}').end };
    }
    span = Object.freeze({ start, end: take('}').end });
    config = checked(policy);
  }

  const eol = text.match(/\r\n?|\n/)?.[0] ?? '\n';
  function decimal(n) {
    if (typeof n === 'string') return n;
    const text = String(n).includes('e') ? n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '') : String(n);
    check(text.length <= 10 && Number(text) === n, 'Use numbers up to 10 characters in Refrain');
    return text;
  }
  const indentAt = at => text.slice(0, at).match(/(?:^|[\r\n])([ \t]*)$/)?.[1];
  function remove({ start, end }) {
    const comments = text.slice(start, end).match(/#[^\r\n]*/g) ?? [];
    const indent = indentAt(start) ?? '';
    if (!comments.length && text.startsWith(eol, end) && indentAt(start) != null) {
      start -= indent.length;
      end += eol.length;
    }
    const kept = comments.length ? comments.join(eol + indent) + eol + indent : '';
    return text.slice(0, start) + kept + text.slice(end);
  }
  function beforeBrace(parent, lines) {
    const at = parent.end - 1;
    const closing = indentAt(at);
    const indent = closing ?? indentAt(parent.start) ?? '';
    const tab = text.match(/[\r\n]([ \t]+)\S/)?.[1] || '  ';
    const body = lines.map(line => indent + tab + line).join(eol) + eol;
    return text.slice(0, at - (closing?.length ?? 0)) +
      (closing == null ? eol : '') + body + indent + text.slice(at);
  }
  const links = Object.entries(rules).flatMap(([target, rule]) =>
    rule.terms.filter(t => followInputs.includes(t.name)).map(t => [target, t.name]));
  function setFollow(patch, removeLinks = false) {
    check(span, 'Add a Refrain block first');
    if (patch === null) {
      if (!follow) return text;
      check(!links.length || removeLinks, 'Remove linked evolution inputs before disabling Follow');
      // Parse again after each deletion. Term signs change when the first
      // term disappears, and the last term can take an entire rule with it.
      let current = text;
      for (const [target, name] of links)
        current = createRefrainSource(current).setTerm(target, name, null);
      return links.length ? createRefrainSource(current).setFollow(null) : remove(follow);
    }
    check(patch && typeof patch === 'object' && !Array.isArray(patch), 'Expected follow controls');
    const next = checkedFollow({ ...(config.follow ?? followDefaults), ...patch });
    if (follow) return rewrite(patch, next, config.follow);
    const line = 'follow(tempo: ' + decimal(next.tempo) + ', key: ' +
      next.key + 'st, arrangement: ' + decimal(next.arrangement) + ')';
    if (!evolve) return beforeBrace(span, [line]);
    const indent = indentAt(evolve.start);
    return text.slice(0, evolve.start) + line + (indent == null ? ' ' : eol + indent) +
      text.slice(evolve.start);
  }
  function toggle(enabled) {
    check(span, 'Add a Refrain block first');
    if (!!enabled === !!evolve) return text;
    if (!enabled) return remove(evolve);
    const tab = indentAt(gesturesToken.start)?.slice(indentAt(span.start)?.length || 0) || '  ';
    return beforeBrace(span, [
      'evolve {',
      tab + 'turn <- visits * 0.095turn + bass * 0.18turn',
      tab + 'hue <- visits * 0.21turn + brightness * 0.4turn',
      tab + 'spread <- energy * 0.7 - visits * 0.06',
      tab + 'abstract <- visits * 0.13 + contrast * 0.55',
      tab + 'shift <- visits * 1pad + bass * 2pad',
      tab + 'swing <- visits * 0.04beat + brightness * 0.1beat',
      tab + 'pressure <- energy * 0.75 - visits * 0.08',
      '}',
    ]);
  }
  function setTerm(target, name, value, replace = name) {
    check(evolve, 'Enable evolution first');
    checkTerm(target, name, value ?? 0);
    const rule = rules[target];
    const term = rule?.terms.find(t => t.name === name);
    if (value === null) {
      if (!term) return text;
      if (rule.terms.length === 1)
        return remove(Object.keys(rules).length === 1 ? evolve : rule);
      if (term === rule.terms[0]) {
        const next = rule.terms[1];
        return remove({ start: term.start, end: next.sign.word === '+' ? next.input.start : next.start });
      }
      const previous = rule.terms[rule.terms.indexOf(term) - 1];
      return remove({ start: previous.end, end: term.end });
    }
    checkTerm(target, replace, value);
    const magnitude = decimal(Math.abs(value));
    if (!term) {
      check(name === replace, 'Select an existing term to change its input');
      const expr = name + ' * ' + magnitude + targets[target][0];
      if (!rule) return beforeBrace(evolve, [target + ' <- ' + (value < 0 ? '-' : '') + expr]);
      return text.slice(0, rule.end) + (value < 0 ? ' - ' : ' + ') + expr + text.slice(rule.end);
    }
    check(name === replace || !rule.terms.some(t => t.name === replace),
      'Duplicate evolution input ' + replace);
    const { sign, input, coefficient } = term;
    let result = text;
    if (Math.abs(value) !== Math.abs(term.value))
      result = result.slice(0, coefficient.start) + magnitude + result.slice(coefficient.end);
    if (name !== replace)
      result = result.slice(0, input.start) + replace + result.slice(input.end);
    if (value !== term.value && (value < 0) !== (sign?.word === '-')) {
      const next = value < 0 ? '-' : term === rule.terms[0] ? '' : '+';
      result = result.slice(0, term.start) + next + result.slice(sign?.end ?? input.start);
    }
    return result;
  }
  function update(patch, binding = track) {
    if (patch === null) return span ? remove(span) : text;
    check(patch && typeof patch === 'object' && !Array.isArray(patch), 'Expected refrain fields');
    if (Object.hasOwn(patch, 'follow')) {
      const { follow, ...settings } = patch;
      return createRefrainSource(update(settings, binding)).setFollow(follow);
    }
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
    return rewrite(patch, next, config);
  }
  function rewrite(patch, next, previous) {
    let result = text;
    const edits = Object.keys(patch)
      .filter((key) => next[key] !== previous[key])
      .sort((a, b) => slots[b].start - slots[a].start);
    for (const key of edits) {
      const { start, end } = slots[key];
      const value = decimal(next[key]);
      result = result.slice(0, start) + value + result.slice(end);
    }
    return result;
  }

  return { track, span, config, update, follow, setFollow, links, evolve, rules, inputs, targets, toggle, setTerm };
}
