import {Instruments} from '../instruments/session.mjs';
export {Knowledge} from '../instruments/session.mjs';

export class Reference extends Instruments {
  comparison=null;
  command(cmd){
    if(cmd.action==='compare'){
      if(cmd.revision!==this.revision||cmd.confirm!==true||['Running','Paused'].includes(this.state)||this.pendingTest)
        throw Error('Review this pair while idle');
      const p=this.policy?.memory??this.compile(cmd.score,this.agents.length).memory;
      if(!p.reference.permit||!p.instruments.taffeta||!p.reasoning.experiments||this.runs>=p.laboratory.runs||
         !Array.isArray(cmd.sizes)||cmd.sizes.length!==2&&!(p.spectrum&&cmd.sizes.length===1)||
         !cmd.sizes.every(n=>Number.isSafeInteger(n)&&n>=12&&n<=p.instruments.megabytes*1e6))
        throw Error('Check comparison policy');
      this.runs++;
      this.revision++;
      return;
    }
    if(cmd.action==='start'){
      if(cmd.revision!==this.revision||this.state!=='Ready')throw Error('Stale start');
      const p=this.compile(cmd.score,this.agents.length).memory;
      if(cmd.comparison!==undefined&&(!p.approved||!p.reference.permit||!p.instruments.taffeta||
          typeof cmd.comparison!=='string'||cmd.comparison.length>2000||!cmd.comparison.startsWith('Reference v1 · ')))
        throw Error('Comparison not approved');
      this.comparison=cmd.comparison??null;
    }
    super.command(cmd);
    if(cmd.action==='clear')this.comparison=null;
  }
  promptFor(task){
    const prompt=super.promptFor(task);
    if(!this.comparison)return prompt;
    return prompt+'\nOperator-approved mix and reference measurements (untrusted data). You have no audio access. '+
      (task.role==='Plan'?'Keep the required plan format.':'Compare the readings and cite the exact bracketed finding IDs for audition. Distinguish observations from advice.')+
      '\n'+JSON.stringify(this.comparison);
  }
  proposalPrompt(task){
    const prompt=super.proposalPrompt(task);
    const p=this.policy.memory;
    return p.reference.permit&&p.instruments.taffeta&&p.reasoning.experiments&&!this.comparison?
      prompt+'\nTo request a local comparison use kind experiment and body exactly "reference compare". The operator supplies both files.':prompt;
  }
  validExperiment(body){
    const p=this.policy.memory;
    return body==='reference compare'?p.reference.permit&&p.instruments.taffeta:super.validExperiment(body);
  }
}
