import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {join} from 'node:path';

const ranges={hz:[40,16000],gain:[-6,6],threshold:[-48,-6],ratio:[1,4],spread:[50,150]};
const keys=Object.keys(ranges);
const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const validPair=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const fields=(obj,names)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>names.includes(k));
const integer=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
const valid=(k,v)=>keys.includes(k)&&Number.isFinite(v)&&v>=ranges[k][0]&&v<=ranges[k][1]&&
  Math.abs(v*100-Math.round(v*100))<1e-7;
class TakeError extends Error {
  constructor(status,message){super(message);this.status=status}
}
function check(ok,status=400,message='Invalid take data.'){
  if(!ok)throw new TakeError(status,message);
}
function validateHeader(h){
  check(fields(h,['rate','frames','base','name','parent'])&&integer(h.rate,8000,192000)&&
    integer(h.frames,1,h.rate*3600)&&fields(h.base,keys)&&keys.every(k=>valid(k,h.base[k]))&&
    (h.name===undefined||typeof h.name==='string'&&h.name.length<=120)&&
    (h.parent==null||typeof h.parent==='string'&&idPattern.test(h.parent)));
}
async function body(req,finish=false){
  // A 2,048-passage Countertake plan has 10,240 source IDs and fades.
  const limit=finish?1024:256;
  const chunks=[];let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    check(size<=limit*1024,413,'Take request exceeds '+limit+' KiB.');
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks))}catch{throw new TakeError(400,'Invalid take JSON.')}
}

// Call only after consoleServer has checked its loopback host and bearer token.
// One durable transaction per block leaves a contiguous prefix after interruption.
// Only this fixed database path ever touches disk. Client ids are SQL parameters.
export function archive(directory){
  mkdirSync(directory,{recursive:true,mode:0o700});
  const file=join(directory,'takes.sqlite');
  const db=new DatabaseSync(file);
  chmodSync(file,0o600);
  const pages=Math.floor(128*1024*1024/db.prepare('PRAGMA page_size').get().page_size);
  db.exec(`PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=2000;
    PRAGMA synchronous=FULL;
    PRAGMA secure_delete=ON;
    PRAGMA max_page_count=${pages};
    CREATE TABLE IF NOT EXISTS takes(
      id TEXT PRIMARY KEY, pairId TEXT NOT NULL, header TEXT NOT NULL,
      created INTEGER NOT NULL, complete INTEGER NOT NULL DEFAULT 0,
      recordedFrames INTEGER NOT NULL DEFAULT 0, count INTEGER NOT NULL DEFAULT 0,
      blocks INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS byPair ON takes(pairId,created);
    CREATE TABLE IF NOT EXISTS blocks(
      id TEXT REFERENCES takes ON DELETE CASCADE,
      seq INTEGER NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY(id,seq)
    ) STRICT, WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS compPlans(
      master TEXT PRIMARY KEY REFERENCES takes(id) ON DELETE CASCADE,
      recipe TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS compSources(
      master TEXT REFERENCES compPlans(master) ON DELETE CASCADE,
      source TEXT REFERENCES takes(id) ON DELETE RESTRICT,
      PRIMARY KEY(master,source)
    ) STRICT, WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS sourceUsage ON compSources(source)`);
  function transaction(run){
    db.exec('BEGIN IMMEDIATE');
    try{const result=run();db.exec('COMMIT');return result}
    finally{if(db.isTransaction)db.exec('ROLLBACK')}
  }
  const decode=row=>({...row,header:JSON.parse(row.header),complete:!!row.complete});
  function find(id){
    const row=db.prepare('SELECT * FROM takes WHERE id=?').get(id);
    check(row,404,'Take not found.');
    return decode(row);
  }
  function begin(data){
    check(fields(data,['pairId','header'])&&validPair(data.pairId));
    validateHeader(data.header);
    check(db.prepare('SELECT count(*) AS n FROM takes').get().n<1024,507,'Take library full. Export and remove an old take.');
    const id=randomUUID();
    db.prepare('INSERT INTO takes(id,pairId,header,created) VALUES (?,?,?,?)')
      .run(id,data.pairId,JSON.stringify(data.header),Date.now());
    return {id};
  }
  function append(row,data){
    check(fields(data,['index','events'])&&integer(data.index,0,row.blocks)&&Array.isArray(data.events)&&
      integer(data.events.length,1,4096));
    const {events,index}=data;
    let last=-1;
    const payload=JSON.stringify(events.map(e=>{
      check(fields(e,['key','value','frame'])&&valid(e.key,e.value)&&integer(e.frame,Math.max(0,last),row.header.frames-1));
      last=e.frame;
      return {key:e.key,value:e.value,frame:last};
    }));
    // A lost acknowledgement may lead to a retry. Never overwrite stored events.
    if(index<row.blocks){
      const prior=db.prepare('SELECT data FROM blocks WHERE id=? AND seq=?').get(row.id,index);
      check(prior?.data===payload,409,'Conflicting take block.');
      return;
    }
    check(!row.complete,409,'This take is sealed.');
    check(events[0].frame>=row.recordedFrames-1,409,'Take frames must be ordered.');
    check(row.count+events.length<=1000000,507,'Take reaches the one million event storage limit.');
    db.prepare('INSERT INTO blocks VALUES (?,?,?)').run(row.id,index,payload);
    db.prepare('UPDATE takes SET recordedFrames=?, count=count+?, blocks=blocks+1 WHERE id=?')
      .run(last+1,events.length,row.id);
  }
  // A master is a self-contained event stream. Keep its selection map and
  // source references in the same transaction that seals the new take.
  function attach(row,recipe){
    check(fields(recipe,['version','sources','hold','segments'])&&[1,2].includes(recipe.version)&&
      typeof recipe.hold==='boolean'&&Array.isArray(recipe.sources)&&
      integer(recipe.sources.length,2,12)&&new Set(recipe.sources).size===recipe.sources.length&&
      Array.isArray(recipe.segments)&&integer(recipe.segments.length,recipe.version===1?2:1,2048));
    const ends=new Map();
    for(const id of recipe.sources){
      check(typeof id==='string'&&idPattern.test(id));
      const source=find(id);
      check(source.complete&&source.pairId===row.pairId&&source.header.rate===row.header.rate&&
        source.header.frames===row.header.frames,409,'Choose saved takes from this comparison.');
      ends.set(id,recipe.hold?source.header.frames:source.recordedFrames);
    }
    let cursor=0;
    const used=new Set();
    function select(choice,end){
      check(ends.has(choice.source)&&end<=ends.get(choice.source)&&integer(choice.fade,0,250),
        400,'Check the passage selection and transition lengths.');
      used.add(choice.source);
    }
    const segmentFields=recipe.version===1?['start','end','source','fade']:['start','end','lanes'];
    for(const segment of recipe.segments){
      check(fields(segment,segmentFields)&&segment.start===cursor&&integer(segment.end,cursor+1,row.header.frames));
      if(recipe.version===1)select(segment,segment.end);
      else{
        check(fields(segment.lanes,keys));
        for(const key of keys){
          const lane=segment.lanes[key];
          check(fields(lane,['source','fade']),400,'Check the '+key+' lane.');
          select(lane,segment.end);
        }
      }
      cursor=segment.end;
    }
    check(cursor===row.header.frames&&used.size>=2,400,'Cover the whole track with at least two takes.');
    db.prepare('INSERT INTO compPlans VALUES (?,?)').run(row.id,JSON.stringify(recipe));
    const link=db.prepare('INSERT INTO compSources VALUES (?,?)');
    for(const id of ends.keys())link.run(row.id,id);
  }
  const savedPlan=id=>db.prepare('SELECT recipe FROM compPlans WHERE master=?').get(id)?.recipe;
  function change(id,action,data){
    const row=find(id);
    if(action==='append')append(row,data);
    else if(action==='finish'){
      check(fields(data,['frames','recipe'])&&integer(data.frames,row.recordedFrames,row.header.frames));
      if(row.complete){
        check(row.recordedFrames===data.frames&&savedPlan(id)===JSON.stringify(data.recipe),409,'This take is sealed.');
      }else{
        if(data.recipe!==undefined){
          check(data.frames===row.header.frames);
          attach(row,data.recipe);
        }
        db.prepare('UPDATE takes SET complete=1,recordedFrames=? WHERE id=?').run(data.frames,id);
      }
    }else{
      check(fields(data,[]));
      check(!db.prepare('SELECT 1 FROM compSources WHERE source=?').get(id),409,
        'A saved comp uses this take. Remove that comp first.');
      db.prepare('DELETE FROM takes WHERE id=?').run(id);
    }
    return {ok:true};
  }
  function read(url){
    const query=/^\/takes\?pair=([a-f0-9]{64})$/.exec(url);
    if(query)return db.prepare(`SELECT takes.*,compPlans.master IS NOT NULL AS comp,
      json_extract(compPlans.recipe,'$.version') AS recipeVersion,
      EXISTS(SELECT 1 FROM compSources WHERE source=takes.id) AS pinned
      FROM takes LEFT JOIN compPlans ON compPlans.master=takes.id
      WHERE pairId=? ORDER BY created DESC,takes.rowid DESC`).all(query[1]).map(decode);
    const match=/^\/takes\/([^/]+)\?from=(\d{1,7})$/.exec(url);
    check(match&&idPattern.test(match[1]),404,'Unknown take route.');
    const row=find(match[1]),from=Number(match[2]);
    check(from<=row.blocks);
    const events=[];
    let next=from;
    // Bound allocations during recovery even for a long, dense performance.
    for(const block of db.prepare('SELECT data FROM blocks WHERE id=? AND seq>=? AND seq<? ORDER BY seq').iterate(row.id,from,row.blocks)){
      events.push(...JSON.parse(block.data));next++;
      if(events.length>=16384)break;
    }
    const recipe=from===0&&savedPlan(row.id);
    return recipe?{...row,recipe:JSON.parse(recipe),events,next}:{...row,events,next};
  }
  async function handle(req,res){
    if(!/^\/takes(?:[/?]|$)/.test(req.url))return false;
    const send=(status,result)=>{
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(result));
    };
    try{
      if(req.method==='GET')send(200,read(req.url));
      else{
        check(req.method==='POST'&&req.headers.origin==='http://'+req.headers.host&&
          req.headers['content-type']==='application/json',403,'Take request rejected.');
        if(req.url==='/takes/begin'){
          const data=await body(req);
          send(200,transaction(()=>begin(data)));
        }else{
          const match=/^\/takes\/([^/]+)\/(append|finish|remove)$/.exec(req.url);
          check(match&&idPattern.test(match[1]),404,'Unknown take route.');
          const data=await body(req,match[2]==='finish');
          send(200,transaction(()=>change(match[1],match[2],data)));
        }
      }
    }catch(e){
      if(e instanceof TakeError)send(e.status,{error:e.message});
      else if(e.errcode===13)send(507,{error:'Take storage is full. Export and remove an old take or free disk space.'});
      else send(503,{error:'Take storage unavailable. Reconnect and check recovered takes.'});
    }
    return true;
  }
  handle.close=()=>db.close();
  return handle;
}
