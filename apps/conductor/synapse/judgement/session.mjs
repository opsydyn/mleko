import {Correction} from '../correction/server.mjs';

// The browser never posts PCM, a take ID, a gesture or a filename. A batch
// consumes one Laboratory run even if the listener cancels partway through.
export class Judgement extends Correction {
  command(cmd){
    if(cmd.action!=='judge')return super.command(cmd);
    if(cmd.confirm!==true||cmd.revision!==this.revision||this.pendingTest||
       this.state==='Running'||this.state==='Paused')throw Error('Approve the current batch while idle.');
    const p=this.policy?.memory??this.compile(cmd.score,this.agents.length).memory;
    if(!p.reference.permit||!p.instruments.taffeta||!p.reasoning.experiments||
       this.runs>=p.laboratory.runs||!Number.isInteger(cmd.renders)||
       cmd.renders<2||cmd.renders>p.judgement.renders)throw Error('Check Judgement limits.');
    this.runs++;
    this.revision++;
  }
}
