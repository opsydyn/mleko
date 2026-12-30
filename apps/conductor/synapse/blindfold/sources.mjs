// All sources use the mix's sample clock. Never resample, stretch or
// compare a different phrase just because two excerpts have equal length.
const key=cue=>cue.start+'-'+cue.frames;
function validate(song,rate,frames){
  if(song.rate!==rate||song.left.length!==frames||song.right.length!==frames)
    throw Error('Choose sources from the same comparison with equal sample clocks.');
}
function slice(song,{start,frames}){
  const end=start+frames;
  return {rate:song.rate,left:song.left.subarray(start,end),right:song.right.subarray(start,end)};
}

// A pin deliberately holds only one copy of a single master passage.
// It survives a subsequent master render, but never a change of input.
export function pinMaster(master,cue){
  const clip=slice(master,cue);
  if(cue.frames>8*master.rate||clip.left.length!==cue.frames||clip.right.length!==cue.frames)
    throw Error('Choose a passage in this master.');
  return {cue,clip:{rate:master.rate,left:clip.left.slice(),right:clip.right.slice()}};
}

export function sources(pair,results,master,pin){
  const mix=pair.songs[0],{rate}=mix,length=mix.left.length;
  const windows=new Map();
  const add=cue=>{
    if(!Number.isInteger(cue.start)||cue.start<0||!Number.isInteger(cue.frames)||
       cue.frames>8*rate||cue.start+cue.frames>length)throw Error('Invalid audition window.');
    if(cue.frames>=Math.ceil(.4*rate))windows.set(key(cue),cue);
  };
  if(pin)add(pin.cue);
  for(const cue of results?.cues??[])add(cue);
  if(master||pin){
    for(const {at,duration} of pair.profiles[0]){
      const end=Math.min(length,Math.round((at+duration)*rate));
      for(let start=Math.round(at*rate);start<end;start+=8*rate)
        add({start,frames:Math.min(end-start,8*rate)});
    }
    if(!windows.size)add({start:0,frames:Math.min(length,8*rate)});
  }
  const items=[{id:'mix',name:'Original mix',clip:cue=>slice(mix,cue)}];
  if(master){
    validate(master,rate,length);
    items.push({id:'master',name:'Rendered master',clip:cue=>slice(master,cue)});
  }
  if(pin)items.push({id:'pin',name:'Pinned master',clip:cue=>key(cue)===key(pin.cue)?pin.clip:null});
  // Use proposal order rather than rank. The test never displays the
  // Judgement score and no preference is preselected.
  for(const row of [...(results?.rows??[])].sort((a,b)=>a.index-b.index)){
    const clips=new Map(results.cues.map((cue,i)=>[key(cue),row.clips[i]]));
    items.push({id:'pass-'+row.index,name:row.agent+' · '+row.name,clip:cue=>clips.get(key(cue))});
  }
  const find=id=>items.find(item=>item.id===id);
  function common(first,second){
    if(first===second||!find(first)||!find(second))return [];
    return [...windows.values()].filter(cue=>find(first).clip(cue)&&find(second).clip(cue))
      .sort((a,b)=>a.start-b.start);
  }
  function select(first,second,position){
    const cue=common(first,second).find(c=>key(c)===position);
    if(!cue)throw Error('Choose two different sources with a shared passage.');
    const pair=[find(first),find(second)],clips=pair.map(item=>item.clip(cue));
    for(const song of clips)validate(song,rate,cue.frames);
    return {clips,names:pair.map(item=>item.name),cue,rate};
  }
  return {items,common,select,rate,key};
}
