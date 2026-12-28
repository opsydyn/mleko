// One sample per 10 ms from Blood's listener. The pre-pass has access to both
// sides of a change, so the response can start on the impact, even after a seek.
export function detectStructure(power, low, air, bpm, hits, confirmOpening) {
  const n = power.length;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const events = [];
  const energy = new Float32Array(Math.ceil(n / 10));
  const map = { events, energy, duration: n / 100, grid: pulseGrid() };
  if (!n) return map;

  // The listener's tempo can change during an otherwise uneventful track.
  // Keep the grid separate from the section detector's point-in-time BPMs.
  // The host serialises this function into the offline player, helpers included.
  function pulseGrid() {
    const grid = { origin: 0, bpm: 120, changes: [], confidence: 0 };
    const median = (a) => {
      a.sort((x, y) => x - y);
      return Math.round((10 * (a[(a.length - 1) >> 1] + a[a.length >> 1])) / 2) / 10;
    };
    // Sample the 100 Hz observations at 10 Hz. Wait for 1.6 s of agreement
    // before introducing a change, retaining the time it actually began.
    // A lack of tempo evidence through a quiet break simply holds the grid.
    const segments = [];
    const unconfirmed = [];
    let active,
      pending,
      firstRate,
      lastSound = -Infinity,
      next = 0;
    const agrees = (a, b) => Math.abs(a - b) <= 0.02 * b;
    for (let i = 0; i < n; i++) {
      if (power[i] > 0.00006) lastSound = i;
      if (i < next || i - lastSound > 100) continue;
      const rate = bpm[i];
      if (!(rate >= 1 && rate <= 1000)) continue;
      firstRate ??= i;
      next = i + 10;
      if (!active) unconfirmed.push(rate);
      if (active && agrees(rate, active.center)) {
        active.rates.push(rate);
        pending = null;
        continue;
      }
      if (!pending || i - pending.last > 25 || !agrees(rate, pending.center))
        pending = { at: i, center: rate, rates: [] };
      pending.last = i;
      pending.rates.push(rate);
      if (pending.rates.length === 16) {
        pending.center = median(pending.rates);
        segments.push(pending);
        active = pending;
        pending = null;
      }
    }
    if (!active && !unconfirmed.length) return grid;
    // Resolve a short opening lock against the next sustained rate using
    // independent evidence from the same opening, including ungated attacks.
    if (
      confirmOpening &&
      segments.length > 1 &&
      segments[1].at - segments[0].at <= 1000 &&
      segments[1].rates.length >= 40
    ) {
      const first = segments[0],
        second = segments[1];
      const start = Math.max(0, first.at - 800, second.at - 1200);
      if (confirmOpening(start, second.at, median(first.rates), median(second.rates))) {
        second.at = first.at;
        segments.shift();
      }
    }
    grid.bpm = median(segments[0]?.rates ?? unconfirmed);
    for (let i = 1; i < segments.length; i++) {
      const { at, rates } = segments[i];
      grid.changes.push({ time: at / 100, bpm: median(rates) });
    }

    // The tracker needs several attacks to lock. Look back through those
    // attacks, preferring a recurring bass pulse to a loud isolated pickup
    // or a competing offbeat. This estimates phase, not a metrical downbeat.
    const period = 6000 / grid.bpm;
    const lock = segments[0]?.at ?? firstRate;
    const stop = Math.min(n, lock + 800, segments[1]?.at ?? n);
    const attacks = [];
    for (let i = Math.max(0, lock - 800); i < stop; i++) {
      if (hits[i] && power[i] > 0.00006) {
        let body = 0;
        for (let j = i; j < Math.min(n, i + 5); j++) body = Math.max(body, low[j]);
        attacks.push({ at: i, weight: 1 + clamp(body / power[i]) });
      }
    }
    const phaseError = (i, j) => {
      const beats = (j - i) / period;
      return Math.abs(beats - Math.round(beats));
    };
    let best = 0;
    for (const candidate of attacks) {
      let votes = 0,
        count = 0,
        first,
        last;
      for (const hit of attacks) {
        const distance = phaseError(candidate.at, hit.at);
        if (distance > 0.09) continue;
        first ??= hit.at;
        last = hit.at;
        votes += hit.weight * (1 - distance / 0.12);
        count++;
      }
      if (count < 3 || last - first < period * 1.9 || votes <= best) continue;
      best = votes;
      grid.origin = first / 100;
      const coverage = count / (1 + Math.round((last - first) / period));
      grid.confidence = clamp((coverage * clamp((count - 2) / 6) * votes) / (2 * count));
    }
    return grid;
  }
  // A steady track can have a beat without any section changes.
  // Choose its most common observed BPM without bias from startup silence.
  const histogram = new Uint32Array(301);
  for (const rate of bpm) {
    const k = Math.round(rate);
    if (k > 0 && k < histogram.length) histogram[k]++;
  }
  map.tempo = histogram.indexOf(Math.max(...histogram)) || 120;

  // Compare mean powers in dB. The upper decile of half-second windows
  // provides a stable reference even if the master is quiet or has a spike.
  function band(samples) {
    const sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + samples[i] ** 2;
    const mean = (a, b) => (sum[b] - sum[a]) / (b - a);
    const blocks = [];
    for (let i = 0; i < n; i += 50) blocks.push(mean(i, Math.min(i + 50, n)));
    blocks.sort((a, b) => a - b);
    const ref = Math.max(1e-12, blocks[Math.floor(blocks.length * 0.9)]);
    return (a, b) => 10 * Math.log10(0.0001 + mean(a, b) / ref);
  }
  // A click can dominate the treble derivative for one frame. Use the
  // neighbouring frames to suppress it while preserving a noise sweep.
  const sheen = air.map((x, i) => Math.min(x, Math.max(air[i - 1] ?? x, air[i + 1] ?? x)));
  const full = band(power),
    bass = band(low),
    high = band(sheen);
  for (let i = 0; i < energy.length; i++) {
    energy[i] = clamp(1 + full(Math.max(0, i * 10 - 24), Math.min(n, i * 10 + 25)) / 24);
  }
  if (n < 280) return map;
  // A kick or snare roll can intensify even on a heavily limited recording.
  const attacks = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) attacks[i + 1] = attacks[i] + hits[i];
  const density = (a, b) => (100 * (attacks[b] - attacks[a])) / (b - a);
  function tempo(i) {
    // Look on both sides of a break, preferring the tempo just after a
    // return. Blood reports zero for free time and during the first attacks.
    for (let j = 0; j <= 400; j += 25) {
      const rate = bpm[i + j] || bpm[i - j];
      if (rate) return rate;
    }
    return 120;
  }
  const edges = [];
  const candidates = [];
  // Require two consecutive windows on each side to agree. A single kick
  // inside a rest, a fill and a long fade should not launch a swarm.
  for (let i = 140; i <= n - 140; i += 5) {
    const w = Math.min(
      i >> 1,
      (n - i) >> 1,
      Math.max(70, Math.min(110, Math.round(12000 / tempo(i))))
    );
    const before = i - 2 * w,
      after = i + 2 * w;
    for (const sign of [1, -1]) {
      function step(f) {
        const a = f(before, i - w),
          b = f(i - w, i),
          c = f(i, i + w),
          d = f(i + w, after);
        return Math.min(sign * c, sign * d) - Math.max(sign * a, sign * b);
      }
      const level = step(full),
        bottom = step(bass);
      const a = sign > 0 ? i : before,
        b = sign > 0 ? after : i;
      if (full(a, b) < -8 || bass(a, b) < -9) continue;
      const shift = 0.45 * level + 0.55 * bottom;
      // Also admit a bass return under a nearly constant overall level.
      if (Math.max(shift, bottom * 0.72) < 2.35 || level < -2.5) continue;
      const edge = (f) => sign * (f(i, i + 32) - f(i - 32, i));
      const abrupt = 0.4 * edge(full) + 0.6 * edge(bass);
      const contrast = (f) => sign * (f(i, after) - f(before, i));
      const sustained = 0.45 * contrast(full) + 0.55 * contrast(bass);
      if (abrupt < Math.max(2.6, 0.48 * sustained) || bottom < 0.35 * level) continue;
      const difference = Math.max(shift, bottom * 0.72);
      const score = clamp(
        0.26 + 0.058 * Math.min(10, difference) + 0.018 * Math.min(12, abrupt)
      );
      const rank = difference + 0.55 * abrupt;
      candidates.push({ i, sign, score, rank });
    }
  }
  // Non-maximum suppression in time. Refine the winning edges using the
  // actual 10 ms attacks instead of quantising an impact to a global BPM.
  candidates.sort((x, y) => y.rank - x.rank);
  const occupied = new Uint8Array(n);
  for (const c of candidates) {
    if (occupied[c.i]) continue;
    let at = c.i,
      best = -Infinity;
    for (let i = c.i - 25; i <= c.i + 25; i++) {
      const change = (f) => c.sign * (f(i, i + 12) - f(i - 12, i));
      const merit = 0.6 * change(bass) + 0.4 * change(full) - Math.abs(i - c.i) * 0.11;
      if (merit > best) {
        best = merit;
        at = i;
      }
    }
    if (occupied[at]) continue;
    occupied.fill(1, Math.max(0, at - 175), at + 176);
    edges.push({ kind: c.sign === 1 ? 'drop' : 'breakdown', at, score: c.score });
  }
  edges.sort((x, y) => x.at - y.at);

  // A buildup is a slope across multiple musical windows. Limit each
  // increment so a sudden edge cannot masquerade as a long crescendo.
  const rises = [];
  for (let start = 0; start + 210 <= n; start += 10) {
    // Average whole beats to avoid aliasing a steady click into a rise.
    const beat = 6000 / tempo(start);
    for (const beats of [1, 2, 3]) {
      const w = Math.round(beat * beats);
      const end = start + 6 * w;
      if (end > n || end - start < 210) continue;
      if (full(end - w, end) < -16) continue;
      const trend = (f) => {
        let previous = f(start, start + w),
          total = 0,
          rising = 0;
        for (let a = start + w; a < end; a += w) {
          const next = f(a, a + w),
            delta = next - previous;
          total += Math.max(-4, Math.min(3, delta));
          if (delta > 0.45) rising++;
          previous = next;
        }
        const net = f(end - 2 * w, end) - f(start, start + 2 * w);
        return rising >= 3 ? Math.max(0, Math.min(total, net * 1.3)) : 0;
      };
      const gain = trend(full),
        shimmer = trend(high),
        // One extra hit in a single beat can double the apparent attack
        // rate. Demand at least two beats for a roll to carry a buildup.
        roll = beats >= 2 ? trend(density) : 0;
      const drive =
        Math.max(gain, shimmer * 0.74, roll * 1.8) +
        Math.min(3, (gain + shimmer + roll) * 0.13);
      if (drive < 3.3) continue;
      rises.push({
        at: start,
        end,
        kind: 'buildup',
        score: clamp(0.24 + drive * 0.068),
        rank: drive + w / 100,
      });
    }
  }
  // Keep one trigger per continuous rise. Don't infer a build by looking
  // across a drop, or prematurely fire a drop halfway up a riser.
  const mask = new Uint8Array(n);
  for (const { at } of edges) mask.fill(1, Math.max(0, at - 12), at + 165);
  rises.sort((a, b) => b.rank - a.rank);
  const builds = [];
  for (const rise of rises) {
    if (mask.subarray(rise.at, rise.end - 25).includes(1)) continue;
    mask.fill(1, Math.max(0, rise.at - 130), rise.end + 130);
    builds.push(rise);
  }
  for (const evt of [...edges, ...builds].sort((a, b) => a.at - b.at)) {
    const last = events.at(-1);
    if (last?.kind === 'buildup') {
      const gap = evt.at / 100 - last.end;
      if (evt.kind === 'drop' && gap < 2.5) last.end = evt.at / 100;
      else if (evt.kind === 'buildup' && gap < 2) {
        last.end = evt.end / 100;
        last.confidence = Math.max(last.confidence, evt.score);
        continue;
      }
    }
    events.push({
      kind: evt.kind,
      time: evt.at / 100,
      confidence: evt.score,
      bpm: tempo(evt.at),
      ...(evt.end ? { end: evt.end / 100 } : {}),
    });
  }
  return map;
}

// Resolve the score once per edit or file. A lookup at any time gives the
// same actor and flight, independent of the path the transport took there.
export function arrangeSections(track, map) {
  if (!track?.reactions) return null;
  const threshold = Math.min(0.96, 0.6 / track.sensitivity);
  const events = (map?.events ?? []).filter(
    (e) => track.reactions[e.kind] && e.confidence >= threshold
  );
  const cues = [];
  let actor = track.start,
    amount = track.initial,
    rise;
  function rest(start, section) {
    cues.push({
      kind: 'hold',
      start,
      over: 1,
      from: actor,
      to: actor,
      before: amount,
      after: amount,
      twist: 0,
      section,
      rise,
    });
  }
  rest(0, null);
  for (let i = 0; i < events.length; i++) {
    const section = events[i];
    const response = track.reactions[section.kind];
    // Release tension over the next beat. A drop can start on the exact
    // previous silhouette even if its tension curve had reached one.
    if (section.kind === 'buildup') rise = section;
    // Squeeze a long phrase evenly into the available space. Neither a
    // pending return nor a stale swarm can delay the next impact.
    const until = events[i + 1]?.time ?? map.duration;
    const seconds = Math.min(60 / section.bpm, (until - section.time) / response.length);
    for (const c of response.cues) {
      cues.push({
        ...c,
        start: section.time + seconds * c.start,
        over: seconds * c.over,
        from: actor,
        to: c.to === -1 ? actor : c.to,
        before: amount,
        after: c.after ?? amount,
        section,
        rise,
      });
      actor = cues.at(-1).to;
      amount = cues.at(-1).after;
    }
    const end = section.time + seconds * response.length;
    if (end < until) rest(end, section);
  }
  return { cues, events, folds: track.folds, energy: map?.energy };
}
