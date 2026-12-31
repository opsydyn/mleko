// A source map for the editor, not a second type checker. Blood checks the
// complete project before a draft is shown and again after each proposed edit.
// Offsets are UTF-16 indices in the original file, including its BOM and CRs.
export function createPatchSource(text) {
  const identifier = /^[A-Za-z_]\w{0,79}$/;
  const destination =
    /^[A-Za-z_]\w{0,79}\.(?:bend|twist|ripple|opacity|abstract|morph|scatter|q(?:[1-9]|[12]\d|3[0-2]))$/;
  function expect(valid, message) {
    if (!valid) throw Error(message);
  }
  function tokens(source) {
    expect(
      typeof source === 'string' && source.length <= 524288,
      'Expected a score of at most 512 KiB'
    );
    const list = [];
    const lexer =
      /\s+|#[^\r\n]*|"""|"(?:[^"\\\r\n]|\\.)*"|"[^"\r\n]*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gy;
    const fence = /^[ \t]*"""[ \t]*$/gm;
    let m;
    while ((m = lexer.exec(source))) {
      const word = m[0];
      if (word[0] === '#' || /^\s/.test(word)) continue;
      expect(word !== '"', 'Unclosed string');
      // Equation and shader bodies can contain arbitrary braces, quotes,
      // comments and even lines that look just like native bindings.
      if (word === '"""') {
        fence.lastIndex = lexer.lastIndex;
        expect(fence.exec(source), 'Unclosed Milk program');
        lexer.lastIndex = fence.lastIndex;
      }
      list.push({ word, start: m.index, end: lexer.lastIndex });
    }
    return list;
  }

  // Follow the boundaries of engine/signals.blood expressions, retaining each
  // occurrence. Evaluation order, units and name resolution belong to Blood.
  function expression(source, list, index) {
    const refs = [],
      numbers = [];
    const peek = () => list[index]?.word;
    function consume(word) {
      expect(peek() === word, 'Expected ' + word);
      index++;
    }
    function atom(depth) {
      expect(depth <= 16, 'Signal expression nested too deeply');
      const token = list[index++];
      expect(token, 'Expected a signal expression');
      const { word, start, end } = token;
      if (word === '-') return atom(depth + 1);
      if (word === '(') {
        sum(depth + 1);
        consume(')');
      } else if (/^\d/.test(word)) {
        numbers.push({ value: Number(word), start, end });
      } else {
        expect(identifier.test(word), 'Expected a signal reference or number');
        let name = word;
        if (peek() === '[') {
          index++;
          const n = list[index++]?.word;
          expect(/^\d+$/.test(n) && +n >= 1 && +n <= 9, 'Expected pearl 1 through 9');
          consume(']');
          consume('.');
          consume('pulse');
          name += '[' + Number(n) + '].pulse';
        } else if (peek() === '.') {
          index++;
          const member = list[index++];
          expect(member && identifier.test(member.word), 'Expected a signal property');
          name += '.' + member.word;
          if (member.word === 'genre' || member.word === 'audio') {
            consume('.');
            const property = list[index++];
            expect(
              property && identifier.test(property.word),
              'Expected a Track.' + member.word + ' property'
            );
            name += '.' + property.word;
          }
        }
        refs.push({ name, start, end: list[index - 1].end });
      }
    }
    function sum(depth) {
      atom(depth);
      while (peek() === '+' || peek() === '-' || peek() === '*') {
        index++;
        atom(depth);
      }
    }
    const exprStart = list[index]?.start;
    sum(0);
    const exprEnd = list[index - 1].end;
    const row = {
      expression: source.slice(exprStart, exprEnd),
      refs,
      numbers,
      exprStart,
      exprEnd,
    };
    return { row, index };
  }

  const list = tokens(text);
  const signals = [],
    bindings = [],
    seen = new Set();
  const boundary = new Set([
    'let',
    'bind',
    'source',
    'entity',
    'on',
    'envelope',
    'discover',
    'place',
    'listen',
    'swarm',
    'dance',
    'show',
    'choreograph',
    'conduct',
    'styles',
    'motion',
    '}',
  ]);
  const word = (i) => list[i]?.word;
  expect(
    word(0) === 'score' && word(1)?.startsWith('"') && word(2) === '{',
    'Expected a score'
  );
  let depth = 1;
  for (let i = 3; i < list.length; i++) {
    if (word(i) === '{') {
      depth++;
      continue;
    }
    if (word(i) === '}') {
      depth--;
      expect(depth > 0 || i === list.length - 1, 'Unexpected closing brace');
      continue;
    }
    if (depth !== 1) continue;
    const signal = word(i) === 'let' && word(i + 2) === ':' && word(i + 3) === 'Signal';
    const bind = word(i) === 'bind' && word(i + 2) === '.';
    if (!signal && !bind) continue;
    const start = list[i].start;
    let name = word(i + 1);
    let at = i + 4;
    const target = {};
    if (signal) {
      expect(identifier.test(name) && word(at++) === '=', 'Expected a Signal declaration');
    } else {
      const prop = word(i + 3);
      if (prop === 'width' || prop === 'fold') continue; // Fabric has its own bindings.
      name += '.' + prop;
      expect(destination.test(name), 'Unknown binding target ' + name);
      if (prop === 'morph' || prop === 'scatter') {
        const arg = list[at + 1];
        expect(
          word(at) === '(' && arg && identifier.test(arg.word) && word(at + 2) === ')',
          'Expected an Entity argument'
        );
        Object.assign(target, { actor: arg.word, actorStart: arg.start, actorEnd: arg.end });
        at += 3;
      }
      expect(word(at) === '<' && word(at + 1) === '-', 'Expected <- after binding target');
      at += 2;
    }
    const { row, index } = expression(text, list, at);
    expect(boundary.has(word(index)), 'Unexpected token after signal expression');
    const rows = signal ? signals : bindings;
    expect(!seen.has(name), 'Duplicate patch destination ' + name);
    seen.add(name);
    rows.push({ name, start, end: row.exprEnd, ...target, ...row });
    i = index - 1;
  }
  expect(depth === 0, 'Unclosed score');

  const eol = text.match(/\r\n?|\n/)?.[0] ?? '\n';
  const close = list.at(-1).start;
  const prefix = (at) =>
    text.slice(
      Math.max(text.lastIndexOf('\n', at - 1), text.lastIndexOf('\r', at - 1)) + 1,
      at
    );
  const indent = prefix((bindings[0] ?? signals[0] ?? list[3]).start);
  function insert(at, code) {
    const leading = prefix(at);
    const pad = /^[ \t]+$/.test(indent) ? indent : '  ';
    const ownLine = /^[ \t]*$/.test(leading);
    const pos = ownLine ? at - leading.length : at;
    return text.slice(0, pos) + (ownLine ? '' : eol) + pad + code + eol + text.slice(pos);
  }
  function remove(row) {
    expect(row, 'Unknown patch destination');
    const leading = prefix(row.start);
    const ending = /^[ \t]*(?:\r\n?|\n)/.exec(text.slice(row.end));
    if (/^[ \t]*$/.test(leading) && ending)
      return text.slice(0, row.start - leading.length) + text.slice(row.end + ending[0].length);
    return text.slice(0, row.start) + text.slice(row.end);
  }
  function checked(value) {
    expect(typeof value === 'string', 'Expected a signal expression');
    const code = value.trim(),
      parts = tokens(code);
    const { index, row } = expression(code, parts, 0);
    expect(
      index === parts.length && row.exprStart === 0 && row.exprEnd === code.length,
      'Expected one signal expression'
    );
    return code;
  }
  function argument(row, entity, source = text) {
    expect(
      row?.actor && typeof entity === 'string' && identifier.test(entity),
      'Expected an Entity for morph or scatter'
    );
    return source.slice(0, row.actorStart) + entity + source.slice(row.actorEnd);
  }
  function write(name, value, entity) {
    const code = checked(value);
    const row = signals.find((r) => r.name === name) ?? bindings.find((r) => r.name === name);
    if (row) {
      // Replace the later span first, so an Entity name of any length
      // can be installed without rebasing the expression offsets.
      const edited = text.slice(0, row.exprStart) + code + text.slice(row.exprEnd);
      return entity == null ? edited : argument(row, entity, edited);
    }
    expect(
      typeof name === 'string' && destination.test(name),
      'Unknown patch destination ' + name
    );
    const actor = /\.(morph|scatter)$/.test(name);
    if (actor)
      expect(
        typeof entity === 'string' && identifier.test(entity),
        'Expected an Entity for morph or scatter'
      );
    else expect(entity == null, 'Only morph and scatter accept an Entity');
    return insert(close, 'bind ' + name + (actor ? '(' + entity + ')' : '') + ' <- ' + code);
  }
  function addSignal(name, value) {
    expect(typeof name === 'string' && identifier.test(name), 'Expected a Signal name');
    expect(!signals.some((r) => r.name === name), 'Duplicate Signal ' + name);
    return insert(bindings[0]?.start ?? close, 'let ' + name + ' : Signal = ' + checked(value));
  }
  return {
    signals,
    bindings,
    write,
    addSignal,
    actor: (name, entity) =>
      argument(
        bindings.find((r) => r.name === name),
        entity
      ),
    disconnect: (name) => remove(bindings.find((r) => r.name === name)),
    removeSignal: (name) => remove(signals.find((r) => r.name === name)),
  };
}
