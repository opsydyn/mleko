// The inspector edits the same draft as the text editor. No source path is
// fetched and a draft is never installed in the player until Apply succeeds.
let milkDoc,
  milkField,
  milkTab,
  milkFileTicket = 0;
const milkPanel = by('milkPanel'),
  milkValue = by('milkValue');
const milkText = (id, text) => (by(id).textContent = text);

function showScoreEditor() {
  sheet.classList.remove('milk');
  milkPanel.hidden = true;
  by('milkToggle').setAttribute('aria-pressed', 'false');
  milkText('milkToggle', 'Milk core');
  describe();
}

function scoreLocation(offset, length = 1) {
  showScoreEditor();
  editor.focus();
  editor.setSelectionRange(offset, offset + length);
  editor.scrollTop =
    Math.max(0, editor.value.slice(0, offset).split('\n').length - 4) *
    parseFloat(getComputedStyle(editor).lineHeight);
}

function showMilkEditor() {
  if (
    editor.value === scoreText &&
    patch.imports?.some((item) => item.role === 'scene') &&
    patch.milk &&
    !milkCore.readScore(scoreText).preset
  ) {
    report('This preset is imported. Open its scene score to edit Milk properties.');
    return;
  }
  try {
    milkDoc = milkCore.readScore(editor.value);
  } catch (error) {
    scoreLocation(error.offset ?? 0);
    report(error.message, true);
    return;
  }
  const p = milkDoc.preset;
  sheet.classList.add('milk');
  milkPanel.hidden = false;
  by('milkToggle').setAttribute('aria-pressed', 'true');
  milkText('milkToggle', 'Edit .mleko');
  by('milkFilter').value = p && Object.keys(p.properties).length ? 'used' : 'all';
  by('milkSearch').value = '';
  milkField = milkCore.catalogue.find((f) => f.key === 'fDecay');
  milkTab = 'milkField';
  renderMilk(true);
  by('milkList').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}

async function openScoreFile(file) {
  const ticket = ++milkFileTicket;
  const preset = /\.milk$/i.test(file.name);
  const current = editor.value;
  try {
    if (file.size > (preset ? milkCore.maxMilkBytes : milkCore.maxScoreBytes))
      throw Error(preset ? 'Preset exceeds 256 KiB' : 'Score exceeds 512 KiB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (ticket !== milkFileTicket || current !== editor.value) return;
    const text = preset
      ? milkCore.importScore(bytes, file.name, current, { programs: true })
      : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    draft(text);
    if (preset) showMilkEditor();
    else showScoreEditor();
  } catch (error) {
    if (ticket === milkFileTicket) report(error.message, true);
  }
}

function renderMilk(reset) {
  const p = milkDoc.preset;
  milkText('milkName', p?.filename ?? 'MilkDrop catalogue');
  milkText(
    'milkSummary',
    p
      ? Object.keys(p.properties).length +
          ' fields · ' +
          p.blocks.length +
          ' code lines · ' +
          p.byteLength.toLocaleString() +
          ' bytes'
      : milkCore.catalogue.length + ' keys · Drop a .milk file or try the example'
  );
  by('milkExport').disabled = !p;
  by('milkSave').disabled = !p;
  by('milkExample').hidden = !!p;
  by('milkRaw').disabled = !p;
  by('milkNotes').disabled = !p;
  by('milkFilter').disabled = !p;
  milkText('milkNotes', 'Notes' + (p?.diagnostics.length ? ' (' + p.diagnostics.length + ')' : ''));
  if (!p) report('Choose a field to start a new Milk.Preset.');
  else
    report(
      p.changed
        ? p.changed + ' edited · Draft ready to export'
        : p.originalLength
          ? 'Unchanged · Byte-identical export'
          : 'New preset'
    );
  const filter = by('milkFilter').value;
  const query = by('milkSearch').value.trim().toLowerCase();
  const matches = milkCore.catalogue.filter((f) => {
    const value = p?.properties[f.path];
    return (
      (filter === 'all' || (filter === 'used' ? value : value?.origin === 'authored')) &&
      [f.path, f.key, f.type, f.group, f.register ?? ''].some((x) =>
        x.toLowerCase().includes(query)
      )
    );
  });
  const list = by('milkList');
  const scroll = reset ? 0 : list.scrollTop;
  list.replaceChildren();
  if (!matches.includes(milkField)) milkField = matches[0];
  if (!milkField) list.textContent = 'No matching fields';
  let lastGroup = '';
  for (const field of matches) {
    const value = p?.properties[field.path];
    const group = field.group + (field.slot === null ? '' : ' ' + field.slot);
    if (group !== lastGroup) {
      const title = document.createElement('div');
      title.className = 'micro';
      title.textContent = group;
      list.append(title);
      lastGroup = group;
    }
    const row = document.createElement('button');
    row.type = 'button';
    row.dataset.key = field.key;
    row.setAttribute('aria-pressed', String(milkField === field));
    const label = document.createElement('span');
    label.textContent = field.path;
    const key = document.createElement('small');
    key.textContent = field.key;
    label.append(key);
    const number = document.createElement('b');
    number.textContent = value ? (value.origin === 'authored' ? '• ' : '') + value.literal : '—';
    row.append(label, number);
    row.onclick = () => {
      if (!commitMilkField()) return;
      milkField = field;
      milkTab = 'milkField';
      list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
      list.querySelector('[data-key="' + field.key + '"]')?.setAttribute('aria-pressed', 'true');
      renderMilkDetail();
    };
    list.append(row);
  }
  list.scrollTop = scroll;
  renderMilkDetail();
}

function renderMilkDetail() {
  const p = milkDoc.preset;
  for (const tab of ['milkField', 'milkRaw', 'milkNotes'])
    by(tab).setAttribute('aria-pressed', String(milkTab === tab));
  const field = milkField;
  const info = by('milkInfo'),
    raw = by('milkText');
  info.hidden = milkTab !== 'milkField' || !field;
  raw.hidden = !info.hidden;
  if (!raw.hidden) {
    const notes = p?.diagnostics.map((d) => 'Line ' + d.line + ' · ' + d.message);
    raw.textContent =
      milkTab === 'milkRaw'
        ? milkCore.preview(p)
        : milkTab === 'milkNotes'
          ? notes.join('\n') || 'No import warnings.'
          : 'Select a property from the catalogue.';
    raw.scrollTop = raw.scrollLeft = 0;
    return;
  }
  raw.textContent = '';
  const value = p?.properties[field.path];
  milkText('milkGroup', field.group + (field.slot === null ? '' : ' · Slot ' + field.slot));
  milkText('milkPath', field.path);
  milkText('milkType', field.type);
  milkText('milkKey', field.key + (value?.line ? ' · Line ' + value.line : ''));
  milkValue.value = value?.literal ?? '';
  milkValue.placeholder =
    field.defaultValue === null ? 'Enter value' : 'Default ' + field.defaultValue;
  milkText('milkSet', value ? 'Set value' : 'Add field');
  by('milkLocate').hidden = value?.offset === undefined;
  by('milkReset').hidden = value?.origin !== 'authored';
  const bounds = [field.kind === 'integer' ? 'integer' : field.unit];
  if (field.min !== null) bounds.push('min ' + field.min);
  if (field.max !== null) bounds.push('max ' + field.max);
  if (field.nonZero) bounds.push('nonzero');
  milkText(
    'milkRules',
    bounds.join(' · ') +
      '\nDefault ' +
      (field.defaultValue ?? 'unspecified') +
      (field.register ? ' · Register ' + field.register : '') +
      '\n' +
      field.contexts.join(' / ')
  );
  milkText('milkDescription', field.note);
  info.scrollTop = 0;
}

function commitMilkField(force = false, revert = false) {
  if (milkPanel.hidden || by('milkInfo').hidden) return true;
  const field = milkField;
  const value = milkDoc.preset?.properties[field.path];
  const literal = milkValue.value.trim();
  if (!force && literal === (value?.literal ?? '')) return true;
  try {
    if (!revert && !/^[^#\s]+$/.test(literal)) throw Error('Enter one value for ' + field.type);
    let text = editor.value;
    let doc = milkDoc;
    if (!doc.preset) {
      text = milkCore.importScore(new TextEncoder().encode('[preset00]\n'), 'Untitled.milk', text);
      doc = milkCore.readScore(text);
    }
    if (revert) {
      const start = text.lastIndexOf('\n', value.offset) + 1;
      const end = text.indexOf('\n', value.offset) + 1;
      text = text.slice(0, start) + text.slice(end);
      const old = milkCore.readScore(text).preset.properties[field.path];
      if (old)
        text =
          text.slice(0, start) +
          '    ' +
          field.path +
          ' : ' +
          field.type +
          ' = ' +
          old.literal +
          '\n' +
          text.slice(start);
    } else if (value?.offset !== undefined) {
      text = text.slice(0, value.offset) + literal + text.slice(value.offset + value.length);
    } else {
      text =
        text.slice(0, doc.insert) +
        '    ' +
        field.path +
        ' : ' +
        field.type +
        ' = ' +
        literal +
        '\n' +
        text.slice(doc.insert);
    }
    const checked = milkCore.readScore(text);
    editor.value = text;
    milkDoc = checked;
    renderMilk(false);
    return true;
  } catch (error) {
    report(error.message, true);
    milkValue.focus();
    return false;
  }
}

by('milkToggle').onclick = () => {
  if (milkPanel.hidden) showMilkEditor();
  else if (commitMilkField()) showScoreEditor();
};
by('milkExample').onclick = () => openScoreFile(new File([milkExample], 'Afterglow.milk'));
by('milkOpen').onclick = () => by('upload').click();
for (const tab of ['milkField', 'milkRaw', 'milkNotes'])
  by(tab).onclick = () => {
    if (!commitMilkField()) return;
    milkTab = tab;
    renderMilkDetail();
  };
by('milkLocate').onclick = () => {
  if (!commitMilkField()) return;
  const value = milkDoc.preset?.properties[milkField?.path];
  if (value?.offset !== undefined) scoreLocation(value.offset, value.length);
};
by('milkSave').onclick = () => {
  if (commitMilkField()) by('save').click();
};
by('milkExport').onclick = () => {
  if (!commitMilkField()) return;
  const p = milkDoc.preset;
  downloadScore(p.filename.replace(/\.milk$/i, '') + '.milk', milkCore.exportMilk(p));
};
by('milkForm').onsubmit = (e) => {
  e.preventDefault();
  commitMilkField(true);
};
by('milkReset').onclick = () => commitMilkField(true, true);
by('milkSearch').oninput = by('milkFilter').onchange = () => {
  if (commitMilkField()) renderMilk(true);
};
