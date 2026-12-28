// Sparse concept vectors, expanded with the current library's co-occurrences.
// Everything here also runs in the browser. No remote embedding service.
const concepts=new Map();
for(const group of [
  'bass subbass lows bottom', 'treble highs brilliance', 'vocals vocal voice singing',
  'level volume loudness amplitude gain', 'stereo width spread soundstage',
  'mono monophonic', 'kick bassdrum', 'drums percussion drum', 'rhythm groove pulse beat',
  'tempo bpm pace', 'echo delay echoes', 'reverb ambience reverberation',
  'mix mixdown balance', 'phase polarity', 'clipping overload distortion',
  'headroom margin', 'silence mute muting', 'compression compressor', 'transient attack',
  'audio sonic sound', 'song track tune recording', 'visuals graphics visual imagery',
  'latency lag latencyms', 'memory ram storage', 'processor cpu', 'speed performance throughput',
  'slow sluggish', 'save persist store retain', 'remove delete erase forget',
  'security protection safety', 'private confidential sensitive', 'offline local',
  'failure crash error fault', 'repair resolve fix', 'verify test check validate',
  'budget cost price expense', 'fast quick rapid', 'deadline due cutoff',
  'automobile car vehicle', 'job task assignment', 'team group crew', 'client customer user',
  'ship release launch deploy', 'restrict limit cap maximum', 'minimum floor',
  'increase raise boost widen expand higher louder faster', 'decrease lower reduce cut narrow quieter slower',
  'enable activate allow enabled allowed permit on', 'disable deactivate forbid disabled forbidden prohibit off',
  'always must require mandatory required', 'never avoid prevent', 'keep maintain preserve'
]){
  const words=group.split(' ');
  for(const w of words)concepts.set(w,words[0]);
}
const stop=new Set('a an and the or of to in with at from is are was were should can this that it for use how what when where by be as do does during than'.split(' '));
const tokenize=s=>s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
function words(s,semantic){
  const text=semantic?s.replace(/low[- ](?:end|frequenc(?:y|ies))/gi,'bass')
    .replace(/high[- ](?:end|frequenc(?:y|ies))/gi,'treble')
    .replace(/response time/gi,'latency').replace(/single[- ]channel/gi,'mono')
    .replace(/bass drum/gi,'kick').replace(/beats per minute/gi,'tempo'):s;
  return tokenize(text).filter(w=>!stop.has(w)).map(w=>semantic?concepts.get(w)??w:w);
}
const unique=(s,semantic=true)=>new Set(words(s,semantic));
function magnitude(v){
  let sum=0;
  for(const x of v.values())sum+=x*x;
  return Math.sqrt(sum)||1;
}
function cosine(a,b){
  let dot=0;
  for(const [k,v] of a)dot+=v*(b.get(k)??0);
  return dot/(magnitude(a)*magnitude(b));
}
export function indexNotes(notes,policy){
  const {semantic,similarity}=policy;
  const vectors=new Map(),contexts=new Map();
  for(const n of notes){
    const terms=unique(n.title+' '+n.body,semantic);
    vectors.set(n.id,terms);
    if(!semantic)continue;
    const window=[...terms].slice(0,48);
    for(const w of window){
      if(!contexts.has(w))contexts.set(w,new Map());
      const near=contexts.get(w);
      for(const x of window)if(w!==x)near.set(x,(near.get(x)??0)+1);
    }
  }
  function vector(terms){
    const v=new Map([...terms].map(w=>[w,1]));
    if(semantic)for(const w of terms){
      const near=contexts.get(w);
      if(!near)continue;
      const norm=magnitude(near);
      for(const [x,count] of near)if(!terms.has(x))v.set(x,(v.get(x)??0)+.32*count/norm);
    }
    return v;
  }
  const encoded=new Map([...vectors].map(([id,t])=>[id,vector(t)]));
  const match=(v,n)=>{
    const score=Math.round(100*cosine(v,encoded.get(n.id)));
    return score>=similarity?score:0;
  };
  return {
    query(text){
      const q=vector(unique(text,semantic));
      return n=>match(q,n);
    },
    related:(a,b)=>match(encoded.get(a.id),b)
  };
}

const opposite=[['increase','decrease'],['enable','disable'],['always','never'],['mono','stereo']];
const modifiers=new Set([...opposite.flat(),'not','no','keep','set','never']);
function claim(text){
  const all=unique(text.replace(/n['’]t\b/gi,' not'));
  const values=new Map();
  for(const [,value,unit] of text.toLowerCase().matchAll(/([+-]?\d+(?:\.\d+)?)\s*(khz|hz|dbfs|db|lufs|bpm|ms|seconds?|s|%|fps)(?![a-z])/g)){
    const key=unit==='khz'?'hz':/^(seconds?|s)$/.test(unit)?'ms':unit;
    const normalized=Number(value)*(key===unit?1:1000);
    values.set(key,values.has(key)?null:normalized);
  }
  const topic=new Set([...all].filter(x=>!modifiers.has(x)&&!/^\d+$/.test(x)&&
    !/^(khz|hz|dbfs|db|lufs|tempo|ms|seconds?|s|fps)$/.test(x)));
  if(all.has('tempo'))topic.add('tempo');
  return {all,topic,values,negative:all.has('not')||all.has('no')||all.has('never')};
}
function difference(a,b){
  const same=[...a.topic].filter(x=>b.topic.has(x));
  if(!same.length||same.length/Math.max(a.topic.size,b.topic.size)<.5)return;
  for(const [unit,v] of a.values){
    const other=b.values.get(unit);
    if(v!=null&&other!=null&&v!==other)return 'Different targets · '+v+' vs '+other+' '+unit;
  }
  for(const [x,y] of opposite){
    if((a.all.has(x)&&b.all.has(y)||b.all.has(x)&&a.all.has(y))&&
       (a.negative===b.negative||y==='never'))return 'Opposing guidance · '+x+' / '+y;
  }
  if(a.negative!==b.negative)return 'Possible negation · '+same.join(', ');
}
const sentences=body=>body.split(/(?:[.!?](?=\s)|[\n;])/).filter(s=>s.trim()).slice(0,20).map(claim);
export function assess(note,others){
  const own=sentences(note.body),conflicts=[],sources=new Set();
  for(const n of others){
    if(n.id===note.id&&note.id)continue;
    // Two measurements can describe different files. A change in measured
    // peak or crest is not a disagreement about a recommended target.
    if(note.origin==='Taffeta · browser measurement'&&n.origin===note.origin)continue;
    if(['question','experiment'].includes(n.kind)||['question','experiment'].includes(note.kind))continue;
    const other=sentences(n.body);
    let reason;
    for(const a of own){
      for(const b of other)if((reason=difference(a,b)))break;
      if(reason)break;
    }
    if(reason)conflicts.push({id:n.id,title:n.title,body:n.body,reason});
    else if(n.origin!==note.origin&&cosine(new Map([...unique(note.body)].map(w=>[w,1])),
      new Map([...unique(n.body)].map(w=>[w,1])))>=.85)sources.add(n.origin);
  }
  const base=note.proposal?45:70;
  const evidence=note.grounded?15:0;
  const support=Math.min(15,sources.size*5);
  const penalty=Math.min(45,conflicts.length*25);
  return {confidence:base+evidence+support-penalty,conflicts,
    breakdown:'Base '+base+' · source quote +'+evidence+' · similar sources +'+support+' · conflicts −'+penalty};
}
