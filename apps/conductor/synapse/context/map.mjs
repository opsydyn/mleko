import {genres,sections} from './kernel.mjs';

const lists={genre:genres,section:sections};
const percent=n=>Number.isInteger(n)&&n>=0&&n<=100;
export const schema={
  name:'mleko.synapse.context',
  fields:['genre','section','genreScore','sectionScore'],
  check:row=>genres.includes(row.genre)&&sections.includes(row.section)&&
    percent(row.genreScore)&&percent(row.sectionScore)
};
export const title=value=>({hiphop:'Hip hop',drumandbass:'Drum and bass'})[value]||
  (value?value[0].toUpperCase()+value.slice(1):'Unlabelled');
export const label=tag=>title(tag.genre)+' · '+title(tag.section);
export const fixed=mode=>mode!=='audio'&&mode!=='manual';

// Every boundary uses the dry Session sample clock. A label correction is
// transient. It never rewrites the mix, its alignment or saved observations.
export function passageMap(pair,rules,kernel){
  const mix=pair.songs[0],rate=mix.rate,length=mix.left.length;
  const spans=(pair.spectrum?.track??pair.profiles[0]).map(({at,duration},index)=>({
    start:Math.round(at*rate),end:Math.min(length,Math.round((at+duration)*rate)),index,manual:{},inferred:pair.contexts?.[index]??{}
  }));
  for(const span of spans){
    if(!Number.isSafeInteger(span.end)||span.end>(spans[span.index+1]?.start??length))
      throw Error('Invalid mix passage length.');
    if(!Number.isSafeInteger(span.start)||span.start<0||span.start>=span.end||span.end>length)
      throw Error('Invalid mix passage boundaries.');
  }
  function set(index,key,value,all=false){
    if(!spans[index]||!Object.hasOwn(lists,key)||fixed(rules[key])||
      (value!==''&&!lists[key].includes(value))||(all&&key!=='genre'))throw Error('Check the Context label.');
    for(const span of all?spans:[spans[index]])span.manual[key]=value;
  }
  function tag(index){
    const span=spans[index];
    if(!span)return null;
    const result={};
    for(const [key,values] of Object.entries(lists)){
      const choice=fixed(rules[key])?rules[key]:span.manual[key];
      const inferred=span.inferred[key],strength=span.inferred[key+'Score'];
      const valid=rules[key]==='audio'&&values.includes(inferred)&&percent(strength)&&strength<100;
      result[key]=choice||(valid?inferred:null);
      result[key+'Score']=choice?100:valid?strength:0;
      if(pair.spectrum){
        const detail=span.inferred.details?.[key];
        result[key+'Gap']=choice?100:valid&&detail?strength-detail.second:0;
      }
    }
    return result;
  }
  const find=frame=>spans.findIndex(s=>frame>=s.start&&frame<s.end);
  const matches=(a,b)=>kernel.eligible(rules,a,b);
  const ready=t=>matches(t,t);
  // If an excerpt spans a boundary it can contribute only to one resolved
  // context. Carry the weaker of its detection scores into saved evidence.
  function resolve(cue){
    if(!cue||cue.rate!==undefined&&cue.rate!==rate)return null;
    const {start,frames}=cue,end=start+frames;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(frames)||frames<=0||end>length)return null;
    let i=find(start);
    const first=tag(i);
    if(!ready(first))return null;
    while(end>spans[i].end){
      if(spans[i+1]?.start!==spans[i].end)return null;
      const next=tag(++i);
      if(!matches(next,first))return null;
      first.genreScore=Math.min(first.genreScore,next.genreScore);
      first.sectionScore=Math.min(first.sectionScore,next.sectionScore);
      if(pair.spectrum){
        first.genreGap=Math.min(first.genreGap,next.genreGap);
        first.sectionGap=Math.min(first.sectionGap,next.sectionGap);
      }
    }
    return first;
  }
  const windows=target=>spans.filter(s=>matches(tag(s.index),target)).map(({start,end})=>({start,end}));
  return {spans,rate,set,tag,find,resolve,ready,windows,matches};
}
