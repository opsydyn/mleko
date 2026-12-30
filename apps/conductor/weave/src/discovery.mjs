// Fixed Wasm workspace, overlapping local tempo estimates. Keep only the
// candidate list and compact summaries for instant score and focus changes.
export function createDiscovery(wasm, features) {
  const block = 800,
    capacity = block * 3;
  const input = wasm.blood_alloc(capacity * 6 * 8, 16) >>> 0;
  const output = wasm.blood_alloc(capacity * 8 * 8, 16) >>> 0;
  if (!input || !output) throw Error('Insufficient memory for discovery');
  const clamp = (n, max = 1) => Math.max(0, Math.min(n, max));
  const active = (weights) =>
    !!(weights && (weights.beats || weights.transients || weights.width));
  const family = (kind) =>
    kind === 'beat' ? 'beats' : kind === 'transient' ? 'transients' : 'width';
  function strongest(out, at, n, radius, c) {
    const value = out[at * 8 + c];
    for (let j = Math.max(0, at - radius); j < Math.min(n, at + radius + 1); j++) {
      const other = out[j * 8 + c];
      if (other > value || (j < at && other === value)) return false;
    }
    return true;
  }
  function shape(f, i) {
    let body = 0,
      air = 0,
      width = 0,
      total = 0;
    for (let j = i; j < Math.min(f.count, i + 24); j++) {
      body += f.bass[j];
      air += f.treble[j];
      width += f.side[j];
      total += f.level[j];
    }
    const signature = new Float64Array(43);
    if (total) {
      signature[0] = Math.sqrt(body / total);
      signature[1] = Math.sqrt(air / total);
      signature[2] = Math.sqrt(width / total);
    }
    // A single kick can have much the same bass/treble balance as the next.
    // Compare 10 successive 50 ms slices as well, including the lead-in.
    // Unit normalization also catches identical phrases at different gains.
    let magnitude = 0;
    for (let k = 0; k < 10; k++) {
      const lo = i + (k - 2) * 10;
      let energy = 0,
        low = 0,
        high = 0,
        side = 0;
      for (let j = Math.max(lo, 0); j < Math.min(lo + 10, f.count); j++) {
        energy += f.level[j];
        low += f.bass[j];
        high += f.treble[j];
        side += f.side[j];
      }
      const at = 3 + k * 4;
      signature[at] = Math.sqrt(energy);
      signature[at + 1] = Math.sqrt(low);
      signature[at + 2] = Math.sqrt(high);
      signature[at + 3] = Math.sqrt(side);
      magnitude += energy + low + high + side;
    }
    if (magnitude > 0) {
      const scale = 1 / Math.sqrt(magnitude);
      for (let j = 3; j < signature.length; j++) signature[j] *= scale;
    }
    return signature;
  }
  function samePhrase(a, b) {
    let d = 0;
    for (let k = 3; k < a.length; k++) {
      const v = a[k] - b[k];
      d += v * v;
      if (d > 0.0064) return false;
    }
    return true;
  }
  // Compare neighbouring windows only. When the evidence is sparse, a
  // syncopated lead can win the vote on the off-beat. Keep those attacks
  // but reserve beat labels for the more strongly supported phase.
  function reconcile(events, hop, rate) {
    const segments = new Map();
    for (const e of events)
      if (e.kind === 'beat') {
        const key = Math.floor(e.event / (block * hop));
        if (!segments.has(key)) segments.set(key, { power: 0, count: 0, top: e });
        const s = segments.get(key);
        s.power += e.score * e.score;
        s.count++;
        if (e.score > s.top.score) s.top = e;
      }
    for (const s of segments.values())
      s.power *= Math.min(1, s.count / ((((block * hop) / rate) * s.top.bpm) / 60));
    const rejected = new Set();
    for (const [key, s] of segments) {
      let leader = s;
      for (let j = key - 3; j <= key + 3; j++) {
        const other = segments.get(j);
        if (other && other.power > leader.power) leader = other;
      }
      if (leader.power <= 1.55 * s.power) continue;
      const nearTempo = Math.abs(s.top.bpm / leader.top.bpm - 1) < 0.008;
      const delta = ((s.top.event - leader.top.event) * leader.top.bpm) / (60 * rate);
      const phase = Math.abs(delta - Math.round(delta));
      const sparse = s.count < (0.44 * ((block * hop) / rate) * s.top.bpm) / 60;
      if (nearTempo ? phase > 0.26 : sparse && leader.power > 3 * s.power) rejected.add(key);
    }
    return events.filter((e) => {
      if (!rejected.has(Math.floor(e.event / (block * hop)))) return true;
      if (e.kind === 'transient') e.pulse = false;
      return e.kind !== 'beat';
    });
  }
  // Reuse the two discovery scratch regions once the block's events are
  // collected. The classifier needs all seven hop values, including the
  // sample offset of the peak. No second PCM scan or decode is required.
  function copyHops(f, from, end, includeOffset) {
    const size = (end - from) * (includeOffset ? 7 : 6);
    if (size > capacity * 6) throw RangeError('Discovery block too large');
    const src = new Float64Array(wasm.memory.buffer, input, size);
    for (let i = from, k = 0; i < end; i++) {
      src[k++] = f.level[i];
      src[k++] = f.bass[i];
      src[k++] = f.mid[i];
      src[k++] = f.treble[i];
      src[k++] = f.side[i];
      src[k++] = f.peak[i];
      if (includeOffset) src[k++] = f.offset[i];
    }
  }
  function inferBlock(f, song, from, styles) {
    // At 44.1 kHz a hop is 221 samples. Use the actual hop rate so the
    // timeline never drifts relative to the transport on long recordings.
    const hz = song.rate / f.hop,
      duration = song.frames / song.rate,
      radius = Math.round(3 * hz);
    const stop = Math.min(f.count, from + block);
    const lo = Math.max(0, from - radius),
      hi = Math.min(f.count, stop + radius);
    copyHops(f, lo, hi, true);
    while (styles.length <= Math.ceil(duration)) {
      const time = Math.min(styles.length, duration);
      const centre = Math.min(f.count - 1, Math.round(time * hz));
      if (centre >= stop) break;
      const a = Math.max(0, centre - radius),
        b = Math.min(f.count, centre + radius);
      const ptr = input + (a - lo) * 7 * 8;
      if (wasm.mleko_infer_style(ptr, (b - a) * 7, hz, output, 8) !== 8)
        throw Error('Invalid acoustic style window');
      const [other, trance, techno, metal, pulse, bass, width, brightness] = new Float64Array(
        wasm.memory.buffer,
        output,
        8
      );
      styles.push(
        Object.freeze({ time, other, trance, techno, metal, pulse, bass, width, brightness })
      );
    }
  }
  async function scan(song, report) {
    const f = await features.scan(song, (x) => report?.(x * 0.72));
    const { count, hop } = f;
    const events = [],
      activity = [];
    let power = 0,
      peak = 0;
    for (let i = 0; i < count; i++) {
      power += f.level[i];
      peak = Math.max(peak, f.peak[i]);
    }
    // The reference follows each file's level. The peak-relative floor keeps
    // long digital silences from promoting a low noise bed.
    const reference = Math.max(Math.sqrt(power / count), peak * 0.025);
    if (!reference) {
      report?.(1);
      return { events, activity, reference };
    }
    const styles = wasm.mleko_infer_style ? [] : null;
    let deadline = performance.now() + 20;
    for (let from = 0; from < count; from += block) {
      const a = Math.max(0, from - block),
        b = Math.min(count, from + 2 * block),
        n = b - a;
      copyHops(f, a, b, false);
      if (wasm.mleko_moments(input, n * 6, song.rate / hop, reference, output, n * 8) !== n)
        throw Error('Invalid discovery window');
      const out = new Float64Array(wasm.memory.buffer, output, n * 8);
      for (let i = from; i < Math.min(count, from + block); i++) {
        const j = i - a,
          p = j * 8;
        if (i % 20 === 0) {
          let max = i;
          for (let k = i + 1; k < Math.min(count, i + 20); k++)
            if (f.level[k] > f.level[max]) max = k;
          if (f.level[max] > reference * reference * 0.0004)
            activity.push(max * hop + f.offset[max]);
        }
        if (out[p] > 0.115 && strongest(out, j, n, 12, 0)) {
          const event = i * hop + f.offset[i],
            fingerprint = shape(f, i);
          const beat = out[p + 2];
          // Off-grid attacks get priority in the transient lane. Beat-like
          // attacks remain available to a score with only transients enabled.
          if (beat > 0.085) {
            events.push({ kind: 'beat', event, score: beat, bpm: out[p + 3], fingerprint });
          }
          if (out[p] > 0.145) {
            events.push({
              kind: 'transient',
              event,
              score: out[p],
              pulse: beat > 0.085,
              fingerprint,
            });
          }
        }
        if (out[p + 4] > 0.1 && strongest(out, j, n, 36, 4)) {
          const before = out[p + 5],
            after = out[p + 6];
          events.push({
            kind: after > before ? 'widen' : 'narrow',
            event: i * hop,
            score: out[p + 4],
            before,
            after,
            span: out[p + 7] * hop,
            fingerprint: shape(f, i),
          });
        }
      }
      if (styles) inferBlock(f, song, from, styles);
      if (performance.now() >= deadline) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        report?.(0.72 + (0.28 * Math.min(count, from + block)) / count);
        deadline = performance.now() + 20;
      }
    }
    report?.(1);
    return {
      events: reconcile(events, hop, song.rate),
      activity,
      reference,
      ...(styles ? { styles: Object.freeze(styles) } : {}),
    };
  }

  // Score each event against similar evidence from this recording. A strong
  // width change needn't compete with the raw amplitude of a drum stroke.
  function choose(song, plan, length, even) {
    const weights = plan.discovery,
      last = song.frames - length;
    if (!active(weights) || !song.discovery) return even.map((at) => ({ at, kind: 'even' }));
    const { events, activity } = song.discovery;
    const key = [length, plan.fade, weights.beats, weights.transients, weights.width].join('/');
    if (song.discovery.key === key) return reserve(song.discovery, plan, last, even);
    const rank = { beats: [], transients: [], width: [] };
    const pool = [];
    const lead = Math.min(
      Math.floor(length * 0.24),
      Math.round(((plan.fade + 14) * song.rate) / 1000)
    );
    for (const e of events) {
      const group = family(e.kind);
      if (!weights[group]) continue;
      const at = clamp(e.event - (group === 'width' ? Math.floor(length / 2) : lead), last);
      pool.push({ ...e, group, at });
      rank[group].push(e.score);
    }
    const norm = {};
    for (const [k, list] of Object.entries(rank)) {
      list.sort((a, b) => a - b);
      norm[k] = Math.max(
        list[Math.floor(list.length * 0.94)] || 0,
        k === 'width' ? 0.25 : k === 'beats' ? 0.22 : 0.27
      );
    }
    const chosen = [],
      used = { beats: 0, transients: 0, width: 0 };
    const reach = Math.max(1, last / 8);
    const target = Math.min(length * 0.88, reach * 0.68);
    const minGap = Math.max(1, Math.min(length * 0.52, reach * 0.45));
    for (const e of pool) {
      const useful = Math.min(1.38, e.score / norm[e.group]);
      const discount = e.pulse && weights.beats ? 0.58 : 1;
      e.merit = useful * discount * weights[e.group];
    }
    while (chosen.length < 9) {
      let best = 0,
        pick = null;
      for (const e of pool) {
        let gap = Infinity,
          eventGap = Infinity,
          novelty = 1,
          same = 0;
        for (const y of chosen) {
          gap = Math.min(gap, Math.abs(y.at - e.at));
          eventGap = Math.min(eventGap, Math.abs(y.event - e.event));
          if (samePhrase(e.fingerprint, y.fingerprint)) novelty = 0.09;
          if (y.group === e.group) {
            const u = y.fingerprint,
              v = e.fingerprint;
            const diff = Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) + Math.abs(u[2] - v[2]);
            const direction = y.kind === e.kind ? 1 : 0.24;
            same = Math.max(same, direction * clamp(1 - diff / 0.54));
          }
        }
        if (gap < minGap || eventGap < minGap) continue;
        const space =
          0.47 + 0.31 * clamp(gap / Math.max(1, target)) + 0.22 * clamp(gap / reach);
        const score =
          (e.merit * space * novelty * (1 - 0.39 * same)) / (1 + 0.32 * used[e.group]);
        if (score > best) {
          best = score;
          pick = e;
        }
      }
      if (!pick) break;
      chosen.push(pick);
      used[pick.group]++;
    }
    // A sparse recording doesn't acquire fictional beats. Prefer other
    // audible windows, then fill the largest uncovered gaps in sample space.
    if (!chosen.length) {
      for (const at of even) chosen.push({ at, kind: 'fallback' });
    }
    if (chosen.length < 9) {
      const others = activity.map((t) => clamp(t - Math.floor(length / 2), last));
      while (chosen.length < 9) {
        const occupied = chosen.map((e) => e.at).sort((a, b) => a - b);
        const mid = occupied.slice(1).map((t, i) => Math.floor((t + occupied[i]) / 2));
        let best = -1,
          at = 0;
        for (const set of [others, [...even, ...mid]]) {
          for (const start of set) {
            let distance = Infinity;
            for (const n of occupied) distance = Math.min(distance, Math.abs(n - start));
            if (distance > best) {
              best = distance;
              at = start;
            }
          }
          if (best >= minGap) break;
        }
        chosen.push({ at, kind: 'fallback' });
      }
    }
    chosen.sort((a, b) => a.at - b.at);
    song.discovery.key = key;
    song.discovery.chosen = chosen;
    song.discovery.minGap = minGap;
    song.discovery.pool = pool;
    return reserve(song.discovery, plan, last, even);
  }
  // Pinned keys retain their exact offsets. Replace only the suggestions
  // that collide with those passages, leaving the other keys undisturbed.
  function reserve(scan, plan, last, even) {
    const fixed = plan.positions.filter((x) => x !== null).map((x) => Math.min(x, last));
    if (!fixed.length) return scan.chosen;
    const gap = Math.max(1, scan.minGap * 0.8);
    const out = scan.chosen.slice(),
      unavailable = [...fixed];
    const vacant = [];
    out.forEach((e, i) => {
      if (plan.positions[i] !== null) return;
      if (fixed.some((at) => Math.abs(at - e.at) < gap)) vacant.push(i);
      else unavailable.push(e.at);
    });
    for (const i of vacant) {
      let best = 0,
        pick = null;
      const distance = (at) =>
        unavailable.reduce((min, x) => Math.min(min, Math.abs(x - at)), Infinity);
      for (const e of scan.pool) {
        if (distance(e.at) < gap) continue;
        if (
          out.some(
            (y, j) => j !== i && plan.positions[j] === null && Math.abs(e.event - y.event) < gap
          )
        )
          continue;
        const merit = e.merit / (1 + Math.abs(e.at - scan.chosen[i].at) / Math.max(1, last));
        if (merit > best) {
          best = merit;
          pick = e;
        }
      }
      if (!pick) {
        const sorted = unavailable.slice().sort((a, b) => a - b);
        const gaps = sorted.slice(1).map((v, j) => Math.floor((v + sorted[j]) / 2));
        const start = [...even, ...gaps].reduce(
          (winner, x) => (distance(x) > distance(winner) ? x : winner),
          0
        );
        pick = { at: start, kind: 'fallback' };
      }
      out[i] = pick;
      unavailable.push(pick.at);
    }
    return out;
  }
  return { scan, choose, active };
}
