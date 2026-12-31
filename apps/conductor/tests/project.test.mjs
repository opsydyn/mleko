import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeEngine } from '../src/engine.mjs';
import { checkScores } from '../tools/check.mjs';
import { loadProject } from '../tools/project.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const build = () => makeEngine(read('dist/mleko.wasm'), { events: [], kicks: [] });
const main =
  'score "Satin" {\n' +
  '  import stage from "./parts/Arc.mleko" with (lines: 64)\n' +
  '  import weave from "./parts/Thread.mleko"\n' +
  '  import scene from "./parts/Show.mleko"\n}';
const arc = 'score "Arc" { import stage from "./base/Ring.mleko" }';
const ring = read('Ice.mleko').toString();
const thread = read('Taffeta.mleko').toString();
const scene = read('Midway.mleko').toString();

function writeSet(write, stage = ring) {
  write('set/parts/Arc.mleko', arc);
  write('set/parts/base/Ring.mleko', stage);
  write('set/parts/Thread.mleko', thread);
  write('set/parts/Show.mleko', scene);
  return write('set/Show.mleko', main);
}

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mleko-project-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name, data) => {
    const file = join(dir, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    return file;
  };
  async function check(...args) {
    const result = { stdout: '', stderr: '' };
    result.status = await checkScores(args.map((path) => join(dir, path)), {
      log(...words) {
        result.stdout += words.join(' ') + '\n';
      },
      error(message) {
        result.stderr += message + '\n';
      },
    });
    return result;
  }
  return { dir, write, check };
}

test('nested imports are relative to each importer and only reachable files are read', async (t) => {
  const engine = await build();
  const { write, check } = workspace(t);
  const path = writeSet(write);
  write('set/base/Ring.mleko', 'not the imported score');
  write('set/unused.mleko', Buffer.from([255]));
  const project = loadProject(engine, pathToFileURL(path));
  assert.deepEqual(project, {
    source: main,
    filename: 'Show.mleko',
    files: {
      'parts/Arc.mleko': arc,
      'parts/base/Ring.mleko': ring,
      'parts/Thread.mleko': thread,
      'parts/Show.mleko': scene,
    },
  });
  const record = engine.check(project.source, project);
  assert.ok(record.ok, record.message);
  assert.equal(record.rows, 64);
  assert.equal(record.weave.threads, 92);
  assert.ok(record.swarm && record.milk);
  const result = await check('set/Show.mleko');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /hybrid · Satin · 4 imports/);
});

test('CLI reports transitive errors at the original location and keeps checking other entries', async (t) => {
  const { dir, write, check } = workspace(t);
  const broken = ring.replace('ring.press', 'unknown.press');
  writeSet(write, broken);
  const result = await check('set/Show.mleko', 'set/parts/Thread.mleko');
  assert.equal(result.status, 1);
  const line = broken.slice(0, broken.indexOf('unknown.press')).split('\n').length;
  const location = join(dir, 'set', 'parts', 'base', 'Ring.mleko') + ':' + line + ':5:';
  assert.ok(result.stderr.startsWith(location + ' Unknown name'), result.stderr);
  assert.match(result.stdout, /weave · Taffeta/);
});

test('missing scores, invalid UTF-8 and cyclic imports are diagnosed locally', async (t) => {
  const { write, check } = workspace(t);
  const engine = await build();
  const entry = write('Main.mleko', 'score "A" { import stage from "./Ice.mleko" }');
  assert.throws(() => loadProject(engine, entry), { file: 'Ice.mleko', code: 'ENOENT' });
  write('Ice.mleko', Buffer.from([0xc3, 0x28]));
  assert.throws(() => loadProject(engine, entry), { file: 'Ice.mleko', message: /utf-8/i });
  write('Ice.mleko', 'score "B" { import stage from "./Main.mleko" }');
  const result = await check('Main.mleko');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /cyclic|cycle|circular/i);
});

test('import syntax errors preserve Unicode columns and CRLF lines in a dependency', async (t) => {
  const { write } = workspace(t);
  const engine = await build();
  const entry = write('Main.mleko', 'score "Test" { import stage from "./inner/Bad.mleko" }');
  const before = 'score "🪩" { import stage from "';
  const code = '\ufeff# ✨\r\n' + before + '../../bad.mleko" }';
  write('inner/Bad.mleko', code);
  assert.throws(() => loadProject(engine, entry), {
    file: 'inner/Bad.mleko',
    offset: code.indexOf('../../bad.mleko'),
    line: 2,
    column: [...before].length + 1,
  });
});

// Exercise the filesystem boundary independently of syntax and linker limits.
function dependencies(...paths) {
  return { imports: (_, name) => (name === 'Main.mleko' ? paths.map((path) => ({ path })) : []) };
}

test('only regular .mleko files inside the project can be read, including symlink targets', (t) => {
  const { dir, write } = workspace(t);
  const entry = write('set/Main.mleko', '');
  const out = write('set-other/Outside.mleko', '');
  const other = write('set/secret.txt', '');
  symlinkSync(out, join(dir, 'set/Link.mleko'));
  symlinkSync(dirname(out), join(dir, 'set/sub'), 'dir');
  symlinkSync(other, join(dir, 'set/Disguised.mleko'));
  for (const path of ['Link.mleko', 'sub/Outside.mleko', '../set-other/Outside.mleko', out])
    assert.throws(() => loadProject(dependencies(path), entry), /score directory/);
  for (const path of ['secret.txt', 'Disguised.mleko'])
    assert.throws(() => loadProject(dependencies(path), entry), /\.mleko file/);
  assert.throws(() => loadProject(dependencies(), other), /\.mleko file/);
  mkdirSync(join(dir, 'set/Folder.mleko'));
  assert.throws(() => loadProject(dependencies('Folder.mleko'), entry), /regular score file/);
});

test('limits count the root, UTF-8 bytes and distinct reachable files exactly once', (t) => {
  const { write } = workspace(t);
  const page = 'é'.repeat(256 * 1024);
  const entry = write('Main.mleko', page);
  const names = Array.from({ length: 32 }, (_, i) => i + '.mleko');
  for (const name of names) write(name, '');
  const load = (paths) => loadProject(dependencies(...paths), entry);
  assert.equal(Object.keys(load(names.slice(1)).files).length, 31);
  assert.throws(() => load(names), /32 files/);
  const three = names.slice(0, 3);
  for (const name of three) write(name, page);
  assert.equal(load([...three, ...three]).source, page);
  write(names[3], 'x');
  assert.throws(() => load(names.slice(0, 4)), /2 MiB/);
  write(names[0], page + 'x');
  assert.throws(() => load([names[0]]), /512 KiB/);
});

test('Standalone Longplay scores exceed project limits without changing multi-file import limits',async t=>{
  const {write}=workspace(t),engine=await build();
  const head='# '+'x'.repeat(2*1024*1024)+'\n';
  const code=head+read('Longplay.mleko').toString();
  const entry=write('Solo.mleko',code);
  const loaded=loadProject(engine,entry);
  assert.equal(loaded.source,code);
  assert.equal(engine.check(code).gestures.length,529);
  assert.deepEqual(loaded.files,{});
  const ordinary=write('Main.mleko',head+main);
  assert.throws(()=>loadProject(engine,ordinary),/512 KiB/);
});
