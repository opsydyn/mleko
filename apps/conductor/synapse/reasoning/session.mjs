import {Cognition,Knowledge as Base} from '../cognition/session.mjs';
import {history,kinds,validLink} from './model.mjs';

export class Knowledge extends Base {
  constructor(...args){
    super(...args);
    this.db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS links (
        id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, target TEXT REFERENCES notes(id)
      ) STRICT;
      CREATE TRIGGER IF NOT EXISTS forget_thread BEFORE DELETE ON notes BEGIN
        DELETE FROM notes WHERE id IN (SELECT id FROM links WHERE target=OLD.id);
      END;`);
  }
  list(){
    this.purge();
    return this.db.prepare(`SELECT n.*,l.kind,l.target FROM notes n JOIN links l ON l.id=n.id
      ORDER BY n.created DESC,n.rowid DESC`).all();
  }
  linkSaved(id,{kind='conclusion',target=null,share},policy){
    if(!validLink(kind,target,policy.reasoning)||target!==null&&typeof target!=='string'||
        target===''||kind!=='conclusion'&&share)throw Error('Invalid reasoning record');
    if(target&&!this.db.prepare("SELECT 1 FROM links WHERE id=? AND kind='conclusion'").get(target))
      throw Error('Conclusion unavailable');
    this.db.prepare('INSERT INTO links VALUES (?,?,?)').run(id,kind,target);
  }
  recall(ids,policy){
    const result=super.recall(ids,policy);
    if(ids.length){
      const notes=this.list();
      for(const id of ids){
        const root=notes.find(n=>n.id===id);
        if(root?.kind!=='conclusion'||history(root,notes,policy.reasoning).held)throw Error('Conclusion held');
      }
    }
    return result;
  }
}
export class Reasoning extends Cognition {
  // The operator can forget a reference while its provider request is in flight.
  // Resolve positions against what that task saw, never a later shortened array.
  referencesByTask=new WeakMap();
  proposalPrompt(task){
    this.referencesByTask.set(task,[...this.ids]);
    const options=kinds(this.policy.memory.reasoning).filter(k=>this.ids.length||!['challenge','support'].includes(k));
    return '\nOptional: append one final line DISCOVERY {"kind":"conclusion","target":0,"title":"Short title","body":"One finding","quote":"Exact passage from your deliverable"}'+
      '\nChoose one kind from '+options.join(', ')+'. Identify unanswered questions, counterexamples or proposed tests when permitted. Never execute a proposed experiment or include secrets.'+
      '\nUse target 0 for standalone records, always for conclusions. For linked records use the 1-based position in the user-selected reference array. Support and challenge require a reference.';
  }
  proposalFields(item,task){
    const references=this.referencesByTask.get(task)??[];
    const {kind,target}=item;
    if(Object.keys(item).length!==5||!Number.isInteger(target)||target<0||target>references.length||
        !validLink(kind,target,this.policy.memory.reasoning))return;
    const id=target?references[target-1]:null;
    if(id&&!this.ids.includes(id))return;
    return {kind,target:id};
  }
}
