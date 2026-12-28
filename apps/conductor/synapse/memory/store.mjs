import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {join} from 'node:path';

const day=86400000;
export class Library {
  constructor(directory,now=Date.now){
    this.now=now;
    mkdirSync(directory,{recursive:true,mode:0o700});
    const file=join(directory,'discoveries.sqlite');
    this.db=new DatabaseSync(file);
    chmodSync(file,0o600);
    this.db.exec(`PRAGMA secure_delete=ON;
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, origin TEXT NOT NULL,
        created INTEGER NOT NULL, expires INTEGER NOT NULL, share INTEGER NOT NULL
      ) STRICT`);
    this.purge();
    this.timer=setInterval(()=>{
      try{this.purge()}catch{console.error('Memory cleanup failed. Will retry in one minute.')}
    },60000);
    this.timer.unref();
  }
  close(){clearInterval(this.timer);this.db.close()}
  purge(){
    this.db.prepare('DELETE FROM notes WHERE expires <= ?').run(this.now());
  }
  list(){
    this.purge();
    return this.db.prepare('SELECT * FROM notes ORDER BY created DESC, rowid DESC').all();
  }
  forget(id){
    if(typeof id!=='string'||!this.db.prepare('DELETE FROM notes WHERE id=?').run(id).changes)
      throw Error('Unknown memory');
  }
  save(record,origin,policy,review){
    const {title,body,share}=record;
    if(typeof title!=='string'||!title.trim()||title.length>64||typeof body!=='string'||
       !body.trim()||body.length>2000||typeof share!=='boolean'||share&&!policy.approved)
      throw Error('Invalid discovery');
    const id=randomUUID(),created=this.now();
    this.db.exec('BEGIN IMMEDIATE');
    try{
      this.purge();
      if(this.db.prepare('SELECT count(*) AS n FROM notes').get().n>=policy.capacity)throw Error('Library full');
      this.validateSave?.({title,body,origin,kind:this.linkSaved?record.kind:undefined},policy,review);
      this.db.prepare('INSERT INTO notes VALUES (?,?,?,?,?,?,?)')
        .run(id,title.trim(),body.trim(),origin,created,created+policy.days*day,Number(share));
      this.linkSaved?.(id,record,policy);
      this.db.exec('COMMIT');
      return id;
    }catch(e){this.db.exec('ROLLBACK');throw e}
  }
  recall(ids,policy){
    if(!Array.isArray(ids)||ids.length>policy.recall||new Set(ids).size!==ids.length||
        (ids.length&&!policy.approved))throw Error('Recall not permitted');
    const now=this.now();
    const read=this.db.prepare('SELECT title, body FROM notes WHERE id=? AND share=1 AND expires>? AND created>?');
    return ids.map(id=>{
      const row=typeof id==='string'&&read.get(id,now,now-policy.days*day);
      if(!row)throw Error('Discovery unavailable');
      return row;
    });
  }
}
