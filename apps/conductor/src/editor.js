const sheet = by('sheet'),
  editor = by('source');
function report(message, error = false) {
  by('status').textContent = message;
  by('status').dataset.error = String(error);
}

function refreshInstrument() {
  updateLabels();
  resetSculpture();
  if (live) live.displayed = -1;
  by('title').textContent = patch.title;
  by('title').title = patch.title;
  document.documentElement.style.setProperty('--a', patch.accent);
  document.documentElement.style.setProperty('--ink', patch.ground);
  by('dub').value = patch.decay * 100;
  by('dub').oninput();
  // Select by score capabilities. A layered conductor can run a complete
  // feedback graph. Plain instrument scores open on their playable grooves.
  const vm = patch.milkRuntime;
  milkGraph = milkFast = !!(patch.milkLayer && vm?.comp && !vm.warp);
  const swarm = !!(theatre && patch.swarm && !vm);
  chooseMode(false, swarm, swarm, !!vm);
}

// Optional sampler images are local session data. Only an accepted Apply
// changes the running program. Keep decoded files out of score exports.
let draftImages = new Map(),
  activeImages = draftImages,
  imageTicket = 0;
const reservedImage =
  /^(?:sampler_|texsize_|(?:fc|fw|pc|pw)_|rand\d\d|noise|blur|main$|cells$|idlem$|idleheadphones$)/i;
function samplerWarnings(runtime) {
  const missing = new Set([
    ...(runtime?.comp?.missingImages ?? []),
    ...(runtime?.warp?.missingImages ?? []),
  ]);
  return missing.size ? 'Missing images · ' + [...missing].join(', ') + ' (black fallback)' : '';
}
function showImages() {
  by('clearImages').hidden = !draftImages.size;
  by('addImages').textContent = draftImages.size
    ? 'Textures (' + draftImages.size + ')'
    : 'Textures…';
  by('addImages').title = draftImages.size
    ? [...draftImages.keys()].join(', ')
    : 'Select local PNG, JPEG or WebP textures';
}
by('addImages').onclick = () => by('images').click();
by('clearImages').onclick = () => {
  imageTicket++;
  draftImages = new Map();
  showImages();
  report('Textures cleared · Apply to update the stage');
};
by('images').onchange = async (e) => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  if (!files.length) return;
  const ticket = ++imageTicket;
  try {
    const next = new Map(draftImages);
    const used = new Set();
    if (files.length > 4) throw Error('Choose up to four images');
    for (const file of files) {
      const key = file.name.replace(/\.[^.]+$/, '').toLowerCase();
      if (!/^[a-z_][a-z0-9_]{0,63}$/.test(key) || reservedImage.test(key))
        throw Error('Use a simple sampler name such as marble.png');
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 16777216)
        throw Error('Choose a PNG, JPEG or WebP up to 16 MiB');
      if (used.has(key)) throw Error('Duplicate image name · ' + key);
      if (!next.has(key) && next.size >= 4)
        throw Error('Clear textures before adding a fifth image');
      used.add(key);
      const bitmap = await createImageBitmap(file);
      try {
        if (ticket !== imageTicket) return;
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const g = c.getContext('2d');
        g.drawImage(bitmap, 0, 0, 256, 256);
        next.set(key, g.getImageData(0, 0, 256, 256).data);
      } finally {
        bitmap.close();
      }
    }
    draftImages = next;
    showImages();
    report('Apply to use ' + [...next.keys()].join(', ') + ' · session only');
  } catch (err) {
    if (ticket === imageTicket) report(err.message, true);
  }
};

function describe() {
  const hasShader = /^\s*(?:composite|warp)\.shader\s*:/m.test(editor.value);
  by('findShader').hidden = !hasShader;
  by('findCues').hidden = hasShader && !/^\s*choreograph\s*\(/m.test(editor.value);
  by('findConduct').hidden = !/^\s*conduct\s*\(/m.test(editor.value);
  by('addImages').hidden = !hasShader;
  showImages();
  if (editor.value !== scoreText || activeImages !== draftImages)
    report('Draft · Apply to run this score');
  else if (patch.imports?.length)
    report(
      patch.imports.length +
        ' imports · ' +
        patch.rows +
        ' grooves' +
        (patch.routes ? ' · ' + patch.routes.targets.length + ' bindings' : '') +
        ' · Blood / WASM'
    );
  else if (patch.milkRuntime)
    report(
      samplerWarnings(patch.milkRuntime) ||
        patch.milk.blocks.length +
          ' Milk code lines · Blood / Wasm' +
          (patch.conduct ? ' · Conduct' : '') +
          (milkFast ? ' + GPU' : '')
    );
  else
    report(
      'Running · ' +
        patch.rows +
        ' grooves · ' +
        patch.repeats +
        ' repeats every ' +
        patch.interval +
        ' beat'
    );
}

function draft(source) {
  editor.value = source;
  editor.setSelectionRange(0, 0);
  editor.scrollTop = editor.scrollLeft = 0;
  describe();
}

function applyScore() {
  if (!by('milkPanel').hidden && !commitMilkField()) return;
  const next = window.parent.mleko.apply(editor.value, { images: draftImages });
  if (!next.ok) {
    showScoreEditor();
    scoreLocation(next.rootOffset ?? next.offset);
    report(
      next.rootOffset != null
        ? next.message
        : 'Line ' + next.line + ', column ' + next.column + ' · ' + next.message,
      true
    );
  }
}

// The parent has already committed the checked program to Blood. Applying
// a draft here must never compile it a second time or route it by title.
function activate(source, plan, { images = new Map() } = {}) {
  ++imageTicket;
  ++milkFileTicket;
  stageActive = true;
  by('stage').inert = false;
  if (projecting) project(false);
  setAmount(null);
  scoreText = source;
  patch = plan;
  activeImages = draftImages = images;
  // Silence outstanding returns, never interrupt the main audio transport.
  takes?.stop();
  quiet();
  seqAt = actx?.currentTime || 0;
  refreshInstrument();
  takes?.refresh();
  draft(source);
  showScoreEditor();
  if (sheet.open) sheet.close();
  const warning = samplerWarnings(patch.milkRuntime);
  if (warning) announce(warning, 5500);
}
by('apply').onclick = applyScore;
by('score').onclick = () => {
  sheet.showModal();
  describe();
};
by('close').onclick = () => sheet.close();
sheet.addEventListener('close', showScoreEditor);
by('presetMidway').onclick = () => draft(scores.Midway);
by('presetIbiza').onclick = () => draft(scores.Ibiza);
by('findShader').onclick = () => {
  const match = /(?:composite|warp)\.shader\s*:/m.exec(editor.value);
  if (match) scoreLocation(match.index, 0);
};
by('presetSurge').onclick = () => draft(scores.Surge);
by('presetVeil').onclick = () => draft(scores.Veil);
by('presetFlux').onclick = () => draft(scores.Flux);
by('findConduct').onclick = () => {
  const hit = /^ *conduct\s*\(/m.exec(editor.value);
  if (hit) scoreLocation(hit.index, 0);
};
by('findCues').onclick = () => {
  const hit = /^\s*(?:choreograph|swarm|dance|show)\s*\(/m.exec(editor.value);
  if (!hit) return;
  const start = hit.index + hit[0].search(/\S/);
  const line = editor.value.slice(0, start).split('\n').length;
  editor.focus();
  editor.setSelectionRange(start, start);
  editor.scrollTop = Math.max(0, line - 3) * parseFloat(getComputedStyle(editor).lineHeight);
};
by('presetSeed').onclick = () => draft(scores.Seed);
by('presetAtlas').onclick = () => draft(scores.Atlas);
by('presetIris').onclick = () => draft(scores.Iris);
by('presetSwarm').onclick = () => draft(scores.Swarm);
by('reset').onclick = () => draft(scores.Lacquer);
by('ice').onclick = () => draft(scores.Ice);
by('open').onclick = () => by('upload').click();
by('upload').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) openScoreFile(file);
};
function downloadScore(filename, data) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
by('save').onclick = () => {
  if (editor.value === scoreText && patch.imports?.length) {
    return downloadScore(window.parent.mleko.filename.split('/').pop(), editor.value);
  }
  let name = editor.value === scoreText ? patch.title : 'Draft';
  try {
    const { preset } = milkCore.readScore(editor.value);
    if (preset) name = preset.filename.replace(/\.milk$/i, '');
  } catch {
    // Invalid drafts can still be saved for later.
  }
  downloadScore((name.replace(/[^A-Za-z0-9 _-]/g, '_') || 'Draft') + '.mleko', editor.value);
};
editor.oninput = describe;
sheet.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    applyScore();
  }
});
draft(scoreText);
by('boot').hidden = true;
by('stage').inert = false;
