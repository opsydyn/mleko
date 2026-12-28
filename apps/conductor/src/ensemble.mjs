// Read only top-level track headers, never key bodies or embedded Milk.
// Source locations are in the same UTF-16 coordinates used by Studio.
export function readEnsemble(text) {
  const tokens = [];
  // A triple-quoted Milk program is opaque to this source mapper.
  const source = text.replace(/^[ \t]*"""[ \t]*\r?$[\s\S]*?^[ \t]*"""[ \t]*\r?$/gm,
    s => s.replace(/[^\r\n]/g, ' '));
  for (const match of source.matchAll(/#[^\n\r]*|"[^"\r\n]*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gu)) {
    if (match[0][0] === '#') continue;
    tokens.push({ word: match[0], start: match.index, end: match.index + match[0].length });
  }
  let i = 0, depth = 0, primary;
  const voices = [];
  const word = () => tokens[i]?.word;
  function fault(message, offset = tokens[i]?.start ?? text.length) {
    throw Object.assign(Error(message), {offset});
  }
  function take(w) {
    if (word() !== w) fault('Expected ' + w + ' in ensemble');
    return tokens[i++];
  }
  function identifier() {
    if (!/^[A-Za-z_]\w{0,79}$/.test(word() ?? '')) fault('Expected a track name');
    return tokens[i++].word;
  }
  function read(key, min, max, slots) {
    take(','); take(key); take(':');
    const start = tokens[i]?.start;
    const sign = word() === '-' ? (i++, -1) : 1;
    const value = Number(word()) * sign;
    if (!/^\d+(?:\.\d+)?$/.test(word()) || value < min || value > max)
      fault(key + ' must be between ' + min + ' and ' + max, start);
    slots[key] = { start, end: tokens[i++].end };
    return value;
  }
  while (i < tokens.length) {
    const kind = word();
    if (depth !== 1 || !['motion','voice'].includes(kind) || tokens[i+1]?.word !== '(') {
      depth += Number(kind === '{') - Number(kind === '}');
      i++;
      continue;
    }
    const start = tokens[i++].start;
    take('(');
    const name = identifier();
    const track = { name, start, slots: {} };
    if (kind === 'motion') {
      if (primary) fault('Use one lead motion block',start);
      primary = track;
    } else {
      if (!primary) fault('Place voice after the lead motion block', start);
      if (voices.length >= 3) fault('At most three additional voices',start);
      if (name === 'lead' || name === primary.name || voices.some(v=>v.name === name))
        fault('Duplicate voice ' + name,start);
      track.x = read('x',-1,1,track.slots);
      track.y = read('y',-1,1,track.slots);
      track.size = read('size',0.1,1,track.slots);
      track.coupling = word() === ',' ? read('coupling',-1,1,track.slots) : 0;
      voices.push(track);
    }
    track.close = take(')').start;
    track.body = take('{').start;
    let level = 1;
    while (i < tokens.length && level) {
      level += Number(word() === '{') - Number(word() === '}');
      i++;
    }
    if (level) fault('Unclosed ' + kind + ' block',start);
    track.end = tokens[i-1].end;
  }
  // Project each track onto the same roster. Blanking the others leaves
  // all original source positions and lexical declaration order intact.
  function project(active) {
    let code = '', offset = 0, delta = 0;
    for (const t of [primary, ...voices]) {
      code += text.slice(offset,t.start);
      if (t !== active) code += text.slice(t.start,t.end).replace(/[^\r\n]/g, ' ');
      else if (t === primary) code += text.slice(t.start,t.end);
      else {
        const header = 'motion(' + primary.name + ') ';
        delta = header.length - (t.body-t.start);
        code += header + text.slice(t.body,t.end);
      }
      offset = t.end;
    }
    return {code:code + text.slice(offset), address: n => delta && n >= active.body+delta ? n-delta : n};
  }
  return {primary, voices, project};
}
