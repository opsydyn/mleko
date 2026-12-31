import {parameters} from '../precision/curves.mjs';
import {assign,flatten,groups,picks} from '../countertake/plan.mjs';
import {ratings} from '../countertake/agents.mjs';

const processors=[
  {key:'spectrum',controls:groups.eq,agent:'Tone',name:'Lighter EQ',detail:'Favour smaller bell gain changes.'},
  {key:'dynamics',controls:groups.compressor,agent:'Dynamics',name:'Soft compression',detail:'Favour less estimated gain reduction.'},
  {key:'stereo',controls:groups.width,agent:'Image',name:'Native width',detail:'Favour width moves closer to the mix.'}
];
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const neutral={base,events:[]};

// Compare the actual compiled sample latches, including simultaneous moves.
// A redundant callback or a different threshold at unity ratio adds no option.
function equivalent(a,b){
  const x={...a.base},y={...b.base};
  let i=0,j=0,frame=0;
  while(frame<a.frames){
    while(a.events[i]?.frame===frame){const e=a.events[i++];x[e.key]=e.value}
    while(b.events[j]?.frame===frame){const e=b.events[j++];y[e.key]=e.value}
    if(x.spread!==y.spread||x.gain!==y.gain||x.ratio!==y.ratio||
      (x.gain&&x.hz!==y.hz)||(x.ratio!==1&&x.threshold!==y.threshold))return false;
    frame=Math.min(a.events[i]?.frame??a.frames,b.events[j]?.frame??a.frames);
  }
  return true;
}

// Time-weight settings rather than counting touches. Only the actual render
// determines the verdict. These estimates guide which alternatives to try.
function depth(cursor,{start,end,mix}){
  const {events,state}=cursor;
  const peak=mix?.peak>0?20*Math.log10(mix.peak):-6;
  let spectrum=0,dynamics=0,stereo=0,at=start;
  while(at<end){
    while(events[cursor.i]?.frame<=at){
      const e=events[cursor.i++];state[e.key]=e.value;
    }
    const next=Math.min(end,events[cursor.i]?.frame??end);
    const weight=(next-at)/(end-start);
    spectrum+=weight*Math.abs(state.gain);
    dynamics+=weight*Math.max(0,peak-state.threshold)*(1-1/state.ratio);
    stereo+=weight*Math.abs(state.spread-100);
    at=next;
  }
  return {spectrum,dynamics,stereo};
}
function best(rows,merit){
  return rows.reduce((a,b)=>merit(b)>merit(a)?b:a);
}
function profiles(plan,policy){
  const weights=processors.map(({key})=>policy[key]??1);
  if(!weights.some(Boolean))weights.fill(1);
  const cursors=plan.sources.map(({id,end,take},i)=>({
    source:id,number:i+1,end,i:0,events:take.events,state:{...take.base},
    total:0,spectrum:0,dynamics:0,stereo:0,depth:{spectrum:0,dynamics:0,stereo:0}
  }));
  const rows=plan.spans.map((span,i)=>{
    const choices=plan.suggestions[i];
    return cursors.filter(c=>c.end>=span.end).map(c=>{
      const source=c.source,amount=depth(c,span);
      let merit=0;
      // A solo source supplies both interacting controls. Rate the actual
      // pair together to capture the effect of the partner setting.
      for(const [j,{key,controls:[a,b]}] of processors.entries()){
        const paired=b?ratings(choices,{[b]:{source}},a):choices[a].scores;
        const score=paired.find(s=>s.source===source).score;
        c[key]+=score*(span.end-span.start);
        c.depth[key]+=amount[key]*(span.end-span.start);
        merit+=weights[j]*score;
      }
      c.total+=merit*(span.end-span.start);
      return {source,merit,amount,depth:c.depth};
    });
  });
  const full=cursors.filter(c=>c.end>=plan.segments.at(-1).end).sort((a,b)=>b.total-a.total);
  return {rows,full};
}

function alternatives(plan,weights){
  const {rows,full}=profiles(plan,weights);
  function route(keys,choose){
    const draft={...plan,segments:structuredClone(plan.segments)};
    for(const [i,row] of rows.entries())assign(draft,i,keys,choose(row,i));
    return draft.segments;
  }
  function* combinations(){
    // Keep each processor with a single performance over the whole track.
    const steady={...plan,segments:structuredClone(plan.segments)};
    for(const {key,controls} of processors){
      const {source}=best(full,c=>c[key]);
      for(let i=0;i<rows.length;i++)assign(steady,i,controls,source);
    }
    yield {name:'Steady lanes',agent:'Continuity',detail:'Keep each processor with one take throughout.',segments:steady.segments};
    const specialists=[...processors].sort((a,b)=>weights[b.key]-weights[a.key]);
    for(const {key,controls,agent,name,detail} of specialists){
      // Break ties with whole-track depth so a neutral source can stay put.
      const segments=route(controls,row=>row.reduce((a,b)=>{
        const diff=b.amount[key]-a.amount[key]||b.depth[key]-a.depth[key];
        return diff<0?b:a;
      }).source);
      yield {name,agent,detail,segments};
    }
    yield {name:'Whole passages',agent:'Balance',detail:'Keep the five controls of each passage together.',
      segments:route(parameters,row=>best(row,r=>r.merit).source)};
    // A useful contrasting lane can come from a short take or from a pass
    // whose other controls would rank poorly together.
    for(const key of parameters){
      const segments=route([key],(_,i)=>{
        const lanes=plan.segments[i].lanes,current=lanes[key].source;
        const others=ratings(plan.suggestions[i],lanes,key).filter(r=>r.source!==current);
        return others.length?best(others,r=>r.score).source:current;
      });
      const labels={hz:'Frequency',gain:'Gain',threshold:'Threshold',ratio:'Ratio',spread:'Width'};
      yield {name:labels[key]+' alternate',agent:'Countertake',detail:'Try the next available source for '+labels[key].toLowerCase()+'.',segments};
    }
  }
  function* benchmarks(){
    for(const {source,number} of full){
      yield {name:'Pass '+number,agent:'Benchmark',detail:'One performance from the selected pool, without cuts.',
        segments:route(parameters,()=>source)};
    }
  }
  function* prefixes(){
    // A quieter early stop can be missed when several equivalent complete
    // takes outrank it. Return to the editor lanes after the last covered cut.
    for(const [i,{id,end}] of plan.sources.entries()){
      if(end>=plan.segments.at(-1).end||end<plan.segments[0].end)continue;
      const draft={...plan,segments:structuredClone(plan.segments)};
      for(let j=0;j<rows.length&&draft.segments[j].end<=end;j++)assign(draft,j,parameters,id);
      yield {name:'Opening '+(i+1),agent:'Punch',detail:'Use the short pass until its last covered passage.',
        segments:draft.segments};
    }
  }
  return {combinations:combinations(),benchmarks:benchmarks(),prefixes:prefixes()};
}

function sameRoutes(segments,other){
  return segments.every(({lanes},i)=>parameters.every(key=>{
    const a=lanes[key],b=other[i].lanes[key];
    return a.source===b.source&&a.fade===b.fade;
  }));
}

export function proposals(plan,policy,compile){
  const limits=policy?.judgement,limit=limits?.renders;
  if(!Number.isInteger(limit)||limit<2||limit>12)throw Error('Set judgement renders to 2–12.');
  const result=[];
  let moves=0,spare=null;
  function add(option,keep=false){
    const {segments,...description}=option;
    if(result.some(r=>sameRoutes(segments,r.plan.segments)))return;
    const sources=new Set();
    for(const {lanes} of segments)for(const k of parameters)sources.add(lanes[k].source);
    const solo=sources.size===1?[...sources][0]:null;
    // A specialist can accidentally land on a single pass. Leave those
    // to Benchmark, which orders them by duration-weighted paired scores.
    if(solo&&!keep&&option.agent!=='Benchmark')return;
    const trial={...plan,segments};
    let take;
    try{take=flatten(trial,compile)}
    catch(error){
      if(result.length&&error.message.includes('exceeds one million moves'))return;
      throw error;
    }
    // A two-million-move working set always fits any two legal scores.
    if(moves+take.events.length>2000000||result.some(r=>equivalent(r.take,take)))return;
    if(!keep&&equivalent(take,neutral)){
      // Keep an all-flat pass as a last resort. It still receives the
      // mastering trim, unlike the unprocessed baseline.
      spare??=option;return;
    }
    moves+=take.events.length;
    result.push({...description,plan:trial,take,solo});
  }
  add({name:'Current lanes',agent:'Editor',detail:'Your current sources, boundaries and joins.',
    segments:structuredClone(plan.segments)},true);
  add({name:'Agent picks',agent:'Countertake',detail:'Original beat, reference and continuity choices.',
    segments:picks(plan)},true);
  if(result.length<limit){
    const {combinations,benchmarks,prefixes}=alternatives(plan,limits);
    function fill(options,target){
      while(result.length<target&&moves<2000000){
        const next=options.next();
        if(next.done)break;
        add(next.value);
      }
    }
    // Leave room for the leading intact take after two or more combinations.
    fill(combinations,Math.max(2,limit-1));
    if(!result.some(row=>row.solo))fill(benchmarks,Math.min(limit,result.length+1));
    fill(combinations,limit);
    fill(benchmarks,limit);
    fill(prefixes,2);
  }
  if(result.length<2&&spare)add(spare,true);
  if(result.length<2)throw Error('Choose takes with different audible control moves to compare at least two proposals.');
  return result;
}
