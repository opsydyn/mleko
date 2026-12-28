// The style mix lives independently of the recording. Only explicit, per-file
// permission can start a metadata read. No tag text reaches the VM.
export function createGenreProfile(tags, changed = () => {}, automate = (time, mix) => mix) {
  const keys = ['other', 'trance', 'techno', 'metal'];
  const palette = () => ({ other: 0, trance: 0.65, techno: 0.35, metal: 0 });
  const empty = Object.freeze({
    other: 1,
    trance: 0,
    techno: 0,
    metal: 0,
    pulse: 0,
    bass: 0,
    width: 0,
    brightness: 0,
  });
  const none = Object.freeze([]);
  const lead = (mix) => keys.reduce((a, b) => (mix[a] >= mix[b] ? a : b));
  let file = null,
    token = 0,
    allowed = false,
    pending = false,
    tag = 'other',
    raw = none,
    format = '';
  let source = null,
    position = 0,
    mode = 'auto',
    follow = 1,
    base = palette();
  const excluded = new Set();
  let audio = empty,
    weights = empty,
    influence = 0;

  function unit(n) {
    if (!Number.isFinite(n) || n < 0 || n > 1)
      throw new RangeError('Expected a value between zero and one');
    return n;
  }
  function normalize(values) {
    const sum = values.other + values.trance + values.techno + values.metal;
    if (sum <= 1e-10) return { other: 1, trance: 0, techno: 0, metal: 0 };
    for (const k of keys) values[k] /= sum;
    return values;
  }
  function hint(observed) {
    // At most a 15% prior. A contradicted tag cannot invent a style where
    // the analysis has no evidence, and silence stays neutral.
    return allowed && tag !== 'other' && !excluded.has(tag)
      ? 0.15 * Math.min(1, 3 * observed[tag])
      : 0;
  }
  function resolve(observed, time = position, apply = automate) {
    const prior = hint(observed);
    const fixed = {},
      inferred = {};
    for (const k of keys) {
      fixed[k] = excluded.has(k) ? 0 : base[k];
      inferred[k] = excluded.has(k) ? 0 : observed[k];
    }
    const a = normalize(inferred),
      b = normalize(fixed),
      result = {};
    // Normalise the allowed palettes first. Suppressing a dominant style
    // must not amplify the hint above the user-facing cap.
    if (!follow) return b;
    for (const k of keys) a[k] = (1 - prior) * a[k] + (tag === k ? prior : 0);
    // Faders and locks have final authority, even when a score requests
    // 100% of an excluded style. Never mutate the caller's palette.
    const styled = apply(time, a);
    for (const k of keys) result[k] = excluded.has(k) ? 0 : styled[k];
    const allowedMix = normalize(result);
    for (const k of keys) result[k] = follow * allowedMix[k] + (1 - follow) * b[k];
    return normalize(result);
  }
  function sample(time) {
    position = time;
    audio = source?.styleAt?.(time) ?? empty;
    weights = Object.freeze(resolve(audio));
    influence = follow * hint(audio);
    return { weights, audio };
  }
  function refresh() {
    sample(position);
    changed(profile);
  }
  function forget() {
    ++token;
    allowed = pending = false;
    raw = none;
    format = '';
    tag = 'other';
  }
  async function useTags(enabled) {
    if (typeof enabled !== 'boolean') throw new TypeError('Expected a boolean');
    if (!enabled || !file) {
      forget();
      refresh();
      return;
    }
    if (allowed) return;
    const id = ++token;
    allowed = pending = true;
    refresh();
    try {
      const data = await tags.read(file, () => id === token && allowed);
      if (id !== token) return;
      tag = tags.classify(data.genres);
      raw = Object.freeze([...data.genres]);
      format = data.format;
    } catch {
      /* An unreadable optional tag leaves the acoustic mix intact. */
    }
    if (id !== token) return;
    pending = false;
    refresh();
  }
  function select(next) {
    if (next !== 'auto' && !keys.includes(next)) throw new RangeError('Unknown genre profile');
    mode = next;
    excluded.delete(next);
    follow = next === 'auto' ? 1 : 0;
    if (!follow) for (const key of keys) base[key] = Number(next === key);
    refresh();
  }
  function custom() {
    mode = follow === 1 ? 'auto' : 'mix';
    refresh();
  }
  const profile = Object.freeze({
    get mode() {
      return mode;
    },
    get active() {
      return lead(weights);
    },
    get weights() {
      return weights;
    },
    audioAt(time) {
      return source?.styleAt?.(time) ?? null;
    },
    get audio() {
      return audio;
    },
    get styles() {
      return source?.styles ?? none;
    },
    get position() {
      return position;
    },
    get follow() {
      return follow;
    },
    get base() {
      return { ...base };
    },
    get hasFile() {
      return !!file;
    },
    get tagsEnabled() {
      return allowed;
    },
    get influence() {
      return influence;
    },
    get detected() {
      return tag;
    },
    get raw() {
      return raw;
    },
    get format() {
      return format;
    },
    get pending() {
      return pending;
    },
    select,
    useTags,
    resolve,
    previewAt(time, apply) {
      return resolve(source?.styleAt?.(time) ?? empty, time, apply);
    },
    setFollow(value) {
      follow = unit(value);
      custom();
    },
    setBase(key, value) {
      if (!keys.includes(key)) throw new RangeError('Unknown style');
      base[key] = unit(value);
      if (follow === 1) follow = 0.5;
      custom();
    },
    excluded(key) {
      return excluded.has(key);
    },
    exclude(key, value) {
      if (key === 'other' || !keys.includes(key) || typeof value !== 'boolean')
        throw new RangeError('Invalid exclusion');
      if (value) excluded.add(key);
      else excluded.delete(key);
      custom();
    },
    reset() {
      forget();
      excluded.clear();
      base = palette();
      select('auto');
    },
  });
  function load(next) {
    if (next === file) return;
    forget();
    file = next;
    position = 0;
    source = null;
    refresh();
  }
  function attach(provider) {
    source = provider;
    refresh();
  }
  return { profile, load, attach, sample, refresh };
}
