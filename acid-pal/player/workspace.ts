// Workspace selection belongs to the window, never to a saved score or the audio clock.
export type Desk = 'perform' | 'edit' | 'review'

export function workspace(m: { desk: Desk; review: string; journal?: { merge?: unknown } | undefined }): Desk {
  return m.desk === 'perform' && (m.review || m.journal?.merge) ? 'review' : m.desk
}

export function controlOwnsSpace(role: string, projecting: boolean) {
  return !projecting && (role === 'button' || role === 'slider')
}

export function takeAction(confirming: boolean, pair: boolean) {
  return confirming ? pair ? 'CLEAR A+B?' : 'CLEAR A?' : 'CLEAR'
}

// Capturing identical takes creates a new score head and invalidates existing plans.
// Compare the original take strings, never re-encode their sample or revision numbers.
export function archivedTakes(document: string | null | undefined, take: string, alternate: string | null) {
  if (!document) return false
  const saved = JSON.parse(document)
  return saved.take === take && saved.alternate === alternate
}
