import {decodeSpectrum} from '../spectrum/policy.mjs';
import {decodeContext} from '../context/kernel.mjs';

export async function compiler(binary,autonomous=false,memory=false,cognition=false,reasoning=false,laboratory=false,instruments=false,reference=false,alignment=false,translation=false,correction=false,mastering=false,adaptive=false,precision=false,studio=false,judgement=false,blindfold=false,taste=false,context=false,discern=false,spectrum=false){
  const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
  w.__wasm_call_ctors?.();
  const alloc=n=>w.blood_alloc(n,16)>>>0;
  const src=alloc(16384),plan=alloc(265*4),msg=alloc(256);
  const decoder=new TextDecoder();
  const parse=spectrum?w.mleko_spectrum_compile:discern?w.mleko_discern_compile:context?w.mleko_context_compile:taste?w.mleko_taste_compile:blindfold?w.mleko_blindfold_compile:judgement?w.mleko_judgement_compile:precision?w.mleko_precision_compile:adaptive?w.mleko_adaptive_compile:mastering?w.mleko_mastering_compile:correction?w.mleko_correction_compile:translation?w.mleko_translation_compile:alignment?w.mleko_alignment_compile:reference?w.mleko_reference_compile:instruments?w.mleko_instruments_compile:laboratory?w.mleko_laboratory_compile:reasoning?w.mleko_reasoning_compile:cognition?w.mleko_cognition_compile:memory?w.mleko_memory_compile:autonomous?w.mleko_autonomy_compile:w.mleko_ensemble_compile;
  const run=(source,slots,parser=parse)=>{
    if(typeof source!=='string')throw Error('Missing score');
    const bytes=new TextEncoder().encode(source);
    if(bytes.length>16384)throw Error('Score exceeds 16 KiB');
    new Uint8Array(w.memory.buffer,src,bytes.length).set(bytes);
    const rc=parser(src,bytes.length,plan,265,msg,256);
    if(rc){
      const error=new Uint8Array(w.memory.buffer,msg,256);
      const line=decoder.decode(bytes.slice(0,rc-1)).split('\n').length;
      throw Error('Line '+line+' · '+decoder.decode(error.subarray(0,error.indexOf(0))));
    }
    const data=new Uint32Array(w.memory.buffer,plan,265),tasks=[];
    const automation=()=>({fade:data[53],intro:data[54],buildup:data[55],drop:data[56],breakdown:data[57],verse:data[58],chorus:data[59],cue:data[60]});
    if(adaptive&&parser===w.mleko_envelope_compile)return automation();
    if(precision&&(parser===w.mleko_curve_compile||parser===w.mleko_studio_curve_compile)){
      const lane=base=>Array.from({length:data[base]},(_,i)=>[data[base+1+2*i],data[base+2+2*i]]);
      const c={phrase:data[0],eq:lane(1),dynamics:lane(34),width:lane(67)};
      if(studio)for(const [i,key] of ['hz','gain','threshold','ratio','spread'].entries()){
        const points=lane(100+i*33);
        if(points.length)(c.direct??={})[key]=points.map(([t,v])=>[t,(v-10000)/100]);
      }
      return c;
    }
    if(autonomous){
      const plan=decodePolicy(data,slots);
      if(memory)plan.memory={days:data[17],capacity:data[18],approved:!!data[19],recall:data[20]};
      if(cognition)plan.memory.cognition={semantic:!!data[21],similarity:data[22],block:!!data[23],confidence:data[24],proposals:data[25]};
      if(reasoning)plan.memory.reasoning={questions:!!data[26],challenges:!!data[27],experiments:!!data[28],evidence:data[29],hold:!!data[30]};
      if(laboratory)plan.memory.laboratory={stereo:!!data[31],runs:data[32],frames:data[33]};
      if(instruments)plan.memory.instruments={taffeta:!!data[34],seconds:data[35],megabytes:data[36]};
      if(reference)plan.memory.reference={permit:!!data[37],relative:!!data[38],window:data[39],matched:!!data[40]};
      if(alignment)plan.memory.phrases={beats:data[41],similarity:data[42],flexible:!!data[43]};
      if(translation)plan.memory.translation={locked:!!data[44],band:['full','low','mid','high'][data[45]],mono:!!data[46]};
      if(correction)plan.memory.correction={eq:data[47],ratio:data[48],width:data[49]};
      if(mastering)plan.memory.mastering={stages:data[50],headroom:data[51],wav:!!data[52]};
      if(adaptive)plan.memory.automation=automation();
      if(precision)plan.memory.precision={points:data[61]};
      if(judgement)plan.memory.judgement={renders:data[62],spectrum:data[63],dynamics:data[64],
        stereo:data[65],loudness:data[66],transitions:data[67]};
      if(blindfold)plan.memory.blindfold={trials:data[68],listen:data[69],fade:data[70],confidence:data[71]};
      if(taste)plan.memory.taste={consent:data[77]===1?'explicit':'off',retain:data[72],minimum:data[73],confidence:data[74],agreement:data[75],influence:data[76]};
      if(context)plan.memory.context=decodeContext(data);
      if(discern)plan.memory.discern={eq:data[81],ratio:data[82],width:data[83]};
      if(spectrum)plan.memory.spectrum=decodeSpectrum(data);
      return plan;
    }
    for(let i=0;i<data[0];i++){
      const [kind,primary,fallback,a,b,...flags]=data.slice(2+13*i,15+13*i);
      const role=['Draft','Review','Final'][kind];
      const instruction=decoder.decode(bytes.subarray(a,b)).trim();
      const routes=[primary,fallback].filter(Boolean);
      if(!instruction||routes.some(x=>x>slots))throw Error('Check assignment and agent slots on task '+(i+1));
      const deps=tasks.filter((_,j)=>flags[j]).map(t=>t.id);
      if(role==='Review'){
        if(!deps.some(id=>tasks[id-1].role==='Draft'))throw Error('Review must inspect a Draft');
        if(deps.some(id=>tasks[id-1].routes.some(s=>routes.includes(s))))
          throw Error('Review must use a separate agent from its inputs and their fallbacks');
      }
      tasks.push({id:i+1,role,instruction,routes,deps,impact:0});
    }
    const final=tasks.at(-1);
    if(!final.deps.some(id=>tasks[id-1].role==='Review'))throw Error('Final must consume a Review');
    // Count each downstream task once even if multiple paths converge.
    for(const t of tasks){
      const ancestors=new Set(t.deps);
      for(const id of ancestors){
        const parent=tasks[id-1];parent.impact++;
        for(const dep of parent.deps)ancestors.add(dep);
      }
    }
    if(tasks.slice(0,-1).some(t=>!t.impact))throw Error('All work must lead to Final');
    return {tasks,seconds:data[1],budget:tasks.reduce((n,t)=>n+t.routes.length,0)};
  };
  if(adaptive)run.envelope=source=>run(source,0,w.mleko_envelope_compile);
  if(precision)run.curve=source=>run(source,0,studio?w.mleko_studio_curve_compile:w.mleko_curve_compile);
  return run;
}

function decodePolicy(data,slots){
  const [credits,budget,iterations,seconds,team]=data;
  const roles=['','Plan','Draft','Review','Final'];
  const tasks=[];
  for(let i=0;i<6;i++){
    const role=roles[data[5+2*i]],cost=data[6+2*i];
    if(!role)continue;
    if(i>=slots)throw Error('Missing configured agent for slot '+(i+1));
    tasks.push({id:tasks.length+1,role,cost,routes:[i+1],deps:[],instruction:role+' permission · '+cost+' credits per attempt'});
  }
  const by=role=>tasks.filter(t=>t.role===role);
  const minimum=by('Plan')[0].cost+Math.min(...by('Draft').map(t=>t.cost))+by('Review')[0].cost+by('Final')[0].cost;
  if(credits<minimum)throw Error('Need at least '+minimum+' credits for one full round');
  return {credits,budget,iterations,seconds,team:!!team,tasks};
}
