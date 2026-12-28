import {Reasoning,Knowledge as Base} from '../reasoning/session.mjs';
import {parse,measure,report,example} from './stereo.mjs';

export const measured=Symbol('server measurement');
export class Knowledge extends Base {
  constructor(...args){
    super(...args);
    this.db.exec(`CREATE TABLE IF NOT EXISTS measurements (
      id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
      root TEXT NOT NULL, recipe TEXT NOT NULL, UNIQUE(root,recipe)
    ) STRICT`);
  }
  linkSaved(id,record,policy){
    super.linkSaved(id,record,policy);
    if(record[measured]){
      this.db.prepare('INSERT INTO measurements VALUES (?,?,?)').run(id,record.target,record[measured]);
    }
  }
}
export class Laboratory extends Reasoning {
  runs=0;
  pendingTest=null;
  proposalPrompt(task){
    const prompt=super.proposalPrompt(task);
    const {reasoning,laboratory}=this.policy.memory;
    if(!reasoning.experiments||!laboratory.stereo)return prompt;
    return prompt+'\nFor an experiment, set body to exactly this stereo test format: '+example+
      '. Use Hz 20–20000 divisible by 10, phase 1–180, steps 2–41, minimum 1–100. Each step costs 4800 frames. Limit '+laboratory.frames+' frames. A human decides whether to run it.';
  }
  validExperiment(body){return !!parse(body)}
  proposalFields(item,task){
    if(item.kind==='experiment'&&!this.validExperiment(item.body))return;
    return super.proposalFields(item,task);
  }
  snapshot(){
    if(this.pendingTest&&this.expires<=this.library.now())this.pendingTest=null;
    return {...super.snapshot(),lab:{used:this.runs,result:this.pendingTest}};
  }
  command(cmd){
    if(!['execute','publish','discard'].includes(cmd.action)){
      super.command(cmd);
      if(cmd.action==='clear'||cmd.action==='forget'&&this.pendingTest&&
        !this.library.list().some(n=>n.id===this.pendingTest.id))this.pendingTest=null;
      return;
    }
    if(cmd.revision!==this.revision||['Paused','Running'].includes(this.state))throw Error('Review when idle');
    const policy=this.policy?.memory??this.compile(cmd.score,this.agents.length).memory;
    const plan=this.library.list().find(n=>n.id===cmd.id&&n.kind==='experiment');
    if(!plan)throw Error('Unknown plan');
    if(cmd.action==='execute'){
      if(this.pendingTest||cmd.confirm!==true||cmd.recipe!==plan.body)throw Error('Confirm this exact plan');
      const result=measure(plan.body,policy,this.runs);
      this.runs++;
      const root=this.library.list().find(n=>n.id===plan.target);
      this.expires=Math.min(plan.expires,root?.expires??Infinity);
      this.pendingTest={id:plan.id,...result};
    }else{
      if(this.pendingTest?.id!==plan.id)throw Error('No matching measurement');
      if(cmd.action==='publish'){
        if(!plan.target||!['support','challenge'].includes(cmd.kind)||!policy.laboratory.stereo||
            !policy.reasoning.experiments||parse(plan.body).frames>policy.laboratory.frames)throw Error('Cannot publish');
        const result=this.pendingTest;
        this.library.save({[measured]:plan.body,kind:cmd.kind,target:plan.target,share:false,
          title:'Mono retention · '+result.worst+'%',body:report(plan.body,result)},'Laboratory · stereo v1',policy);
      }
      this.pendingTest=null;
    }
    this.revision++;
  }
}
