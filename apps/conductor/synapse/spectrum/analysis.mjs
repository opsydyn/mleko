import {analyseGenres} from './genres.mjs';
import {analyseSections} from './sections.mjs';
import {selectSpectrum} from './policy.mjs';

// Only the mix is passed in. Keep scores locally so changing an allow list
// or margin never needs to reread a file or promote a runner-up.
export async function scanSpectrum(w,song,prepared,track,grid,modes){
  const genre=modes?.genre==='audio'?await analyseGenres(w,song,prepared,track,grid):null;
  const section=modes?.section==='audio'?analyseSections(w,track,grid):null;
  return {track,genre,section,beats:grid?.span??null};
}

export function resolveSpectrum(w,scan,policy){
  const select=selectSpectrum(w,policy.spectrum);
  return scan.track.map((row,i)=>{
    const tag={genre:null,section:null,genreScore:0,sectionScore:0,details:{}};
    for(const key of ['genre','section']){
      if(policy.context[key]!=='audio')continue;
      const reading=scan[key]?.[i];
      if(!reading)continue;
      const result=select(key,reading.scores);
      if(!(row.level> -70))result.reason='weak';
      // Context remains the final certainty gate, including saved evidence.
      if(!result.reason){
        tag[key]=result.label;
        tag[key+'Score']=result.score;
      }
      tag.details[key]={...result,cues:reading.cues,scores:reading.scores};
    }
    return tag;
  });
}
