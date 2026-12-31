// One immutable snapshot per paint. Both Milk and the 3D cue evaluator see
// this exact object. A manual strike follows the audio clock even when paused.
let provider = null,
  lastStrike = null,
  modulation = null;
function refreshGenre() {
  // Do not blend a paused pose with trails left by the previous material.
  // During playback let normal feedback carry the transition.
  if (!playing || still) {
    theatre?.clear();
    milkStage?.clear();
  }
  invalidate();
}
function installSignals(next) {
  provider = next;
  lastStrike = modulation = null;
  showPearls(next);
  if (next && patch.routes?.genre) refreshGenre();
  else invalidate();
}
function triggerPearl(key, when) {
  lastStrike = { key, when };
  invalidate();
}
function sampleSignals(time, wall) {
  if (!patch.routes || !provider) return null;
  const age = lastStrike ? wall - lastStrike.when : -1;
  if (lastStrike && age >= patch.routes.release) lastStrike = null;
  const style =
    patch.routes.genre || patch.routes.audio ? window.parent.mleko.styleFrame(time) : null;
  const m = engine.modulate(
    time,
    provider.sample(time),
    provider.points,
    lastStrike?.key ?? 0,
    age,
    style?.weights,
    style?.audio
  );
  if (still) {
    // Retain the readout, markers and static silk. Suppress the moving layers.
    return {
      ...m,
      bend: 0,
      twist: 0,
      ripple: 0,
      opacity: patch.routes.targets.includes('opacity') ? 0.8 : 0,
      morph: 0,
      abstract: 0,
      scatter: 0,
      // Freeze the mixed composite at its first frame. Geometry, pulses
      // and the untagged instruments keep the original reduced-motion rules.
      milk: patch.routes.genre ? m.milk : {},
    };
  }
  return m;
}
function drawLinked(time, motion, snapshot) {
  const membrane = by('membrane');
  membrane.hidden = !(snapshot && (milkOn || swarmOn) && snapshot.opacity > 0);
  if (!membrane.hidden) drawMembrane(time, motion, snapshot);
}
