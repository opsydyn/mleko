import {Laboratory,measured} from '../laboratory/session.mjs';
import {recipe,validate,report} from './summary.mjs';
export {Knowledge} from '../laboratory/session.mjs';

export class Instruments extends Laboratory {
  proposalPrompt(task){
    const base=super.proposalPrompt(task);
    const p=this.policy.memory;
    return p.instruments.taffeta&&p.reasoning.experiments?
      base+'\nAnother experiment option is to request local audio measurements. Set kind to experiment and body to exactly "taffeta audio". A human chooses the file. Never claim readings before a human supplies them.':base;
  }
  validExperiment(body){
    return body===recipe?this.policy.memory.instruments.taffeta:super.validExperiment(body);
  }
  command(cmd){
    const test=this.pendingTest;
    if(!['beginAudio','finishAudio'].includes(cmd.action)&&!(test?.audio&&cmd.action==='publish'))
      return super.command(cmd);
    if(cmd.revision!==this.revision||['Running','Paused'].includes(this.state))throw Error('Stale review');
    const policy=this.policy?.memory??this.compile(cmd.score,this.agents.length).memory;
    const {instruments:limits}=policy;
    const notes=this.library.list();
    const plan=notes.find(n=>n.id===cmd.id&&n.kind==='experiment'&&n.body===recipe);
    if(!plan||!policy.reasoning.experiments||!limits.taffeta)throw Error('Audio disabled');
    if(cmd.action==='beginAudio'){
      if(test||cmd.confirm!==true||cmd.recipe!==recipe||this.runs>=policy.laboratory.runs||
          !Number.isSafeInteger(cmd.size)||cmd.size<12||cmd.size>limits.megabytes*1000000)
        throw Error('Review file and budget');
      this.expires=Math.min(plan.expires,notes.find(n=>n.id===plan.target)?.expires??Infinity);
      this.pendingTest={audio:true,id:plan.id};
      this.audioLimits=limits;
      this.runs++;
    }else{
      if(!test?.audio||test.id!==plan.id)throw Error('Missing scan');
      if(cmd.action==='finishAudio'){
        if(test.summary)throw Error('Already scanned');
        test.summary=validate(cmd.summary,this.audioLimits);
      }else{
        const s=validate(test.summary,limits);
        const standalone=cmd.kind==='conclusion';
        if(!standalone&&(!plan.target||!['support','challenge'].includes(cmd.kind)))
          throw Error('Missing conclusion');
        const body=report(s);
        // Only the explicitly shareable standalone summary can enter future prompts.
        const share=standalone&&cmd.share===true;
        this.library.save({kind:cmd.kind,target:standalone?null:plan.target,share,
          ...(standalone?{}:{[measured]:recipe+' '+s.hash}),
          title:'Taffeta · '+(s.frames/s.rate).toFixed(2)+' s · '+s.rate+' Hz',
          body:share?body.split('\nFile SHA-256')[0]:body},'Taffeta · browser measurement',policy);
        this.pendingTest=null;
      }
    }
    this.revision++;
  }
}
