// The transport owns the lifetime and launch fade of each source. Keep the
// monitor matrix downstream of those fades and independent of deck automation.
export function createCarbonPhones(context, output) {
  const {ceiling, hold} = output, destination = context.destination;
  const originalCount = destination.channelCount, originalLayout = destination.channelInterpretation;
  const four = destination.maxChannelCount >= 4 || originalCount === 4;
  let current = {pfl:[false,false], mode:'main', level:0.5, blend:0, four};
  let disposed = false, rear = null;
  const nodes = [], targets = new Map();
  function own(node) {
    nodes.push(node);
    return node;
  }
  function gain(value, channels = 2) {
    const node = own(context.createGain());
    node.channelCount = channels;
    node.channelCountMode = 'explicit';
    node.gain.value = value;
    targets.set(node,value);
    return node;
  }

  // A Web Audio compressor uses 6 ms of look-ahead. Delay the PFL signal
  // by the same number of whole samples to avoid phasing in a blend.
  const inputs = [gain(0), gain(0)], align = own(context.createDelay(.01));
  align.delayTime.value = Math.floor(.006*context.sampleRate)/context.sampleRate;
  const limiter = own(context.createWaveShaper());
  limiter.curve = ceiling.curve;
  for (const input of inputs) input.connect(align);
  const pfl = gain(1), reference = gain(0), phones = gain(current.level);
  align.connect(limiter).connect(pfl).connect(phones);
  ceiling.connect(reference).connect(phones);

  const front = gain(1), main = gain(1), preview = gain(0);
  const left = gain(0,1), right = gain(0,1), split = own(context.createChannelMerger(2));
  ceiling.connect(main).connect(front);
  phones.connect(preview).connect(front);
  phones.connect(left).connect(split,0,0);
  ceiling.connect(right).connect(split,0,1);
  split.connect(front);
  ceiling.disconnect(destination);
  front.connect(destination);

  // Only negotiate a different hardware format on an explicit FOUR request.
  // Keep it until disposal so later switches fade out 3/4 without downmixing.
  function enableFour() {
    try {
      destination.channelInterpretation = 'discrete';
      if (destination.channelCount !== 4) destination.channelCount = 4;
      if (destination.channelCount !== 4) throw new RangeError();
    } catch {
      destination.channelInterpretation = originalLayout;
      if (destination.channelCount !== originalCount) destination.channelCount = originalCount;
      throw new RangeError('Four output channels are unavailable');
    }
    rear = gain(0);
    const quad = own(context.createChannelMerger(4));
    const a = own(context.createChannelSplitter(2)), b = own(context.createChannelSplitter(2));
    front.disconnect(destination);
    front.connect(a);
    phones.connect(rear).connect(b);
    for (let i=0; i<2; i++) {
      a.connect(quad,i,i);
      b.connect(quad,i,i+2);
    }
    quad.connect(destination);
  }
  function set(node, value, now) {
    if (targets.get(node) === value) return;
    targets.set(node,value);
    if (now === 0) node.gain.value = value;
    else {
      // Anchor the new ramp at this instant. Otherwise a completed ramp
      // long ago can become the implicit start of the next one.
      const start = node.gain.value;
      hold(node.gain,now);
      node.gain.setValueAtTime(start,now);
      node.gain.linearRampToValueAtTime(value,now+0.008);
    }
  }
  function snapshot() { return {...current, pfl:[...current.pfl]}; }
  function configure(patch) {
    if (disposed) throw new Error('Monitor has been disposed');
    const {pfl:mask, mode, level, blend} = {...current,...patch};
    if (!Array.isArray(mask) || mask.length !== 2 || typeof mask[0] !== 'boolean' || typeof mask[1] !== 'boolean')
      throw new RangeError('Select PFL independently for decks A and B');
    if (!['main','cue','split','four'].includes(mode) || (mode === 'four' && !four))
      throw new RangeError('Unavailable monitor mode');
    if (![level,blend].every(x => Number.isFinite(x) && x >= 0 && x <= 1))
      throw new RangeError('Phones level and blend must be within 0–1');
    if (mode === 'four' && !rear) enableFour();
    const now = context.currentTime, weight = mask[0] && mask[1] ? 0.5 : 1;
    for (let i=0; i<2; i++) set(inputs[i],mask[i] ? weight : 0,now);
    set(pfl,1-blend,now);
    set(reference,blend,now);
    set(phones,level,now);
    set(main,mode === 'main' || mode === 'four' ? 1 : 0,now);
    set(preview,mode === 'cue' ? 1 : 0,now);
    set(left,mode === 'split' ? 1 : 0,now);
    set(right,mode === 'split' ? 1 : 0,now);
    if (rear) set(rear,mode === 'four' ? 1 : 0,now);
    current = {pfl:[...mask],mode,level,blend,four};
    return snapshot();
  }
  function connect(i,source) {
    if (disposed) throw new Error('Monitor has been disposed');
    if (i !== 0 && i !== 1) throw new RangeError('Invalid monitor deck');
    source.connect(inputs[i]);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const node of [main,reference,right]) ceiling.disconnect(node);
    for (const node of nodes) node.disconnect();
    if (rear) {
      if (destination.channelCount !== originalCount) destination.channelCount = originalCount;
      destination.channelInterpretation = originalLayout;
    }
    ceiling.connect(destination);
  }
  return {connect,configure,get state(){ return snapshot(); },dispose};
}
