export const names=['eq','dynamics','width'];
export function score(c){
  return ['phrase '+c.phrase+' {',...names.map(k=>'  '+k+' { '+c[k].map(([t,v])=>'at '+t+' wet '+v).join(' ')+' }'),'}'].join('\n');
}
export function initial(phrase,amount,p){
  const line=enabled=>[[0,enabled?amount:0],[100,enabled?amount:0]];
  return {phrase,eq:line(p.gain!==0),dynamics:line(p.ratio!==1),width:line(p.width!==100)};
}
export function validate(c,window,limit,maxPoints){
  if(c.phrase!==window.phrase)throw Error('Select phrase '+c.phrase+' before applying this block.');
  for(const k of names){
    if(c[k].length>maxPoints)throw Error('Score limit is '+maxPoints+' points per lane.');
    if(c[k].some(([,value])=>value>limit))throw Error(window.role+' is capped at '+limit+'%.');
  }
  return {...c,at:window.at,duration:window.duration};
}
export function valueAt(points,x){
  let j=1;
  while(j<points.length-1&&points[j][0]<x)j++;
  const [t,a]=points[j-1],[end,b]=points[j];
  const u=Math.min(1,Math.max(0,(x-t)/(end-t)));
  return a+(b-a)*u*u*(3-2*u);
}
// Forward-only reader shared by cue playback and the whole-track renderer.
// Keep the boundary taper inside each phrase to isolate neighbouring edits.
export function reader({clips,fade},rate,offset=0){
  const list=clips.map(c=>{
    const start=Math.round(c.at*rate),end=Math.round((c.at+c.duration)*rate);
    return {...c,start,end,ramp:Math.min((end-start)/2,fade*rate/1000)};
  });
  let j=0;
  const values=[0,0,0];
  return i=>{
    const t=i+offset;
    while(j<list.length&&t>=list[j].end)j++;
    const c=list[j];
    if(!c||t<c.start)return values.fill(0);
    const u=Math.min(1,(t-c.start)/c.ramp,(c.end-t)/c.ramp);
    const f=u*u*(3-2*u)/100,x=100*(t-c.start)/(c.end-c.start);
    for(let k=0;k<3;k++)values[k]=valueAt(c[names[k]],x)*f;
    return values;
  };
}

// A curve is optional. An attached curve must validate as a unit with its
// finding and score, never silently replaced by a flat automation lane.
export function proposedCurve(output,row,compile,policy){
  const tag='CURVE ['+row.id+']';
  const lines=output.split(/\r?\n/).map(line=>line.trim()).filter(line=>line.startsWith(tag));
  if(!lines.length)return null;
  if(lines.length!==1)throw Error('Duplicate phrase curve');
  const c=compile(lines[0].slice(tag.length).trim());
  validate(c,row,policy.automation[row.role],policy.precision.points);
  return c;
}
