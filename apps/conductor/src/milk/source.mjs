// Treat the file as bytes. Decode individual program lines for editing while
// preserving the original bytes of every untouched span, including comments.
export function createMilkSource(catalogue) {
  const maxBytes = 256 * 1024;
  const encoder = new TextEncoder();
  const keys = new Map(catalogue.map((field) => [field.key.toLowerCase(), field]));
  const header = /^(milkdrop_preset_version|psversion(?:_warp|_comp)?)$/i;
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const program =
    /^((?:per_frame_init|per_frame|per_pixel|warp|comp)_|(?:wave|shape)_[0-3]_(?:init|per_frame|per_point)_?)(\d{1,4})$/i;
  // Numbered file keys and the typed paths share one vocabulary. A shader
  // line's leading backtick belongs to the .milk container, not its body.
  const stages = new Map();
  function stage(name, path, type, separator = '_') {
    stages.set(name, { name, path, type: 'Milk.' + type, prefix: name + separator });
  }
  stage('per_frame_init', 'init', 'Init');
  stage('per_frame', 'frame', 'Frame');
  stage('per_pixel', 'pixel', 'Pixel');
  for (let i = 0; i < 4; i++) {
    const shape = 'shapes[' + i + '].',
      wave = 'waves[' + i + '].';
    stage('shape_' + i + '_init', shape + 'init', 'ShapeProgram', '');
    stage('shape_' + i + '_per_frame', shape + 'frame', 'ShapeProgram', '');
    stage('wave_' + i + '_init', wave + 'init', 'WaveProgram', '');
    stage('wave_' + i + '_per_frame', wave + 'frame', 'WaveProgram', '');
    stage('wave_' + i + '_per_point', wave + 'point', 'WaveProgram', '');
  }
  stage('warp', 'warp.shader', 'WarpShader');
  stage('comp', 'composite.shader', 'CompositeShader');
  const frozen = Object.freeze;
  function bytesToString(bytes) {
    if (!ArrayBuffer.isView(bytes) || Object.prototype.toString.call(bytes) !== '[object Uint8Array]')
      throw Error('Expected .milk bytes');
    if (bytes.length > maxBytes) throw Error('Preset exceeds 256 KiB');
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192)
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return text;
  }
  function stringToBytes(text) {
    return Uint8Array.from(text, (c) => c.charCodeAt(0));
  }
  function display(text) {
    const bytes = stringToBytes(text);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  function parse(raw) {
    if (raw.length > maxBytes) throw Error('Preset exceeds 256 KiB');
    if (raw.includes('\0')) throw Error('Expected a text .milk file without NUL bytes');
    const bom = raw.startsWith('\xef\xbb\xbf') ? 3 : 0;
    const eol = raw.match(/\r\n?|\n/)?.[0] ?? '\n';
    const records = new Map(),
      diagnostics = [],
      programs = new Map(),
      blocks = [];
    let section = -1,
      body = -1,
      other = false,
      line = 0;
    for (const match of raw.slice(bom).matchAll(/([^\r\n]*)(\r\n?|\n|$)/g)) {
      const text = match[1],
        start = bom + match.index;
      line++;
      if (/^\s*(?:$|;|#|\/\/)/.test(text)) continue;
      function warn(message) {
        diagnostics.push(frozen({ line, message }));
      }
      if (/^\s*\[preset00\]\s*(?:$|;|#|\/\/)/i.test(text) && section < 0) {
        section = start;
        body = start + match[0].length;
        continue;
      }
      if (/^\s*\[/.test(text)) {
        if (section >= 0) other = true;
        warn('Additional section preserved as source');
        continue;
      }
      if (other) continue;
      const entry = /^\s*(\w+)(?:\s*=\s*|[ \t]+)(.*)$/.exec(text);
      if (!entry) {
        warn('Unrecognised line preserved as source');
        continue;
      }
      const [, key, rhs] = entry,
        lower = key.toLowerCase();
      if (section < 0 && !header.test(key)) {
        warn('Preamble preserved as source');
        continue;
      }
      const code = program.exec(lower);
      if (code) {
        const name = code[1].replace(/_$/, ''),
          index = Number(code[2]);
        // The source reader also preserves nonstandard shape per-point lines.
        const type = stages.get(name)?.type ?? 'Milk.ShapeProgram';
        const value = display(rhs);
        const block = frozen({ key, name, type, index, line, text: value });
        // Keep physical order, gaps, duplicate line numbers, backticks and comments.
        blocks.push(block);
        if (!programs.has(name)) programs.set(name, []);
        programs.get(name).push({
          block,
          index,
          text: value.replace(/^\x60/, ''),
          start,
          at: start + text.length - rhs.length,
          end: start + text.length,
          next: start + match[0].length,
        });
        continue;
      }
      const field = keys.get(lower);
      if (!field) {
        warn('Unknown key ' + key + ' preserved as source');
        continue;
      }
      if (lower.endsWith('_thickoutline') && !/^shapecode_[0-3]_thickOutline$/.test(key)) {
        warn('Preserved ' + key + ' with nonstandard thickOutline case');
        continue;
      }
      if (records.has(field.path)) {
        warn('Duplicate ' + key + ' preserved. First value wins');
        continue;
      }
      const token = rhs.split(/\/\/|[;#]/, 1)[0].trim();
      const at = start + text.length - rhs.length;
      const value =
        lower === 'rot' && /^[+-]$/.test(token) ? 0 : number.test(token) ? Number(token) : NaN;
      const valid = Number.isFinite(value);
      if (!valid) warn('Invalid numeric value for ' + key + ' preserved as source');
      const literal = valid && token.length <= 80 && number.test(token) ? token : String(value);
      records.set(field.path, { field, line, at, end: at + token.length, valid, value, literal });
    }
    if (section < 0) throw Error('Expected a .milk file with a [preset00] section');
    for (const lines of programs.values()) lines.sort((a, b) => a.index - b.index);
    return { raw, records, programs, blocks: frozen(blocks), diagnostics, section, body, eol };
  }

  // Every edit has offsets into the immutable original. Never normalise the
  // whole file, and never search and replace inside expressions or comments.
  function patch(source, changes, overrides = new Map()) {
    const { raw, section, body, eol, records } = source;
    const before = [],
      after = [],
      edits = [];
    for (const change of changes) {
      const { field, literal } = change;
      const record = records.get(field.path);
      if (record) edits.push({ at: record.at, end: record.end, text: literal });
      else (header.test(field.key) ? before : after).push(field.key + '=' + literal);
    }
    let changed = changes.length;
    // Runtime programs come straight from the typed bodies. Only stages
    // without an explicit declaration inherit code from the archive.
    const blocks = overrides.size
      ? source.blocks.filter((block) => !overrides.has(block.name))
      : source.blocks;
    for (const [name, { lines, at }] of overrides) {
      const { path, prefix, type } = stages.get(name);
      const prior = source.programs.get(name) ?? [];
      if (prior.some((entry, i) => entry.index !== i + 1))
        throw Object.assign(Error(path + ' has gaps or duplicate numbers in the archive'), {
          offset: at,
        });
      if (prior.length !== lines.length || prior.some((entry, i) => entry.text !== lines[i].text))
        changed++;
      const marker = name === 'warp' || name === 'comp' ? '\x60' : '';
      const extra = [];
      for (let i = 0; i < lines.length; i++) {
        const record = prior[i];
        const key = record?.block.key ?? prefix + (i + 1);
        const { text, offset } = lines[i];
        const same = record?.text === text;
        const tick = record?.block.text.startsWith('\x60') ? '\x60' : same ? '' : marker;
        const value = tick + text;
        blocks.push(
          frozen({ key, name, type, index: i + 1, line: record?.block.line, text: value, offset })
        );
        if (same) continue;
        const encoded = bytesToString(encoder.encode(value));
        if (record) edits.push({ at: record.at, end: record.end, text: encoded });
        else extra.push(key + '=' + encoded);
      }
      for (const { start, next } of prior.slice(lines.length))
        edits.push({ at: start, end: next, text: '' });
      if (extra.length) {
        if (prior.length) {
          const { end } = prior.at(-1);
          edits.push({ at: end, end, text: eol + extra.join(eol) });
        } else after.push(...extra);
      }
    }
    if (before.length) edits.push({ at: section, end: section, text: before.join(eol) + eol });
    if (after.length) {
      const unterminated = body === raw.length && !/[\r\n]$/.test(raw);
      const text = unterminated ? eol + after.join(eol) : after.join(eol) + eol;
      edits.push({ at: body, end: body, text });
    }
    let at = 0,
      result = '';
    for (const edit of edits.sort((a, b) => a.at - b.at || a.end - b.end)) {
      result += raw.slice(at, edit.at) + edit.text;
      at = edit.end;
    }
    result += raw.slice(at);
    if (result.length > maxBytes) throw Error('Edited preset exceeds 256 KiB');
    return { raw: result, changed, blocks: frozen(blocks) };
  }
  return { parse, patch, display, bytesToString, stringToBytes, number, maxBytes, stages };
}
