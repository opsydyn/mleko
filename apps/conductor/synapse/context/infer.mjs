import {describe} from '../alignment/phrases.mjs';

const genres=['other','trance','techno','metal'];
const score=value=>Number.isFinite(value)?Math.min(99,Math.max(0,Math.floor(100*value+1e-9))):0;

// Discovery already asked Blood's mleko_infer_style for one estimate per
// second and a final estimate at the exact end. Each estimate represents
// the interval halfway to its neighbours. Weight by actual overlap with
// the mix passage, keeping the neutral share in the denominator.
function genreAt(styles,{at,duration},tag){
  if(!styles?.length||duration<1.6)return;
  const weights=[0,0,0,0],end=at+duration;
  for(let i=Math.floor(at);i<styles.length;i++){
    const frame=styles[i];
    const start=i?(styles[i-1].time+frame.time)/2:0;
    if(start>=end)break;
    const stop=styles[i+1]?(frame.time+styles[i+1].time)/2:frame.time;
    const dt=Math.min(end,stop)-Math.max(at,start);
    if(dt<=0)continue;
    for(const [j,key] of genres.entries())weights[j]+=dt*frame[key];
  }
  const best=Math.max(...weights),index=weights.indexOf(best);
  if(index<1||weights.lastIndexOf(best)!==index)return;
  tag.genre=genres[index];
  tag.genreScore=score(best/duration);
}

// These are evidence scores, not calibrated probabilities. Only a matched
// mix phrase has a section label. Cap the strength by the dry beat grid.
// Marker confidence comes from the structure detector. Softer cues use
// conservative ceilings. Verse is the aligner's residual classification.
function sectionAt(grid,role,tag){
  const strength=role.marker?.confidence??({
    intro:.65,drop:.7,breakdown:.7,buildup:.65,chorus:.7,verse:.5
  })[role.kind];
  const quality=score(Math.min(strength,grid.confidence));
  if(!quality)return;
  tag.section=role.kind;
  tag.sectionScore=quality;
}

export function inferContexts(modes,track,styles,grid,alignment){
  const matched=new Set(alignment?.pairs.map(pair=>pair.i));
  const roles=modes.section==='audio'&&grid&&matched.size?describe(track,grid):null;
  return track.map((row,i)=>{
    const tag={genre:null,genreScore:0,section:null,sectionScore:0};
    if(row.level> -70){
      if(modes.genre==='audio')genreAt(styles,row,tag);
      if(roles&&matched.has(i))sectionAt(grid,roles[i],tag);
    }
    return tag;
  });
}
