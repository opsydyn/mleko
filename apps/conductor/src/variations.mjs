// The detector's measurements belong to a recording. The coefficient matrix
// belongs to a score. A live edit re-evaluates the small matrix on each pair
// without decoding, scanning or seeking the audio again.
export function createVariations(wasm, reserve, refreshViews) {
  const sources = ['visits','energy','bass','brightness','contrast'];
  const alignedSources = [...sources,'tempo','transpose','arrangement'];
  const targets = ['turn','hue','spread','abstract','shift','swing','pressure'];
  const coefficients = new WeakMap(), matrices = new WeakMap();
  const program = reserve(Float64Array, 56), input = reserve(Float64Array, 8);
  const output = reserve(Float64Array, 7), matrix = reserve(Float64Array, 18);
  const gesture = reserve(Float64Array, 3);

  function fields(names, values) {
    return Object.freeze(Object.fromEntries(names.map((name,i) => [name,values[i]])));
  }

  function compile(wire) {
    const result = {};
    if (wire[2033])
      result.follow = fields(['tempo','key','arrangement'],wire.subarray(2034,2037));
    if (wire[1976]) {
      const names = result.follow ? alignedSources : sources;
      const table = wire.slice(1977,1977+targets.length*names.length);
      result.evolve = fields(targets,targets.map((_, i) =>
        fields(names,table.subarray(names.length*i))));
      coefficients.set(result.evolve,{table,names});
    }
    return result;
  }

  function apply(evolve, schedule, changes) {
    if (!evolve || !schedule.length) return schedule;
    refreshViews();
    const {table,names} = coefficients.get(evolve);
    if (changes?.length !== 5*schedule.length) throw Error('Missing phrase measurements');
    program.view.set(table);
    return Object.freeze(schedule.map((pair,i) => {
      input.view.set(changes.subarray(5*i,5*i+5));
      if (names === alignedSources) {
        const {tempo,transpose,arrangement} = pair.alignment ?? {};
        input.view.set([tempo,transpose,arrangement],5);
      }
      if (wasm.mleko_evolve(program.ptr,table.length,input.ptr,names.length,output.ptr,7) !== 7)
        throw Error('Invalid evolution rule or measurement');
      const inputs = fields(names,input.view), outputs = fields(targets,output.view);
      const evolution = Object.freeze({inputs,outputs});
      if (outputs.turn || outputs.hue) {
        if (wasm.mleko_variation_matrices(outputs.turn,outputs.hue,matrix.ptr,18) !== 18)
          throw Error('Invalid rotation');
        matrices.set(evolution,Object.freeze({
          rotation:Object.freeze(Array.from(matrix.view.slice(0,9))),
          colour:Object.freeze(Array.from(matrix.view.slice(9))),
        }));
      }
      return Object.freeze({...pair,evolution});
    }));
  }

  // Only modify freshly sampled source layers. The return's present pose,
  // the source on the timeline and the portable recording remain untouched.
  function pose(memory, evolution) {
    if (!evolution) return;
    const {spread,abstract} = evolution.outputs;
    const transform = matrices.get(evolution);
    for (const layer of memory.ensemble ?? [memory]) {
      if (transform) layer.variation = transform;
      const cue = layer.cue;
      cue.abstract = Math.max(0,Math.min(1,cue.abstract + abstract));
      cue.spread *= 1 + spread;
      const p = layer.placement;
      // Preserve margins on outward moves and let solos breathe as well.
      if (p) {
        const d = 1 + spread * (spread <= 0 ? 1 : 1 - Math.min(1,Math.max(Math.abs(p.x),Math.abs(p.y))));
        p.x *= d;
        p.y *= d;
      }
      if (spread) layer.variationSize = 1 + spread * 0.3;
    }
  }

  function varyTap(tap,match) {
    if (!match.evolution) return tap;
    const {shift,swing,pressure} = match.evolution.outputs;
    refreshViews();
    if (wasm.mleko_vary_tap(tap.delta,tap.key,tap.pressure,shift,swing,pressure,
          gesture.ptr,3) !== 3) throw RangeError('Invalid phrase gesture');
    const [delta,key,level] = gesture.view;
    return {delta,key,pressure:level};
  }

  return {compile,apply,pose,varyTap};
}
