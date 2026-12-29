// A reproducible set of movements for the original Pressure score, bars 17–40.
export function demo(api) {
  function downbeat(bar) {
    if (!api.cue(bar - 1)) throw new Error('Missing bar')
    return api.frame()
  }
  // Bar, Hz, resonance, envelope depth, decay in ms, accent.
  const points = [
    [17, 133, .67, .34, 138, .52],
    [20, 419, .82, .53, 254, .75],
    [21, 215, .85, .47, 175, .90],
    [24, 590, .94, .46, 340, .94],
    [25, 111, .62, .25, 113, .46],
    [27, 145, .74, .41, 368, .70],
    [29, 198, .96, .24, 226, 1],
    [31, 335, .99, .26, 222, 1],
    [32, 636, .96, .35, 230, 1],
    [33, 134, .78, .51, 182, .80],
    [36, 412, .89, .52, 310, .92],
    [37, 158, .92, .47, 235, .98],
    [39, 775, .98, .42, 268, 1],
    [40, 264, .88, .49, 152, .90],
    [41, 92, .67, .28, 124, .51],
  ].map(([bar, ...values]) => ({ frame: downbeat(bar), values }))
  const start = points[0].frame
  const end = points.at(-1).frame
  const moves = []
  const previous = [...points[0].values]
  for (let frame = start + 800; frame < end; frame += 800) {
    const i = points.findIndex(point => point.frame > frame)
    const a = points[i-1], b = points[i]
    const t = .5 - .5 * Math.cos(Math.PI * (frame - a.frame) / (b.frame - a.frame))
    a.values.forEach((v, lane) => {
      const to = b.values[lane]
      const freq = lane === 0 || lane === 3
      const target = freq ? Math.round(v * (to / v) ** t) : +(v + (to - v) * t).toFixed(3)
      if (target !== previous[lane]) moves.push([frame, lane, target])
      previous[lane] = target
    })
  }
  return { format: 'acid-pal/pressure/1', rate: 48000, bar: 17, frames: end - start, initial: points[0].values, moves }
}
