// Port names come from the checked, linked scope. This function is also
// embedded as-is by the offline packer, with no dependency on the DOM.
export function createPatchPorts(engine, source, options = {}, plan) {
  plan ??= engine.check(source, options);
  if (!plan.ok) throw Error(plan.message);
  const linked = engine.link(source, options);
  if (!linked.ok) throw Error(linked.message);
  const imports = engine.imports(source, options.filename);

  // The host removes Milk before compiling declarations. Its embedded program
  // lines may themselves contain arbitrary braces, quotes and score-like text.
  function scoreText(text) {
    if (!plan.milk) return text;
    const start = text.search(/^[ \t]*source[ \t]+[A-Za-z_]\w*[ \t]*:[ \t]*Milk\b/m);
    if (start < 0) throw Error('Cannot locate linked Milk preset');
    let program = false;
    for (const match of text.slice(start).matchAll(/[^\n]+/g)) {
      if (program) {
        if (match[0].trim() === '"""') program = false;
        continue;
      }
      const line = match[0].split('#', 1)[0].trim();
      if (line.endsWith('"""')) program = true;
      if (line === '}')
        return text.slice(0, start) + text.slice(start + match.index + match[0].length);
    }
    throw Error('Cannot locate end of linked Milk preset');
  }

  const words = [];
  for (const [word] of scoreText(linked.source).matchAll(/#[^\r\n]*|"[^"\r\n]*"|\w+|\S/gu)) {
    if (!word.startsWith('#')) words.push(word);
  }
  const actors = new Map(),
    solos = new Map(),
    cast = new Set();
  const timeline = plan.swarm?.timeline;
  let depth = 0,
    choreograph = false,
    surface,
    track,
    field,
    bank;
  function actor(name) {
    cast.add(solos.get(name) ?? name);
  }
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === '{') depth++;
    else if (word === '}') {
      depth--;
      if (depth === 1) choreograph = false;
    } else if (
      depth === 1 &&
      word === 'source' &&
      words[i + 2] === ':' &&
      words[i + 3] === 'Track'
    ) {
      track = words[i + 1];
    } else if (depth === 1 && word === 'let' && words[i + 2] === ':') {
      const name = words[i + 1],
        type = words[i + 3];
      if (type === 'StereoField') field = name;
      if (type === 'Memory' && words[i + 5] === 'Passage') bank = name;
      if (type === 'Surface') surface = name;
      if (type === 'Entity') actors.set(name, words[i + 5]);
      if (type === 'Composite' && words[i + 5] === 'solo') solos.set(name, words[i + 7]);
    } else if (
      depth === 1 &&
      timeline &&
      word === 'choreograph' &&
      words[i + 1] === '(' &&
      words[i + 2] === surface &&
      words[i + 3] === ','
    ) {
      // Only a member of this linked choreography can be a morph or scatter
      // target. A section override may introduce a new local actor.
      choreograph = true;
      actor(words[i + 6]); // choreograph(surface, start: actor, ...)
    } else if (choreograph && depth >= 2 && words[i + 1] === '(') {
      if (word === 'explode') actor(words[i + 4]); // explode(into: actor, ...)
      if (word === 'morph' || word === 'reassemble') actor(words[i + 2]);
    }
  }

  for (const name of plan.motionActors ?? []) actor(name);
  const entities = [...cast].map((name) => ({ name, type: actors.get(name) }));
  const inputs = [],
    genreChoices = [],
    outputs = [];
  function properties(list, name, keys) {
    for (const key of keys) list.push(name + '.' + key);
  }
  // Offer the first style weight in + Signal. Once used, all four become
  // ordinary inputs on the canvas and in the source menus.
  if (track)
    properties(plan.routes?.genre ? inputs : genreChoices, track + '.genre', [
      'trance',
      'techno',
      'metal',
      'other',
    ]);
  if (track && plan.routes?.audio)
    properties(inputs, track + '.audio', ['pulse', 'bass', 'width', 'brightness']);
  if (field) properties(inputs, field, ['sideEnergy', 'midEnergy', 'level', 'correlation']);
  if (bank) {
    properties(inputs, bank, [
      'pulse',
      'beat',
      'transient',
      'widen',
      'narrow',
      'manual',
      'key',
    ]);
    for (let key = 1; key <= 9; key++) inputs.push(bank + '[' + key + '].pulse');
  }
  if (surface) {
    properties(outputs, surface, ['bend', 'twist', 'ripple', 'opacity']);
    if (timeline) properties(outputs, surface, ['abstract', 'morph', 'scatter']);
  }
  if (plan.conduct) {
    const reserved = new Set(plan.conduct.outputs.map((output) => output.target));
    for (let i = 1; i <= 32; i++) {
      if (!reserved.has('q' + i)) outputs.push(plan.milk.name + '.q' + i);
    }
  }
  return { inputs, outputs, entities, imports, genreChoices, surface };
}
