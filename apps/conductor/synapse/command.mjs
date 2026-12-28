import {Timeline,limit} from './model.mjs';

export const jobs=new Map([
  ['load','Workload profile'],['flow','Dependency audit'],['errors','Error review'],['review','Review a report']
]);
const names=['Conductor','Scout','Architect','Builder','Verifier','Scribe'];

// Local cooperative workers share an immutable input trace. A task owns its
// cursor and accumulator, so migration does not repeat completed work.
export class Command {
  log=new Timeline();
  workers=new Map();
  reports=[];
  serial=0;
  at=0;
  constructor(source,engine){
    if(!source.rows.length)throw Error('Open a trace with events first');
    this.source=source;
    this.engine=engine;
    for(const name of names){
      const worker={name,paused:false,task:null};
      this.workers.set(name,worker);
      this.emit(worker,'spawn','Local worker ready',name===names[0]?{}:{parent:names[0]});
    }
  }
  emit(w,type,summary,extra={}){
    this.log.add({agent:w.name,at:this.at,type,summary,...extra});
  }
  worker(id){
    const w=this.workers.get(id);
    if(!w)throw Error('Select a local agent');
    return w;
  }
  dependents(task){
    return [...this.workers.values()].filter(w=>w.task?.after===task);
  }
  available(id){
    const w=this.worker(id);
    if(w.task||w.paused)throw Error('Choose an idle, unpaused agent');
    return w;
  }
  assign(id,kind,after){
    const w=this.available(id);
    if(!jobs.has(kind))throw Error('Unknown report');
    const prerequisite=kind==='review'?this.worker(after).task:null;
    if(kind==='review'&&!prerequisite)throw Error('Choose an agent with unfinished work');
    const task={id:++this.serial,kind,after:prerequisite,cursor:0,boost:false,
      data:new Map(),total:this.source.rows.length};
    w.task=task;
    if(prerequisite)this.emit(w,'wait','Review #'+prerequisite.id+' when ready',{target:after});
    else this.emit(w,'tool','Start #'+task.id+' · '+jobs.get(kind));
  }
  pause(id,on){
    const w=this.worker(id);
    if(w.paused===on)throw Error('Agent state changed');
    w.paused=on;
    const owner=w.task?.after&&[...this.workers.values()].find(x=>x.task===w.task.after);
    this.emit(w,owner?'wait':'think',on?'Agent paused':'Agent resumed',owner?{target:owner.name}:{});
  }
  redirect(id,to){
    const from=this.worker(id),dest=this.available(to),task=from.task;
    if(!task)throw Error('This task has finished');
    const deps=this.dependents(task);
    this.emit(from,'handoff','Redirect #'+task.id+' to '+to,{target:to});
    from.task=null;dest.task=task;
    if(task.after){
      const owner=[...this.workers.values()].find(x=>x.task===task.after);
      this.emit(dest,'wait','Continue waiting for #'+task.after.id,{target:owner.name});
    }else this.emit(dest,'tool','Continue #'+task.id+' at row '+task.cursor);
    for(const dep of deps)this.emit(dep,'wait','Follow #'+task.id,{target:to});
  }
  analyse(){
    const nodes=this.log.snapshot(this.at);
    return this.engine.analyse(nodes);
  }
  resolve(){
    const root=this.analyse().bottleneck;
    if(!root)throw Error('No dependency to resolve');
    const w=this.worker(root.agent);
    if(w.paused)this.pause(w.name,false);
    w.task.boost=true;
    this.emit(w,'tool','Priority processing #'+w.task.id+' · releases '+root.impact);
    return w.name;
  }
  process(task,i){
    const row=this.source.rows[i],data=task.data;
    const add=(name,n=1)=>data.set(name,(data.get(name)??0)+n);
    switch(task.kind){
      case 'load': add(row.agent);break;
      case 'errors': if(row.type==='error')add(row.agent);break;
      case 'flow': {
        const next=this.source.rows[i+1];
        if(!next||next.at===row.at)break;
        const nodes=this.source.snapshot(row.at);
        this.engine.analyse(nodes);
        for(const n of nodes)if(n.impact)add(n.agent,n.impact*(next.at-row.at));
        break;
      }
      case 'review':{
        const [agent,value]=task.input.entries[i];
        if(value>0)add(agent,value);
        break;
      }
    }
  }
  finish(w){
    const task=w.task;
    const entries=[...task.data].sort((a,b)=>b[1]-a[1]);
    const units={load:'events',flow:'dependent-ms',errors:'errors'};
    const report={id:task.id,worker:w.name,kind:task.kind,rows:task.total,
      units:task.input?.units??units[task.kind],entries};
    if(task.input){
      report.reviewOf=task.input.id;
      report.total=entries.reduce((sum,[,n])=>sum+n,0);
      report.leader=entries[0]?.[0]??null;
    }
    this.reports.push(report);
    this.emit(w,'result','#'+task.id+' · '+(entries.length?entries[0][0]+' leads · '+entries[0][1]+' '+report.units:'No matches'));
    for(const dep of this.dependents(task)){
      dep.task.input=report;dep.task.after=null;dep.task.total=entries.length;
      this.emit(w,'handoff','Deliver #'+task.id,{target:dep.name});
    }
    w.task=null;
  }
  tick(ms){
    this.at+=ms;
    if(this.at>86400000||this.log.rows.length>=limit-64)throw Error('Session limit reached. Export the log or reports from Command.');
    for(const w of this.workers.values()){
      const t=w.task;
      if(w.paused||!t||t.after)continue;
      const end=Math.min(t.total,t.cursor+Math.ceil(t.total/80)*(t.boost?12:1));
      for(;t.cursor<end;t.cursor++)this.process(t,t.cursor);
      if(t.cursor===t.total)this.finish(w);
      else if(t.cursor% (Math.ceil(t.total/80)*8)===0)
        this.emit(w,'think','#'+t.id+' · '+t.cursor+' / '+t.total);
    }
  }
}
