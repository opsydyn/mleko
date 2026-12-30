// Adapt the source spans and linked types to a graph. No UI operation mutates
// the draft until its complete entry and all imports pass engine.check.
export function createPatchModel({ base, draft, result }, parse, inventory) {
  if (!result?.ok) throw Error(result?.message ?? 'Waiting for the compiler');
  const { engine } = base;
  const { source, options } = draft.snapshot();
  const doc = parse(source);
  const ports = inventory(engine, source, options, result);
  const rows = new Map([...doc.signals, ...doc.bindings].map((row) => [row.name, row]));
  const signals = doc.signals.map((row) => row.name);
  const numeric = [...ports.inputs, ...signals];
  const actors = ports.entities.map((item) => item.name);
  const destinations = [...ports.outputs, ...signals];
  const endpoints = new Set(ports.outputs);
  const edges = [];
  function expect(condition, message) {
    if (!condition) throw Error(message);
  }
  expect(
    ports.outputs.length && ports.inputs.length,
    'The patch needs a Surface and a stereo field, passage bank, Track.audio or Track.genre signal.'
  );
  for (const row of rows.values()) {
    expect(destinations.includes(row.name), 'Unsupported destination ' + row.name);
    for (const ref of row.refs) {
      expect(numeric.includes(ref.name), 'Cannot resolve ' + ref.name);
      edges.push({ from: ref.name, to: row.name, ref });
    }
    if (row.actor) {
      expect(actors.includes(row.actor), 'Cannot resolve Entity ' + row.actor);
      edges.push({ from: row.actor, to: row.name + ':entity' });
    }
  }
  function checked(text) {
    // Declarations and expressions are previewed against the real linked
    // scope, including the conductor, every module and the active cast.
    const preview = engine.check(text, options);
    if (!preview.ok) throw Error(preview.message);
    parse(text);
    return text;
  }
  function inputs(name) {
    const row = rows.get(name);
    return [
      ...ports.inputs,
      ...doc.signals.filter((item) => !row || item.start < row.start).map((s) => s.name),
    ];
  }
  function write(name, value, actor) {
    expect(destinations.includes(name), 'Unknown signal destination');
    if (/\.(morph|scatter)$/.test(name)) {
      actor ??= rows.get(name)?.actor ?? actors[0];
      expect(actors.includes(actor), 'Choose an Entity from the active cast');
    }
    return checked(doc.write(name, value, actor));
  }
  function connect(from, to, mix = false) {
    if (to.endsWith(':entity')) {
      const name = to.slice(0, -7);
      expect(actors.includes(from), 'An Entity socket needs a cast member, not a Signal.');
      expect(
        endpoints.has(name) && /\.(morph|scatter)$/.test(name),
        'Choose a morph or scatter Entity socket.'
      );
      expect(rows.has(name), 'Connect a Signal first, then choose its Entity.');
      return checked(doc.actor(name, from));
    }
    expect(
      numeric.includes(from),
      'A Signal socket needs a numeric source. Connect the Entity to a diamond.'
    );
    expect(destinations.includes(to), 'Choose a Signal destination.');
    expect(
      inputs(to).includes(from),
      'Signals can only reference earlier declarations. This link would create a cycle or a forward reference.'
    );
    const row = rows.get(to);
    return write(to, mix && row ? '(' + row.expression + ') + ' + from : from);
  }
  function change(name, token, value) {
    const row = rows.get(name);
    expect(row, 'Select a connected input.');
    if (row.refs.includes(token)) expect(inputs(name).includes(value), 'Choose an earlier Signal.');
    else {
      expect(row.numbers.includes(token), 'Select a coefficient.');
      expect(
        /^\d+(?:\.\d+)?$/.test(value) && Number(value) <= 32,
        'Use a coefficient between 0 and 32.'
      );
    }
    return checked(source.slice(0, token.start) + value + source.slice(token.end));
  }
  const remove = (name) =>
    checked(endpoints.has(name) ? doc.disconnect(name) : doc.removeSignal(name));
  const add = (name, expr) => checked(doc.addSignal(name, expr));
  return {
    source,
    options,
    doc,
    ports,
    edges,
    rows,
    signals,
    numeric,
    actors,
    inputs,
    connect,
    write,
    change,
    add,
    remove,
  };
}
