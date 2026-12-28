import {Timeline} from '../model.mjs';
import {phases} from './providers.mjs';

export function validateAdapters(adapters){
  if(!Array.isArray(adapters)||!adapters.length||adapters.length>6)throw Error('Configure one to six agents');
  const names=new Set();
  for(const a of adapters){
    if(typeof a.name!=='string'||!/^[-a-zA-Z0-9_]{1,16}$/.test(a.name)||names.has(a.name)||
       typeof a.step!=='function'||typeof a.label!=='string')throw Error('Invalid or duplicate agent');
    names.add(a.name);
  }
}

export class Relay {
  workers=new Map();
  trace=new Timeline();
  serial=0;
  start=performance.now();
  constructor(adapters,timeout=120000){
    validateAdapters(adapters);
    this.timeout=timeout;
    for(const a of adapters){
      const parent=this.workers.keys().next().value;
      const w={name:a.name,adapter:a,revision:0,task:null,state:'Idle',progress:0};
      this.workers.set(a.name,w);
      this.trace.add({at:0,agent:a.name,parent,type:'spawn',summary:'Registered'});
    }
  }
  event(w,type,text,target){
    // Public events contain only locally generated labels.
    const at=Math.min(86400000,Math.floor(performance.now()-this.start));
    this.trace.add({at,agent:w.name,type,summary:'#'+w.task.id+' · '+text,target});
  }
  snapshot(from=0){
    return {rows:this.trace.rows.slice(from),workers:[...this.workers.values()].map(w=>({
      name:w.name,label:w.adapter.label,state:w.state,revision:w.revision,
      id:w.task?.id,phase:w.task?.outputs.length,progress:w.progress,
      result:w.state==='Done'?w.task.outputs[2]:undefined
    }))};
  }
  command({action,agent,revision,prompt,target,targetRevision}){
    const w=this.workers.get(agent);
    if(!w||revision!==w.revision)throw Error('Stale agent selection');
    if(this.trace.rows.length>19500)throw Error('Session full');
    const valid=(...states)=>{if(!states.includes(w.state))throw Error('Command unavailable')};
    switch(action){
      case 'assign':
        valid('Idle');
        if(typeof prompt!=='string'||!prompt.trim()||prompt.length>8000)throw Error('Invalid assignment');
        w.task={id:++this.serial,prompt,outputs:[]};
        this.event(w,'tool','Assigned');
        this.run(w);
        break;
      case 'pause':
        valid('Running');
        w.state='Pausing';w.revision++;
        this.event(w,'think','Pause requested');
        break;
      case 'resume':
        valid('Paused','Failed');
        this.run(w);
        break;
      case 'redirect':{
        valid('Running','Pausing','Paused','Failed');
        const dest=this.workers.get(target);
        if(!dest||dest.state!=='Idle'||dest.revision!==targetRevision)throw Error('Destination unavailable');
        this.event(w,'handoff','Redirected',dest.name);
        dest.task=w.task;
        this.clear(w);
        this.run(dest);
        break;
      }
      case 'cancel':
        valid('Running','Pausing','Paused','Failed');
        this.event(w,'error','Cancelled');
        this.clear(w);
        break;
      case 'release':
        valid('Done');
        this.event(w,'result','Released');
        this.clear(w);
        break;
      default:throw Error('Unknown command');
    }
  }
  clear(w){
    const controller=w.controller;
    w.controller=null;w.task=null;w.progress=0;w.state='Idle';w.revision++;
    controller?.abort();
  }
  async run(w){
    const task=w.task,step=task.outputs.length;
    const controller=new AbortController();
    const {signal}=controller;
    w.controller=controller;w.state='Running';w.revision++;w.progress=step/3;
    this.event(w,'tool',phases[step]+' started');
    const timer=setTimeout(()=>controller.abort(),this.timeout);
    const aborted=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('Interrupted')),{once:true}));
    try{
      const progress=fraction=>{
        if(w.controller!==controller||signal.aborted||!Number.isFinite(fraction)||fraction<0||fraction>1)return;
        w.progress=Math.max(w.progress,(step+fraction)/3);
      };
      const result=await Promise.race([aborted,w.adapter.step({id:task.id,phase:phases[step],prompt:task.prompt,
        outputs:[...task.outputs],signal,progress})]);
      if(w.controller!==controller)return;
      if(signal.aborted||typeof result!=='string'||!result.trim()||result.length>64000)throw Error('Invalid output');
      task.outputs.push(result);
      w.controller=null;w.progress=task.outputs.length/3;w.revision++;
      this.event(w,'result',phases[step]+' ready');
      if(task.outputs.length===3)w.state='Done';
      else if(w.state==='Pausing'){w.state='Paused';this.event(w,'think','Paused')}
      else this.run(w);
    }catch{
      if(w.controller!==controller)return;
      w.controller=null;w.state='Failed';w.revision++;w.progress=step/3;
      this.event(w,'error',phases[step]+' failed');
    }finally{clearTimeout(timer)}
  }
}
