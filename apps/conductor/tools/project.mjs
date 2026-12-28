// Node supplies the file contents. The same compiler as the player parses
// imports and resolves each specifier relative to its declaring score.
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const carbonLimit = 64 * 1024 * 1024;
const fileLimit = 512 * 1024;
const projectLimit = 2 * 1024 * 1024;
const fileCount = 32;

function localScore(root, name) {
  // Only accept the compiler's normalized, project-relative POSIX names.
  if (/[\\:\0]/.test(name) || name.split('/').some((s) => !s || s === '.' || s === '..'))
    throw Error('Expected a local path inside the score directory');
  if (extname(name).toLowerCase() !== '.mleko') throw Error('Expected a .mleko file');
  const file = realpathSync(join(root, name));
  const path = relative(root, file);
  if (isAbsolute(path) || path === '..' || path.startsWith('..' + sep))
    throw Error('File resolves outside the score directory');
  if (extname(file).toLowerCase() !== '.mleko') throw Error('Expected a .mleko file');
  return file;
}

function readScore(path, buffer, remaining, allowCarbon) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw Error('Expected a regular score file');
    // Bound the read itself even if a file grows while the project loads.
    // A standalone Deck score cannot import files. Only its entry point
    // can use the larger budget, and its typed header is checked below.
    const large = allowCarbon && stat.size > fileLimit;
    if (large && stat.size > carbonLimit) throw Error('Score exceeds 64 MiB');
    const limit = large ? stat.size + 1 : Math.min(fileLimit, remaining) + 1;
    if (large) buffer = Buffer.allocUnsafe(limit);
    let size = 0;
    while (size < limit) {
      const n = readSync(fd, buffer, size, limit - size);
      if (!n) break;
      size += n;
    }
    if (large) {
      if (size === limit) throw Error('Score grew during read');
      return buffer.subarray(0, size);
    }
    if (size > fileLimit) throw Error('Score exceeds 512 KiB');
    if (size > remaining) throw Error('Project exceeds 2 MiB');
    return buffer.subarray(0, size);
  } finally {
    closeSync(fd);
  }
}

export function loadProject(engine, path) {
  const entry = path instanceof URL ? fileURLToPath(path) : resolve(path);
  const root = realpathSync(dirname(entry));
  const filename = basename(entry);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const buffer = Buffer.allocUnsafe(fileLimit + 1);
  const sources = new Map();
  let remaining = projectLimit;

  function visit(name) {
    if (sources.has(name)) return;
    let code, imports;
    try {
      if (sources.size >= fileCount) throw Error('Project exceeds 32 files');
      const bytes = readScore(localScore(root, name), buffer, remaining, name === filename && engine.isCarbon);
      remaining -= bytes.length;
      code = decoder.decode(bytes);
      const carbon = name === filename && engine.isCarbon?.(code);
      if (!carbon && bytes.length > fileLimit) throw Error('Score exceeds 512 KiB');
      imports = carbon ? [] : engine.imports(code, name);
    } catch (error) {
      error.file = name;
      if (code !== undefined && Number.isInteger(error.offset)) {
        const skip = code.startsWith('\ufeff') ? 1 : 0;
        const lines = code.slice(skip, error.offset).split(/\r\n|\r|\n/);
        error.line = lines.length;
        error.column = [...lines.at(-1)].length + 1;
      }
      throw error;
    }
    // Visit shared dependencies once. Let the linker report cycles at the
    // actual import statement using its source map.
    sources.set(name, code);
    for (const dependency of imports) visit(dependency.path);
  }

  visit(filename);
  const source = sources.get(filename);
  sources.delete(filename);
  return { source, filename, files: Object.fromEntries(sources) };
}
