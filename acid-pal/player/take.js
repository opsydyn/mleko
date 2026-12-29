// A take contains only score coordinates and gestures. A/B and wave selection
// are intentionally independent. A null target releases the control to Auto.
const lanes = [0, 1, 2, 3, 4]
const target = x => x === -1 ? null : x

export function readTake(api) {
  return {
    format: 'acid-pal/pressure/1', rate: 48000,
    bar: api.take_bar() + 1, frames: api.take_frames(),
    initial: lanes.map(i => target(api.initial(i))),
    moves: Array.from({length: api.take_count()}, (_, i) =>
      [api.movement(i, 0), api.movement(i, 1), target(api.movement(i, 2))]),
  }
}

export function loadTake(api, doc) {
  const integer = (x, upper) => Number.isInteger(x) && x >= 0 && x < upper
  const value = x => x === null || (Number.isFinite(x) && x >= 0)
  if (doc?.format !== 'acid-pal/pressure/1' || doc.rate !== 48000 ||
    !integer(doc.bar, 49) || !doc.bar || !integer(doc.frames, api.frames() + 1) || !doc.frames ||
    !Array.isArray(doc.initial) || doc.initial.length !== 5 || !doc.initial.every(value) ||
    !Array.isArray(doc.moves) || doc.moves.length > 32768) return false
  lanes.forEach(i => api.stage_start(i, doc.initial[i] ?? -1))
  for (const move of doc.moves) {
    if (!Array.isArray(move) || move.length !== 3) return false
    const [frame, index, v] = move
    if (!integer(frame, api.frames()) || !integer(index, 5) || !value(v) ||
      !api.stage_move(frame, index, v ?? -1)) return false
  }
  // Rust checks score boundaries, parameter ranges and event ordering atomically.
  return Boolean(api.load_take(doc.bar - 1, doc.frames))
}
