// Per recording, shared across surfaces. The host supplies the accepted File
// only after decoding succeeds. Late tag reads cannot change a newer track.
export function createGenreProfile(tags, changed = () => {}) {
  const modes = ['auto', 'other', 'trance', 'techno', 'metal'];
  let file = null,
    revision = 0,
    mode = 'auto',
    detected = 'other';
  let raw = Object.freeze([]),
    format = '',
    pending = false;
  const profile = Object.freeze({
    get mode() {
      return mode;
    },
    get active() {
      return mode === 'auto' ? detected : mode;
    },
    get detected() {
      return detected;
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
    select(next) {
      if (!modes.includes(next)) throw new RangeError('Unknown genre profile');
      if (mode === next) return;
      mode = next;
      changed(profile);
    },
  });
  async function load(next) {
    if (file === next) return;
    const token = ++revision;
    file = next;
    mode = 'auto';
    detected = 'other';
    raw = Object.freeze([]);
    format = '';
    pending = !!file;
    changed(profile);
    if (!pending) return;
    try {
      const tag = await tags.read(next);
      if (token !== revision) return;
      detected = tags.classify(tag.genres);
      raw = Object.freeze([...tag.genres]);
      format = tag.format;
    } catch {
      // Unreadable metadata is optional. Playback continues in neutral.
    }
    if (token !== revision) return;
    pending = false;
    changed(profile);
  }
  return { profile, load };
}
