import {Memory} from '../memory/session.mjs';
import {Library} from '../memory/store.mjs';
import {assess} from './intelligence.mjs';

// Re-evaluate the current library at each provider boundary, even after
// approval. New contradictory records can invalidate a previous selection.
export class Knowledge extends Library {
  validateSave(note,policy,review){
    // Check against the same SQLite snapshot that receives the new record.
    const {conflicts}=assess(note,this.list());
    if(!conflicts.length)return;
    if(policy.cognition.block)throw Error('Conflicting discovery');
    if(review&&(!Array.isArray(review.acknowledge)||
        conflicts.some(n=>!review.acknowledge.includes(n.id))))throw Error('Review conflicts first');
  }
  recall(ids,policy){
    const result=super.recall(ids,policy);
    if(!ids.length)return result;
    const notes=this.list(),rules=policy.cognition;
    for(const id of ids){
      const note=notes.find(n=>n.id===id);
      if(!note)throw Error('Expired');
      const check=assess(note,notes);
      if(check.confidence<rules.confidence||rules.block&&check.conflicts.length)
        throw Error('Recall refused');
    }
    return result;
  }
}

const marker='\nDISCOVERY ';
export class Cognition extends Memory {
  proposals=[];
  snapshot(){
    return {...super.snapshot(),proposals:this.proposals};
  }
  allowed(t){
    const scope=this.policy.memory.cognition.proposals;
    return t.role!=='Plan'&&(scope===2||scope===1&&t.role==='Final');
  }
  promptFor(t){
    const prompt=super.promptFor(t);
    if(!this.allowed(t))return prompt;
    return prompt+this.proposalPrompt(t);
  }
  proposalFields(item){
    if(Object.keys(item).length===3)return {};
  }
  proposalPrompt(){
    return '\nOptional: if your deliverable contains a reusable discovery, append a single last line in exactly this form: DISCOVERY {"title":"Short title","body":"One reusable claim","quote":"Exact passage from your deliverable"} . Omit the trailing period. Never include secrets. This is a proposal for a human, not a command.';
  }
  acceptResult(t,value){
    if(t.role==='Plan')return value;
    const pos=value.indexOf(marker);
    if(pos<0)return value;
    const output=value.slice(0,pos).trimEnd();
    if(!output.trim())throw Error('Missing deliverable');
    if(!this.allowed(t))return output;
    let item;
    try{item=JSON.parse(value.slice(pos+marker.length))}catch{return output}
    const fields=item&&this.proposalFields(item,t);
    if(!fields||typeof item.title!=='string'||!item.title.trim()||
        item.title.length>64||typeof item.body!=='string'||!item.body.trim()||item.body.length>2000||
        typeof item.quote!=='string'||item.quote.trim().length<8||item.quote.length>500||
        !output.includes(item.quote))return output;
    this.proposals.push({...fields,id:t.id,proposal:true,grounded:true,title:item.title.trim(),body:item.body.trim(),
      quote:item.quote,origin:t.name+' · '+this.agents[t.slot-1].name});
    return output;
  }
  command(cmd){
    if(cmd.action==='approve'||cmd.action==='reject'){
      if(cmd.revision!==this.revision||!['Done','Failed','Cancelled'].includes(this.state))
        throw Error('Review after the run');
      const item=this.proposals.find(p=>p.id===cmd.id);
      if(!item)throw Error('Unknown proposal');
      if(cmd.action==='approve'){
        const policy=this.policy.memory;
        this.library.save({...item,share:cmd.share===true},item.origin+' · accepted',policy,{acknowledge:cmd.acknowledge});
      }
      this.proposals=this.proposals.filter(p=>p!==item);
      this.revision++;return;
    }
    super.command(cmd);
    if(cmd.action==='clear')this.proposals=[];
  }
}
