// Integer cycles per 100 ms window avoid boundary bias in the RMS reading.
export const example='stereo 80 Hz sweep 120 deg steps 9 minimum 70%';
export function parse(body){
  const match=/^stereo ([1-9]\d{1,4}) Hz sweep ([1-9]\d{0,2}) deg steps ([1-9]\d?) minimum ([1-9]\d{0,2})%$/.exec(body);
  if(!match)return null;
  const [hz,degrees,steps,minimum]=match.slice(1).map(Number);
  if(hz<20||hz>20000||hz%10||degrees>180||steps<2||steps>41||minimum>100)return null;
  return {hz,degrees,steps,minimum,frames:steps*4800};
}
export function restriction(recipe,policy,used){
  if(!recipe)return 'Use the exact stereo recipe shown in New note.';
  if(!policy.reasoning.experiments||!policy.laboratory.stereo)return 'The score disables stereo tests.';
  if(recipe.frames>policy.laboratory.frames)return 'Frame limit exceeded.';
  if(used>=policy.laboratory.runs)return 'Server run limit reached.';
}
export function measure(body,policy,used){
  const recipe=parse(body);
  const issue=restriction(recipe,policy,used);
  if(issue)throw Error(issue);
  const {hz,degrees,steps,minimum}=recipe;
  const points=[];
  for(let k=0;k<steps;k++){
    const angle=degrees*k/(steps-1);
    let stereo=0,mono=0;
    for(let i=0;i<4800;i++){
      const t=2*Math.PI*hz*i/48000;
      const l=Math.sin(t),r=Math.sin(t+angle*Math.PI/180);
      stereo+=(l*l+r*r)/2;
      mono+=((l+r)/2)**2;
    }
    points.push({angle:+angle.toFixed(3),percent:+(100*Math.sqrt(mono/stereo)).toFixed(4)});
  }
  const worst=Math.min(...points.map(p=>p.percent));
  return {points,worst,passed:worst>=minimum};
}
export function report(body,result){
  return [body,'Synthetic stereo v1 · 48 kHz · 4800 frames per step',
    'Minimum mono RMS retained '+result.worst+'% · '+(result.passed?'PASS':'FAIL'),
    ...result.points.map(p=>p.angle+'°  '+p.percent+'%')].join('\n');
}
