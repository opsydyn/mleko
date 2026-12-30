export const names=['eq','dynamics','width'];
export const parameters=['hz','gain','threshold','ratio','spread'];
export function ranges(p){
  return {hz:[40,16000],gain:[-p.eq,p.eq],threshold:[-48,-6],ratio:[1,p.ratio],spread:[100-p.width,100+p.width]};
}
export function score(c){
  const direct=parameters.filter(k=>c.direct?.[k]).map(k=>'  '+k+' { '+c.direct[k].map(([t,v])=>'at '+t+' value '+v).join(' ')+' }');
  return ['phrase '+c.phrase+' {',...names.map(k=>'  '+k+' { '+c[k].map(([t,v])=>'at '+t+' wet '+v).join(' ')+' }'),...direct,'}'].join('\n');
}
export function initial(phrase,amount,p){
  const line=enabled=>[[0,enabled?amount:0],[100,enabled?amount:0]];
  return {phrase,eq:line(p.gain!==0),dynamics:line(p.ratio!==1),width:line(p.width!==100)};
}
export function validate(c,window,limit,maxPoints,limits){
  if(c.phrase!==window.phrase)throw Error('Select phrase '+c.phrase+' before applying this block.');
  for(const k of names){
    if(c[k].length>maxPoints)throw Error('Score limit is '+maxPoints+' points per lane.');
    if(c[k].some(([,value])=>value>limit))throw Error(window.role+' is capped at '+limit+'%.');
  }
  for(const [key,lane] of Object.entries(c.direct??{})){
    const [min,max]=ranges(limits)[key];
    if(lane.length>maxPoints||lane.some(([,v])=>v<min||v>max))throw Error(key+' outside score limits');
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
    return {...c,params:Object.entries(c.direct??{}),live:{},start,end,ramp:Math.min((end-start)/2,fade*rate/1000)};
  });
  let j=0;
  const values=[0,0,0];
  return i=>{
    const t=i+offset;
    while(j<list.length&&t>=list[j].end)j++;
    const c=list[j];
    values.direct=null;
    if(!c||t<c.start)return values.fill(0);
    const u=Math.min(1,(t-c.start)/c.ramp,(c.end-t)/c.ramp);
    const f=u*u*(3-2*u)/100,x=100*(t-c.start)/(c.end-c.start);
    for(let k=0;k<3;k++)values[k]=valueAt(c[names[k]],x)*f;
    if(c.params.length){
      for(let k=0;k<c.params.length;k++){
        const [name,line]=c.params[k];c.live[name]=valueAt(line,x);
      }
      values.direct=c.live;
    }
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
  validate(c,row,policy.automation[row.role],policy.precision.points,policy.correction);
  return c;
}
