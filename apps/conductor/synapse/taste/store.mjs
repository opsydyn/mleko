// One origin, one record per distinct dry passage. Only sufficient statistics
// cross the storage boundary. Never persist a report, ballot or audio buffer.
const day=86400000,limit=256,table='evidence';
const fields=['id','trials','confidence','correct','left','right','tone','dynamics','width'];
const baseSchema={name:'mleko.synapse.taste',fields,check:()=>true};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const passage=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);

function retention(rules){
  if(rules?.consent!=='explicit'||!integer(rules.retain,1,90)||!integer(rules.minimum,2,20)||!integer(rules.confidence,90,99)||
     !integer(rules.agreement,60,100)||!integer(rules.influence,0,20))throw Error('Invalid Taste policy.');
  return rules.retain*day;
}
function valid(row,keys){
  if(!row||typeof row!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(row))||
     Reflect.ownKeys(row).length!==keys.length||
     !keys.every(k=>Object.hasOwn(row,k)&&'value' in Object.getOwnPropertyDescriptor(row,k)))return false;
  const {id,trials,confidence,correct,left,right,tone,dynamics,width}=row;
  return passage(id)&&integer(trials,4,32)&&integer(confidence,90,99)&&integer(correct,0,trials)&&
    integer(left,0,trials)&&integer(right,0,trials-left)&&[tone,dynamics,width].every(n=>integer(n,-1,1));
}

// Scan and write within a single readwrite transaction. Other tabs cannot
// race the duplicate or capacity check. Keep the earliest expiry ever set.
function edit(store,action,duration,input,clock,state,schema){
  const stored=[...schema.fields,'saved','expires'];
  if(action==='clear'){store.clear();return}
  const rows=state.rows;
  const request=store.openCursor();
  let now;
  request.onsuccess=()=>{
    // Sample time only once this transaction owns the store. Another tab
    // may have written a newer entry while this request was queued.
    if(now===undefined){
      now=clock();
      if(!integer(now,0,Number.MAX_SAFE_INTEGER-duration)){state.error='Invalid clock.';return}
    }
    const cursor=request.result;
    if(cursor){
      const row=cursor.value;
      if(!valid(row,stored)||!schema.check(row)||!integer(row.saved,0,now)||!integer(row.expires,row.saved+1,row.saved+90*day)||
         Math.min(row.expires,row.saved+duration)<=now||(action==='remove'&&row.id===input)){
        cursor.delete();
      }else{
        if(row.expires>row.saved+duration){
          row.expires=row.saved+duration;
          cursor.update(row);
        }
        if(rows.length<=limit)rows.push(row);
      }
      cursor.continue();
      return;
    }
    // A refused addition still commits expiry cleanup.
    if(rows.length>limit)state.error='Too many saved tests. Clear Taste to continue.';
    else if(action==='add'){
      if(rows.some(r=>r.id===input.id))state.error='This passage is already saved. Choose a different passage.';
      else if(rows.length===limit)state.error='Taste is full. Forget a test before saving another.';
      else{
        const record={...input,saved:now,expires:now+duration};
        store.add(record);
        rows.push(record);
      }
    }
    rows.sort((a,b)=>b.saved-a.saved);
  };
}

function access(db,action,duration,input,clock,schema){
  return new Promise((resolve,reject)=>{
    let request,blocked=false,missing=false;
    const state={rows:action==='clear'?undefined:[],error:null};
    const denied=()=>reject(Error('Local Taste storage is unavailable. Check browser permissions and free space.'));
    try{request=(db===undefined?globalThis.indexedDB:db).open(schema.name,1)}
    catch{denied();return}
    request.onblocked=()=>{blocked=true;denied()};
    request.onupgradeneeded=()=>{
      // Even an empty database is unnecessary until a listener opts in.
      if(blocked||action!=='add'){
        missing=true;
        request.transaction.abort();
      }else request.result.createObjectStore(table,{keyPath:'id'});
    };
    request.onerror=e=>{
      e.preventDefault();
      if(missing)resolve(state.rows);else denied();
    };
    request.onsuccess=()=>{
      const connection=request.result;
      try{
        if(blocked)return;
        const tx=connection.transaction(table,'readwrite');
        tx.onabort=denied;
        tx.oncomplete=()=>state.error?reject(Error(state.error)):resolve(state.rows);
        edit(tx.objectStore(table),action,duration,input,clock,state,schema);
      }catch{denied()}
      finally{connection.close()}
    };
  });
}

export function tasteStore(db,clock=Date.now,extension){
  const schema=extension?{...extension,fields:[...fields,...extension.fields]}:baseSchema;
  // Snapshot arguments and serialise intent, including an immediate Clear
  // while an earlier save is still waiting for its database connection.
  let pending=Promise.resolve();
  async function run(action,rules,input){
    const duration=action==='clear'?0:retention(rules);
    if(action==='add'){
      if(!valid(input,schema.fields)||!schema.check(input))throw Error('Invalid Taste evidence.');
      input=Object.fromEntries(schema.fields.map(k=>[k,input[k]]));
    }
    if(action==='remove'&&!passage(input))throw Error('Invalid Taste passage.');
    const result=pending.then(()=>access(db,action,duration,input,clock,schema));
    pending=result.catch(()=>{});
    return result;
  }
  return {
    read:rules=>run('read',rules),
    add:(rules,entry)=>run('add',rules,entry),
    remove:(rules,id)=>run('remove',rules,id),
    clear:()=>run('clear')
  };
}
