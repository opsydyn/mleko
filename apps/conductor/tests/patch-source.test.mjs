import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createPatchSource } from '../src/patch-source.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const main = read('Moire.mleko').toString();
const files = Object.fromEntries(
  ['Ice', 'Taffeta', 'Midway'].map((n) => [n + '.mleko', read(n + '.mleko').toString()])
);
const build = () =>
  makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')), {
    filename: 'Moire.mleko',
    files,
  });
const find = (rows, name) => rows.find((r) => r.name === name);
function accept(engine, code) {
  const plan = engine.compile(code);
  assert.equal(plan.ok, true, plan.message);
  return plan;
}

test('the patch map matches the Blood program and all untouched source survives a round trip', async () => {
  const engine = await build();
  for (const code of [main, engine.link(main).source, read('examples/Thread.mleko').toString()]) {
    const plan = accept(engine, code);
    const patch = createPatchSource(code);
    assert.deepEqual(
      patch.bindings.map((row) => row.name.split('.')[1]).sort(),
      [...plan.routes.targets].sort()
    );
    for (const row of [...patch.signals, ...patch.bindings]) {
      assert.equal(code.slice(row.exprStart, row.exprEnd), row.expression);
      assert.equal(patch.write(row.name, row.expression), code);
      for (const ref of row.refs) assert.equal(code.slice(ref.start, ref.end), ref.name);
      for (const n of row.numbers) assert.equal(Number(code.slice(n.start, n.end)), n.value);
      if (row.actor) assert.equal(code.slice(row.actorStart, row.actorEnd), row.actor);
    }
  }
  const { signals, bindings } = createPatchSource(main);
  assert.deepEqual(
    signals.map((s) => s.name),
    ['width', 'lift', 'strike']
  );
  assert.deepEqual(
    find(signals, 'strike').refs.map((r) => r.name),
    ['pearls.transient', 'pearls.beat', 'pearls.manual']
  );
  assert.deepEqual(
    find(bindings, 'ring.twist').numbers.map((n) => n.value),
    [1, 0.8]
  );
  assert.equal(find(bindings, 'ring.morph').actor, 'bloom');
  assert.equal(find(bindings, 'ring.scatter').actor, 'shards');
  assert.equal(find(bindings, 'backdrop.q13').refs.length, 2);
});

test('UTF-16 spans survive mixed line endings, comments, repeated uses, unary signs and pearl indices', async () => {
  const engine = await build();
  const part = '-(pearls [ 3 ] . pulse + # 🎧\r\n     pearls[3].pulse * (1 - 0.125))';
  const code =
    '\ufeff# ✨ bind ring.ripple <- 2\r\n' +
    main
      .replaceAll('\n', '\r\n')
      .replace('Moiré"', '{ let false : Signal = 8 }"')
      .replace('ring.ripple <- pearls.pulse', 'ring . ripple < - ' + part + ' # End')
      .replace('ring.morph(bloom)', 'ring.morph( # bloom\n  bloom )');
  accept(engine, code);
  const model = createPatchSource(code);
  assert.equal(model.bindings.length, 8);
  const ripple = find(model.bindings, 'ring.ripple');
  assert.equal(ripple.expression, part);
  assert.deepEqual(
    ripple.refs.map((r) => r.name),
    ['pearls[3].pulse', 'pearls[3].pulse']
  );
  assert.deepEqual(
    ripple.refs.map((r) => code.slice(r.start, r.end)),
    ['pearls [ 3 ] . pulse', 'pearls[3].pulse']
  );
  assert.deepEqual(
    ripple.numbers.map((n) => n.value),
    [1, 0.125]
  );
  assert.equal(model.write('ring.ripple', part), code);
  assert.equal(model.write('ring.ripple', 'lift'), code.replace(part, 'lift'));
  assert.equal(model.actor('ring.morph', 'spindle'), code.replace('  bloom )', '  spindle )'));
  const added = model.addSignal('vine', 'pearls[4].pulse');
  assert.ok(added.includes('  let vine : Signal = pearls[4].pulse\r\n  bind ring.bend'));
  assert.equal(createPatchSource(added).removeSignal('vine'), code);
  accept(engine, added);
});

test('a visual rewire, actor change and Milk output drive measured changes in the real WASM engine', async () => {
  const engine = await build();
  const before = accept(engine, main);
  const field = { sideEnergy: 0.25, midEnergy: 0.75, level: 0.125, correlation: 0.5 };
  const modulate = () => engine.modulate(0, field, [], 4, 0);
  assert.equal(modulate().scatter, 0.85);
  let code = createPatchSource(main).addSignal('gate', 'pearls[4].pulse * field.level');
  code = createPatchSource(code).write('ring.scatter', 'gate * 2', 'spindle');
  code = createPatchSource(code).write('backdrop.q17', 'gate');
  code = createPatchSource(code).actor('ring.morph', 'halo');
  code = createPatchSource(code).write('width', 'field.midEnergy * 0.25');
  const next = engine.check(code);
  assert.equal(next.ok, true, next.message);
  assert.equal(engine.current, before);
  assert.equal(modulate().scatter, 0.85);
  assert.notEqual(next.routes.scatterTarget, before.routes.scatterTarget);
  assert.notEqual(next.routes.morphTarget, before.routes.morphTarget);
  const accepted = accept(engine, code);
  assert.equal(accepted.swarm.forms[accepted.routes.scatterTarget].model.name, 'Spindle');
  assert.equal(accepted.swarm.forms[accepted.routes.morphTarget].model.name, 'Orrery');
  assert.equal(modulate().scatter, 0.25);
  assert.equal(modulate().milk.q17, 0.125);
  assert.equal(modulate().morph, 0.75 * 0.25 * 0.44);
  code = createPatchSource(code).disconnect('ring.scatter');
  accept(engine, code);
  assert.equal(modulate().scatter, 0);
  code = createPatchSource(code).write('ring.scatter', 'pearls.manual * 0.75', 'shards');
  accept(engine, code);
  assert.equal(modulate().scatter, 0.75);
});

test('the source editor leaves type, cast, scope and single-writer diagnostics to the linked compiler', async () => {
  const engine = await build();
  const plan = accept(engine, main);
  const model = createPatchSource(main);
  for (const candidate of [
    model.actor('ring.morph', 'field'),
    model.write('width', 'lift'),
    model.write('width', 'width'),
    model.write('ring.bend', 'pearls.unknown'),
    model.write('backdrop.q31', 'width'),
    model.removeSignal('lift'),
    model.addSignal('halo', '1'),
    model.write('ring.twist', 'field.level + 33'),
  ]) {
    const result = engine.check(candidate);
    assert.equal(result.ok, false, result.message);
    assert.equal(engine.current, plan);
  }
});

test('source mapping ignores Fabric, shader fences, nested handlers and quoted route-like text', () => {
  for (const code of [
    ...Object.values(files),
    read('Duet.mleko').toString(),
    read('Ibiza.mleko').toString(),
  ]) {
    const map = createPatchSource(code);
    assert.deepEqual(map.bindings, []);
    assert.deepEqual(map.signals, []);
  }
  const shader =
    '    frame : Milk.Frame = """\n } bind board.q7 <- foo {\n // } """\n let wrong : Signal = 4\n    """';
  const source =
    'score "let mask : Signal = 2" {\n  source board : Milk.Preset = milk("demo.milk") {\n' +
    shader +
    '\n  }\n  entity Twig { let fake : Signal = 1 }\n  # bind board.q5 <- 3\n  bind board.q4 <- field.sideEnergy\n}';
  const map = createPatchSource(source);
  assert.equal(map.signals.length, 0);
  assert.deepEqual(
    map.bindings.map((r) => r.name),
    ['board.q4']
  );
  assert.equal(
    map.write('board.q4', 'field.level'),
    source.replace('field.sideEnergy', 'field.level')
  );
});

test('disconnecting and adding routes preserves adjacent statements, trailing comments and the final brace', () => {
  const code =
    'score "Patch" { let color:Signal=raw bind skin.bend<-color bind skin.opacity<-color # keep\n} # tail';
  const map = createPatchSource(code);
  assert.equal(map.disconnect('skin.bend'), code.replace('bind skin.bend<-color', ''));
  assert.equal(map.disconnect('skin.opacity'), code.replace('bind skin.opacity<-color', ''));
  assert.equal(
    map.write('skin.ripple', 'color'),
    code.replace('} # tail', '  bind skin.ripple <- color\n} # tail')
  );
  assert.equal(createPatchSource(map.addSignal('v', 'color')).signals.length, 2);
  assert.equal(
    createPatchSource(main).write('ring.morph', 'pearls.beat', 'shards'),
    main.replace(
      'ring.morph(bloom) <- width * 0.44 + pearls.widen * 0.65',
      'ring.morph(shards) <- pearls.beat'
    )
  );
});

test('invalid edits cannot introduce extra statements or consume a neighbouring declaration', () => {
  const model = createPatchSource(main);
  for (const expression of [
    'bad }',
    '',
    'field.',
    'pearls[0].pulse',
    '1beat',
    '1 +',
    '(1',
    '1 # hide',
    '3\nbind ring.ripple <- field.level',
    '2 / 3',
    '2*'.repeat(30),
    '-'.repeat(500) + '1',
  ]) {
    assert.throws(() => model.write('width', expression));
  }
  assert.throws(() => model.actor('ring.ripple', 'halo'));
  assert.throws(() => model.actor('ring.scatter', 'halo) <- 1'));
  assert.throws(() => model.write('ring.morph(halo)', 'width'));
  assert.throws(() => model.addSignal('width', '1'));
  assert.throws(() => model.addSignal('bad name', '1'));
  assert.throws(() => model.removeSignal('missing'));
  assert.throws(() => model.disconnect('missing'));
  assert.throws(() => model.write('backdrop.q33', '1'));
  assert.throws(() => createPatchSource(main.slice(0, -2)));
  assert.throws(() => createPatchSource(main.replace('ring.twist', 'ring.morph')));
  assert.throws(() => createPatchSource(main.replace('0.76', '0.76s')));
  assert.throws(() => createPatchSource('score "X" { """\n}'));
});
