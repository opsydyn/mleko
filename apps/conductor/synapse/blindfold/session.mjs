import {Judgement} from '../judgement/session.mjs';

// Authorize a fixed-length test. Random labels, answers, source choices
// and results stay in the browser. Abandoning a test never refunds it.
export class Blindfold extends Judgement {
  command(cmd){
    if(cmd.action!=='blindfold')return super.command(cmd);
    if(cmd.revision!==this.revision||cmd.confirm!==true||this.pendingTest||
       ['Running','Paused'].includes(this.state))throw Error('Approve a test while the team is idle.');
    const p=this.policy?.memory??this.compile(cmd.score,this.agents.length).memory;
    if(!p.reasoning.experiments||!p.reference.permit||!p.instruments.taffeta||
       this.runs>=p.laboratory.runs||cmd.trials!==p.blindfold.trials)
      throw Error('Check Blindfold permissions and laboratory allowance.');
    this.runs++;
    this.revision++;
  }
}
