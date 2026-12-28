import { createMilkCatalogue } from './catalogue.mjs';
import { createMilkSource } from './source.mjs';

// The same closed implementation is used in Node and in the offline HTML.
export function createMilkCore() {
  const catalogue = createMilkCatalogue(),
    source = createMilkSource(catalogue);
  const fields = new Map(catalogue.map((field) => [field.path, field]));
  const stages = new Map([...source.stages.values()].map((stage) => [stage.path, stage]));
  const maxScoreBytes = 512 * 1024;
  const encoder = new TextEncoder();
  const output = new WeakMap();
  const freeze = Object.freeze;
  const identity = (offset) => offset;
  const declaration = /^[ \t]*source[ \t]+([a-zA-Z_]\w*)[ \t]*:[ \t]*Milk\b/gm;
  const open =
    /^[ \t]*source[ \t]+(\w+)\s*:\s*Milk\.Preset\s*=\s*milk\(\s*("(?:[^"\\\r\n]|\\.)*")\s*\)\s*\{\s*(?:#.*)?$/;
  const nativeTokens = /#[^\n\r]*|"[^"\r\n]*"?|[A-Za-z_]\w*|[{}]/g;

  function fail(message, offset = 0) {
    throw Object.assign(Error(message), { offset });
  }
  function validate(field, value) {
    if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value)))
      return 'Expected a finite float32 value';
    if (field.kind === 'flag' && value !== 0 && value !== 1) return 'Expected 0 or 1';
    if (field.kind === 'integer' && !Number.isInteger(value)) return 'Expected a whole number';
    if (field.nonZero && Math.fround(value) === 0) return 'Zero is not valid';
    if (field.min !== null && value < field.min) return 'Minimum is ' + field.min;
    if (field.max !== null && value > field.max) return 'Maximum is ' + field.max;
    return null;
  }

  function parseBinding(text, start) {
    const stop = text.indexOf('\n', start);
    const match = open.exec(text.slice(start, stop < 0 ? undefined : stop).replace(/\r$/, ''));
    if (!match || stop < 0) fail('Expected source name : Milk.Preset = milk("file.milk") {', start);
    const name = match[1];
    if (name.length > 80) fail('Milk binding exceeds 80 characters', start);
    let filename;
    try {
      filename = JSON.parse(match[2]);
    } catch {
      fail('Invalid Milk filename', start);
    }
    if (!filename || filename.length > 255 || /[\x00-\x1f/\\]/.test(filename))
      fail('Use a filename without a directory', start);

    const entries = new Map(),
      overrides = new Map();
    const insert = stop + 1;
    let offset = insert,
      original,
      end,
      close;
    while (offset < text.length) {
      const newline = text.indexOf('\n', offset);
      const next = newline < 0 ? text.length : newline + 1;
      const full = text.slice(offset, next);
      const line = full.split('#', 1)[0].trim();
      const at = offset + full.indexOf(line);
      if (line === '}') {
        close = offset;
        end = next;
        break;
      }
      offset = next;
      if (!line) continue;
      const program = /^([\w.\[\]]+)\s*:\s*([\w.]+)\s*=\s*"""$/.exec(line);
      if (program) {
        const [, path, type] = program;
        const stage = stages.get(path);
        if (!stage) fail('Unknown Milk program ' + path, at);
        if (stage.type !== type)
          fail(path + ' expects ' + stage.type + ', found ' + type, at + line.indexOf(type));
        if (overrides.has(stage.name)) fail('Duplicate Milk program ' + path, at);
        const lines = [];
        const indent = full.slice(0, full.indexOf(line)) + '  ';
        let closed = false;
        while (offset < text.length) {
          const stop = text.indexOf('\n', offset);
          const body = text.slice(offset, stop < 0 ? undefined : stop).replace(/\r$/, '');
          const start = offset;
          offset = stop < 0 ? text.length : stop + 1;
          if (body.trim() === '"""') {
            closed = true;
            break;
          }
          if (/[\r\0]/.test(body)) fail('Invalid Milk program line', start);
          if (lines.length === 9999) fail(path + ' exceeds 9999 lines', start);
          const code = body.startsWith(indent) ? body.slice(indent.length) : body;
          lines.push({ text: code, offset: start + body.length - code.length });
        }
        if (!closed) fail('Missing closing """ for ' + path, at);
        overrides.set(stage.name, { lines, at });
        continue;
      }
      if (/^original\b/.test(line)) {
        if (original) fail('Duplicate Milk.Source archive', at);
        const archived = /^original\s*:\s*Milk\.Source\s*=\s*base64\("([A-Za-z0-9+/=]+)"\)$/.exec(
          line
        );
        if (!archived) fail('Expected original : Milk.Source = base64("…")', at);
        let raw;
        try {
          raw = atob(archived[1]);
        } catch {
          fail('Invalid Milk.Source base64', at);
        }
        if (btoa(raw) !== archived[1]) fail('Invalid Milk.Source base64', at);
        try {
          original = source.parse(raw);
        } catch (error) {
          fail(error.message, at);
        }
        continue;
      }
      const property = /^([\w.\[\]]+)\s*:\s*([\w.]+)\s*=\s*(\S+)$/.exec(line);
      if (!property) fail('Expected property.path : Milk.Type = literal', at);
      const [, path, type, token] = property;
      const field = fields.get(path);
      if (!field) fail('Unknown Milk property ' + path, at);
      if (entries.has(path)) fail('Duplicate Milk property ' + path, at);
      if (type !== field.type)
        fail(
          path + ' expects ' + field.type + ', found ' + type,
          at + line.indexOf(type, line.indexOf(':') + 1)
        );
      const position = at + line.length - token.length;
      const literal =
        field.kind === 'flag' && /^(true|false)$/.test(token)
          ? String(Number(token === 'true'))
          : token;
      if (literal.length > 80 || !source.number.test(literal))
        fail('Expected a ' + type + ' numeric literal', position);
      entries.set(path, { field, literal, offset: position, length: token.length });
    }
    if (end === undefined) fail('Missing closing brace for Milk.Preset', start);
    const base = original ?? source.parse('[preset00]\n');
    const diagnostics = base.diagnostics.slice();
    const properties = Object.create(null),
      changes = [];
    function bind(field, literal, entry) {
      const { path, type } = field;
      const prior = base.records.get(path);
      const unchanged = prior?.valid && literal === prior.literal;
      const value = Number(literal);
      const issue = validate(field, value);
      if (issue) {
        if (!unchanged) fail(path + ' · ' + type + ' · ' + issue, entry.offset);
        diagnostics.push(
          freeze({ line: prior.line, message: path + ' · ' + issue + ' (original retained)' })
        );
      }
      if (!unchanged) changes.push({ field, literal });
      properties[path] = freeze({
        type,
        value,
        literal,
        offset: entry?.offset,
        length: entry?.length,
        line: prior?.line,
        origin: !unchanged ? 'authored' : issue ? 'legacy' : 'source',
      });
    }
    for (const entry of entries.values()) bind(entry.field, entry.literal, entry);
    for (const record of base.records.values()) {
      if (record.valid && !entries.has(record.field.path)) bind(record.field, record.literal);
    }
    let raw, changed, blocks;
    try {
      ({ raw, changed, blocks } = source.patch(base, changes, overrides));
    } catch (error) {
      fail(error.message, error.offset ?? start);
    }
    const preset = freeze({
      name,
      filename,
      type: 'Milk.Preset',
      properties: freeze(properties),
      blocks,
      diagnostics: freeze(diagnostics),
      byteLength: raw.length,
      originalLength: original?.raw.length ?? 0,
      changed,
    });
    output.set(preset, { raw, original: original?.raw });
    return { start, insert, close, end, preset };
  }

  function readScore(text) {
    if (text.length > maxScoreBytes || encoder.encode(text).length > maxScoreBytes)
      fail('Score exceeds 512 KiB');
    const first = text.matchAll(declaration).next().value;
    if (!first) return { code: text, address: identity, preset: null };
    const block = parseBinding(text, first.index);
    const { start, end, preset } = block;
    const duplicate = text.slice(end).search(declaration);
    if (duplicate >= 0) fail('Use one Milk.Preset per score', end + duplicate);
    const code = text.slice(0, start) + text.slice(end);
    const address = (offset) => (offset < start ? offset : offset + end - start);
    let depth = 0,
      scope,
      previous = '';
    for (const m of code.matchAll(nativeTokens)) {
      const token = m[0];
      if (token.startsWith('#')) continue;
      if (m.index >= start && scope === undefined) scope = depth;
      if (token === preset.name && ['source', 'let', 'entity', 'as'].includes(previous))
        fail('Duplicate binding ' + token, start);
      if (token === '{') depth++;
      if (token === '}') depth--;
      previous = token;
    }
    if ((scope ?? depth) !== 1 || !/^\s*(?:#[^\r\n]*\s*)*score\s+"[^"\r\n]*"\s*\{/.test(code))
      fail('Place Milk.Preset directly inside a score', start);
    return { ...block, code, address };
  }

  function importScore(bytes, filename, template, { programs = false } = {}) {
    const original = source.bytesToString(bytes);
    const base = source.parse(original);
    const existing = readScore(template);
    const code = existing.code;
    const score = /^([ \t]*)score\s+"[^"\r\n]*"\s*\{[^\S\r\n]*(?:#[^\r\n]*)?(\r?\n)/m.exec(code);
    if (!score) fail('Open a score with a line break after its opening brace');
    const at = existing.start ?? score.index + score[0].length;
    const used = new Set(code.match(/[A-Za-z_]\w*/g));
    let name = existing.preset?.name ?? 'backdrop';
    for (let i = 2; !existing.preset && used.has(name); i++) name = 'backdrop' + i;
    const head = '  source ' + name + ' : Milk.Preset = milk(' + JSON.stringify(filename) + ') {';
    const lines = [],
      visible = [];
    if (programs) {
      for (const [key, body] of base.programs) {
        const stage = source.stages.get(key);
        // Ambiguous numbering and delimiter collisions stay archived.
        if (!stage || body.some((line, i) => line.index !== i + 1 || line.text.trim() === '"""'))
          continue;
        visible.push('    ' + stage.path + ' : ' + stage.type + ' = """');
        for (const line of body) visible.push(line.text ? '      ' + line.text : '');
        visible.push('    """', '');
      }
    }
    for (const { field, valid, literal } of base.records.values()) {
      if (valid) lines.push('    ' + field.path + ' : ' + field.type + ' = ' + literal);
    }
    lines.push('    original : Milk.Source = base64("' + btoa(original) + '")', '  }', '');
    const assemble = (programs) =>
      code.slice(0, at) + [head, ...programs, ...lines].join(score[2]) + code.slice(at);
    let result = assemble(visible);
    if (visible.length && encoder.encode(result).length > maxScoreBytes) result = assemble([]);
    readScore(result);
    return result;
  }

  function data(preset, original) {
    const pair = output.get(preset);
    if (!pair) throw Error('Expected a checked Milk.Preset');
    if (original && pair.original === undefined) throw Error('No original .milk file');
    return original ? pair.original : pair.raw;
  }
  return freeze({
    catalogue,
    maxScoreBytes,
    maxMilkBytes: source.maxBytes,
    readScore,
    importScore,
    exportMilk: (preset, original = false) => source.stringToBytes(data(preset, original)),
    preview: (preset, original = false) => source.display(data(preset, original)),
  });
}
export const milkCore = createMilkCore();
