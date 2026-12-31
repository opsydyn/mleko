// Use the same reply, evolution and repertoire codes as Chain's live readouts.
export function expression({ mode, replies }) {
  if (!replies || (mode !== 'record' && mode !== 'play')) return 'ready'
  const { midi, evolution, conductor, answer } = replies
  const part = midi?.recall ? midi.part : 0
  if (part === 3 || evolution?.reason === 4 || conductor === 3) return 'breakdown'
  if (part === 2 || midi?.role === 2 || answer) return 'answering'
  if (evolution?.reason === 2 || conductor === 2) return 'building'
  if (midi?.armed || evolution?.reason === 1) return 'listening'
  return 'ready'
}
