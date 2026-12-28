// Blood owns validation. Locate the editable values in a checked draft by
// token boundaries, never by searching inside titles or comments.
export function carbonSyntax(source,valid=true) {
  const parts=[], words=[], keys=[], routes=[], controls=[], gestures=[], projections=[], reactions=[], decks=[], pace=[], pairs=[], cues=[], overrides=[], scenes=[];
  const roles=['vocals','drums','bass','harmony'],motions=['veil','sparks','rings','threads'];
  const stems=Array(8).fill(null),sidechains=Array(8).fill(null),relays=Array(4).fill(null);
  const hotcues=[Array(4).fill(null),Array(4).fill(null)],beatloops=[null,null];
  const sections=['flow','buildup','breakdown','drop'],arrangements=Array(4).fill(null);
  const nl=source.match(/\r\n?|\n/)?.[0]??'\n';
  const lex=/#[^\r\n]*|"[^"\r\n]*"?|\s+|[A-Za-z_]\w*|\d+(?:\.\d+)?|./gu;
  // Large scores have thousands of nearly identical statements. Keep their
  // source spans and materialize individual tokens only when an edit needs
  // them. One plain text node replaces the per-token highlighting overlay.
  const compact=source.length>64*1024;
  const gap=/(?:\s|#[^\r\n]*[\r\n])*/.source;
  const identifier=/([A-Za-z_]\w*)/.source,number=/(\d+(?:\.\d+)?)/.source;
  const row=new RegExp(['gesture',/\(/.source,identifier,/\./.source,identifier,',',
    number,'beat',',',number,',',identifier,/\)/.source].join(gap),'dy');
  const targets=new Map();
  class Gesture {
    constructor(m){
      const [,owner,field,beat,value,curve]=m.indices;
      this.start=m.index;this.end=row.lastIndex;this.kind='gesture';
      const target=m[1]+'.'+m[2];
      if(!targets.has(target))targets.set(target,target);
      this.target=targets.get(target);
      this.ownerAt=owner[0];this.fieldAt=field[0];
      this.beatAt=beat[0];this.beatEnd=beat[1];
      this.valueAt=value[0];this.valueEnd=value[1];
      this.curveAt=curve[0];this.curveEnd=curve[1];
    }
    token(start,end,kind='value'){return {start,end,text:source.slice(start,end),kind};}
    get owner(){return this.token(this.ownerAt,this.ownerAt+this.target.indexOf('.'),'field');}
    get field(){return this.token(this.fieldAt,this.fieldAt+this.target.length-this.target.indexOf('.')-1);}
    get beat(){return this.token(this.beatAt,this.beatEnd);}
    get value(){return this.token(this.valueAt,this.valueEnd);}
    get curve(){return this.token(this.curveAt,this.curveEnd);}
  }
  if(compact)parts.push({text:source,kind:'',start:0,end:source.length});
  for(let m;(m=lex.exec(source));){
    const text=m[0];
    if(compact){
      // In an invalid draft the controls are disabled. Keep only the header
      // for suggestions. A malformed file may contain millions of symbols.
      if(!valid && words.length>4096){lex.lastIndex=0;break;}
      if(text[0]==='#'||/^\s/.test(text))continue;
      if(text==='gesture'){
        row.lastIndex=m.index;
        const statement=row.exec(source);
        if(statement){
          words.push(new Gesture(statement));
          lex.lastIndex=row.lastIndex;
          continue;
        }
      }
    }
    let kind='';
    if(text[0]==='#')kind='comment';
    else if(/^["\d]|^(auto|preserve|compatible|exact|gradual|linear|exchange|blend|impact|space|fixed|native_key|matched_key|none|veil|sparks|rings|threads|both|rest|[A-G]b?_(major|minor)|true|false|peach|ice|rose|gold|cream|lime|orange)$/.test(text))kind='value';
    else if(/^(Deck|beat|ms|s|bpm|st)$/.test(text))kind='unit';
    else if(/^(score|source|local|carbon|at|duck|echo|project|control|note|cc|osc|on|pace|lock|pair|phrase|cue|harmony|key|transition|hotcue|beatloop|relay|timbre|stem|sidechain|counterpoint|scene|conduct|arrange)$/.test(text))kind='command';
    else if(/^\w/.test(text))kind='field';
    const token={text,kind,start:m.index,end:m.index+text.length};
    if(!compact)parts.push(token);
    if(kind!=='comment' && !/^\s/.test(text))words.push(token);
  }
  // Large-file completion and diagnostics only need the surrounding call.
  // Read a small lexical window rather than rebuilding the whole token list.
  function partsNear(offset){
    if(!compact)return parts;
    const tokens=[],start=Math.max(0,offset-4096),end=Math.min(source.length,offset+512);
    for(const m of source.slice(start,end).matchAll(lex)){
      const text=m[0],at=start+m.index;
      tokens.push({text,start:at,end:at+text.length,kind:text[0]==='#'?'comment':''});
    }
    return tokens;
  }
  // The text area normalizes CRLF to LF. Preserve the actual file's offsets
  // and spelling, even when changing one word in a mixed-line-ending score.
  function sourceOffset(field){
    let at=field;
    for(let i=source.indexOf('\r\n');i>=0 && i<at;i=source.indexOf('\r\n',i+2))at++;
    return at;
  }
  function fieldEdit(value){
    if(!source.includes('\r'))return value;
    const old=source.replace(/\r\n?/g,'\n');
    if(old===value)return source;
    let start=0,a=old.length,b=value.length;
    while(start<a && old[start]===value[start])start++;
    while(a>start && b>start && old[a-1]===value[b-1]){a--;b--;}
    return source.slice(0,sourceOffset(start))+value.slice(start,b).replaceAll('\n',nl)+source.slice(sourceOffset(a));
  }
  function lineAt(offset){
    let line=1;
    const newline=/\r\n?|\n/g;
    for(let m;(m=newline.exec(source)) && m.index<offset;)line++;
    return line;
  }
  let header={},lock,phrase,harmony,timbre,counterpoint,conduct,transition,onTension,onResolve;
  const word=i=>words[i]?.text;
  for(let i=0;i<words.length;i++){
    if(words[i] instanceof Gesture){gestures.push(words[i]);continue;}
    const cmd=word(i);
    const on=cmd==='on' && word(i+2)==='.' && word(i+4)==='{';
    if(!on && (word(i+1)!=='(' || !['at','carbon','local','duck','echo','project','control','gesture','lock','pace','phrase','pair','cue','harmony','key','transition','hotcue','beatloop','relay','timbre','stem','sidechain','counterpoint','scene','conduct','arrange'].includes(cmd)))continue;
    const begin=i;
    const stmt={start:words[i].start,kind:cmd};
    // Each target uses the local deck's declaration order, even when
    // Handoff changes the leader or rules appear in a different order.
    if(cmd==='local')stmt.name=word(i-4);
    if(cmd==='stem'||cmd==='sidechain'){
      const d=decks.findIndex(deck=>deck.name===word(i+2)),r=roles.indexOf(word(i+4));
      if(d>=0 && r>=0)stmt.slot=d*4+r;
      if(words[i+4])words[i+4].kind='value';
    }
    if(cmd==='gesture'){
      // Only a call declares a point. The gesture.cue projection source
      // and decks named gesture are ordinary identifiers.
      words[i].kind='command';
      if(word(i+3)!=='.'||word(i+5)!==','||word(i+7)!=='beat'||word(i+8)!==','||
         word(i+10)!==','||word(i+12)!==')')continue;
      stmt.owner=words[i+2];
      stmt.field=words[i+4];
      stmt.target=stmt.owner.text+'.'+stmt.field.text;
      stmt.beat=words[i+6];
      stmt.value=words[i+9];
      stmt.curve=words[i+11];
      stmt.owner.kind='field';
      stmt.field.kind=stmt.curve.kind='value';
      stmt.end=words[i+12].end;
      gestures.push(stmt);
      i+=12;
      continue;
    }
    if(cmd==='control'){
      const type=words[i+8],osc=type?.text==='osc',end=i+(osc?12:14);
      if(!type||word(end)!==')'||word(end-1)!==')')continue;
      stmt.target=word(i+2)+'.'+word(i+4);
      stmt.protocol=osc?'osc':'midi';
      stmt.type=type;
      stmt.first=words[i+10];
      if(!osc)stmt.second=words[i+12];
      stmt.end=words[end].end;
      words[i+4].kind='value';
      controls.push(stmt);
      i=end;
      continue;
    }
    if(cmd==='project'){
      stmt.target=word(i+2)+'.'+word(i+4);
      if(words[i+4])words[i+4].kind='value';
    }
    if(cmd==='at'||cmd==='pace'||cmd==='scene')stmt.beat=words[i+2];
    if(cmd==='lock')stmt.follower=words[i+2];
    if(cmd==='transition')stmt.from=words[i+2];
    if(cmd==='relay'){
      stmt.index=roles.indexOf(word(i+2));
      if(stmt.index>=0)words[i+2].kind='value';
    }
    if(cmd==='pair'||cmd==='arrange')stmt.section=words[i+2];
    if(cmd==='arrange' && stmt.section)stmt.section.kind='value';
    if(['key','hotcue','beatloop'].includes(cmd))stmt.deck=words[i+2];
    if(cmd==='cue'){stmt.deck=words[i+2];stmt.section=words[i+4];}
    if(cmd==='duck'||cmd==='echo')stmt.target=word(i+2);
    if(on){stmt.deck=word(i+1);stmt.section=words[i+3];}
    for(;i<words.length && word(i)!==(on||cmd==='transition'?'}':')');i++) {
      if(word(i)===':' && i>begin && words[i+1]){
        stmt[word(i-1)]=words[i+1];
        if((cmd==='scene'||cmd==='arrange') && roles.includes(word(i-1))){
          words[i-1].kind='field';
          words[i+1].kind='value';
        }
        if(['relay','hotcue','beatloop'].includes(cmd))words[i-1].kind='field';
        if(word(i-1)==='by'){
          stmt.signal=words[i+3];
          if((cmd==='sidechain'||cmd==='project') && stmt.signal)stmt.signal.kind='value';
          if(cmd==='project')stmt.by.kind='field';
        }
        if(cmd==='local' && ['tempo','origin'].includes(word(i-1)) && word(i+1)!=='auto')
          stmt[word(i-1)+'Unit']=words[i+2];
      }
    }
    if(i>=words.length)break;
    stmt.end=words[i].end;
    // A deck can itself be named "transition". Only these two events
    // belong to the handoff. Ordinary section reactions stay in Routing.
    if(on && stmt.deck==='transition' && stmt.section.text==='tension')onTension=stmt;
    else if(on && stmt.deck==='transition' && stmt.section.text==='resolve')onResolve=stmt;
    else if(on)reactions.push(stmt);
    else if(cmd==='transition')transition=stmt;
    else if(cmd==='relay'){
      if(stmt.index>=0)relays[stmt.index]=stmt;
    }
    else if(cmd==='hotcue'||cmd==='beatloop'){
      const d=decks.findIndex(t=>t.name===stmt.deck?.text),slot=Number(stmt.pad?.text)-1;
      if(d>=0 && cmd==='beatloop')beatloops[d]=stmt;
      if(d>=0 && cmd==='hotcue' && Number.isInteger(slot) && slot>=0 && slot<4)hotcues[d][slot]=stmt;
    }
    else if(cmd==='at')keys.push(stmt);
    else if(cmd==='project')projections.push(stmt);
    else if(cmd==='counterpoint')counterpoint=stmt;
    else if(cmd==='conduct')conduct=stmt;
    else if(cmd==='arrange'){
      stmt.index=sections.indexOf(stmt.section?.text);
      if(stmt.index>=0)arrangements[stmt.index]=stmt;
    }
    else if(cmd==='scene'){stmt.index=scenes.length;scenes.push(stmt);}
    else if(cmd==='carbon'){header=stmt;header.bodyAt=words[i+1]?.end;}
    else if(cmd==='local')decks.push(stmt);
    else if(cmd==='lock')lock=stmt;
    else if(cmd==='harmony')harmony=stmt;
    else if(cmd==='timbre')timbre=stmt;
    else if(cmd==='stem'||cmd==='sidechain'){
      if(stmt.slot!==undefined)(cmd==='stem'?stems:sidechains)[stmt.slot]=stmt;
    }
    else if(cmd==='key')overrides.push(stmt);
    else if(cmd==='phrase')phrase=stmt;
    else if(cmd==='pair')pairs.push(stmt);
    else if(cmd==='cue')cues.push(stmt);
    else if(cmd==='pace')pace.push(stmt);
    else routes.push(stmt);
  }
  const maxBytes=64*1024*1024;
  function checkSize(text){
    if(text.length>maxBytes || (text.length>maxBytes/3 && new TextEncoder().encode(text).length>maxBytes))
      throw Error('A Carbon score can contain up to 64 MiB of UTF-8 text.');
    return text;
  }
  function replace(changes) {
    if(!changes.length)return source;
    const pieces=[];
    let at=0;
    for(const [token,value] of changes.slice().reverse().sort(([a],[b])=>a.start-b.start)){
      pieces.push(source.slice(at,token.start),value);
      at=token.end;
    }
    pieces.push(source.slice(at));
    return checkSize(pieces.join(''));
  }
  let lineFrom=-1,lineEnd=-1,indent='';
  function indentOf(key){
    if(key.start<lineFrom || key.start>=lineEnd){
      lineFrom=key.start;
      while(lineFrom>0 && source[lineFrom-1]!=='\n' && source[lineFrom-1]!=='\r')lineFrom--;
      const newline=/[\r\n]/g;
      newline.lastIndex=key.start;
      lineEnd=newline.exec(source)?.index??source.length;
      indent=source.slice(lineFrom,key.start).match(/^[ \t]*/)[0];
    }
    return indent;
  }
  function insertion(key,text) {
    const indent=indentOf(key);
    const tail=source.slice(key.end).match(/^[ \t]*(?:#[^\r\n]*)?(?=[\r\n]|$)/)?.[0]??'';
    const pos=key.end+tail.length;
    return [{start:pos,end:pos},nl+indent+text];
  }
  const insertAfter=(key,text)=>replace([insertion(key,text)]);
  function insert(after,point) {
    return insertAfter(keys[after],
      'at('+point.beat+'beat, mix: '+point.mix+', pull: '+point.pull+', scatter: '+point.scatter+')');
  }
  function deletion(key) {
    const comments=source.slice(key.start,key.end).match(/#[^\r\n]*/g);
    if(comments)return [key,comments.map(comment=>comment+nl).join('')];
    let start=key.start;
    while(start>0 && (source[start-1]===' '||source[start-1]==='\t'))start--;
    const tail=source.slice(key.end).match(/^[ \t]*(?:\r\n?|\n)/);
    if(tail && (!start || source[start-1]==='\n'||source[start-1]==='\r'))
      return [{start,end:key.end+tail[0].length},''];
    return [key,''];
  }
  const removeStatement=key=>key?replace([deletion(key)]):source;
  const remove=index=>index===0?source:removeStatement(keys[index]);
  const removeCue=index=>removeStatement(cues[index]);
  // Match a source by protocol. MIDI and OSC may both drive the same
  // destination. Edits replace only the address tokens in checked text.
  function setControl(target,protocol,binding){
    const row=controls.find(c=>c.target===target&&c.protocol===protocol);
    if(!binding)return row?removeStatement(row):source;
    if(!/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(target))throw Error('Choose a target');
    const {kind,path,channel,number}=binding;
    if(protocol==='osc'){
      if(kind!=='osc'||typeof path!=='string'||path.length>64||!/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(path))
        throw Error('Use an OSC path such as /stage/fold · maximum 64 characters');
    }else if(protocol!=='midi'||!['note','cc'].includes(kind)||!Number.isInteger(channel)||
      !Number.isInteger(number)||channel<1||channel>16||number<0||number>127)
      throw Error('Use MIDI channel 1–16 and number 0–127');
    if(row)return replace(protocol==='osc'?[[row.first,JSON.stringify(path)]]:
      [[row.type,kind],[row.first,String(channel)],[row.second,String(number)]]);
    const address=kind==='osc'?JSON.stringify(path):channel+', '+number;
    return insertAfter(controls.at(-1)??projections.at(-1)??keys.at(-1),
      'control('+target+', by: '+kind+'('+address+'))');
  }
  // Match by lane and beat before editing individual tokens. Inserting a
  // point near the beginning must not move every later point's comments,
  // reformat its literals or disturb intervening non-gesture statements.
  function setGestures(rows){
    if(!Array.isArray(rows))throw Error('Choose a list of gesture points');
    // ECMAScript prints the shortest decimal that round trips to the same
    // double. Expand tiny exponents to the decimal grammar accepted by Blood.
    function decimal(n){
      const text=String(n),e=text.indexOf('e-');
      if(e<0)return text;
      return '0.'+'0'.repeat(+text.slice(e+2)-1)+text.slice(0,e).replace('.','');
    }
    const indices=new Map();
    const n=gestures.length,m=rows.length;
    for(let i=0;i<m;i++){
      const {target,beat,value,curve}=rows[i];
      if(typeof target!=='string'||!/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(target))
        throw Error('Choose a gesture target');
      if(!Number.isFinite(beat)||beat<0||beat>1000000)throw Error('Enter a beat between 0 and 1000000');
      if(!Number.isFinite(value)||value<0||value>1)throw Error('Enter a gesture value between 0 and 1');
      if(!['linear','smooth','hold','release'].includes(curve))throw Error('Choose a gesture curve');
      if(!indices.has(target))indices.set(target,new Map());
      const lane=indices.get(target);
      if(lane.has(beat))throw Error('Use one point per beat on '+target);
      lane.set(beat,i);
    }
    function format(start,end,separator){
      const chunks=[],batch=[];
      let length=0;
      for(let i=start;i<end;i++){
        const p=rows[i];
        const text='gesture('+p.target+', '+decimal(p.beat)+'beat, '+decimal(p.value)+', '+p.curve+')';
        length+=text.length+(i>start?separator.length:0);
        if(length>maxBytes)throw Error('A Carbon score can contain up to 64 MiB of UTF-8 text.');
        batch.push(text);
        if(batch.length===1024){chunks.push(batch.join(separator));batch.length=0;}
      }
      if(batch.length)chunks.push(batch.join(separator));
      return chunks.join(separator);
    }
    if(!n){
      if(!m)return source;
      const key=controls.at(-1)??projections.at(-1)??keys.at(-1);
      return insertAfter(key,format(0,m,nl+indentOf(key)));
    }
    // Coordinates are unique. Their longest common subsequence is the
    // longest increasing subsequence of new indices in old order (O(n log n),
    // linear storage). Keep its original spans, including adjacent comments.
    const previous=new Int32Array(n),tails=new Int32Array(n),positions=new Int32Array(n);
    const anchors=new Uint8Array(n);
    let count=0;
    for(let i=0;i<n;i++){
      const g=gestures[i],next=indices.get(g.target)?.get(+g.beat.text);
      if(next===undefined)continue;
      positions[i]=next;
      let low=0,high=count;
      while(low<high){
        const mid=(low+high)>>>1;
        if(positions[tails[mid]]<next)low=mid+1;
        else high=mid;
      }
      previous[i]=low?tails[low-1]:-1;
      tails[low]=i;
      if(low===count)count++;
    }
    for(let i=count?tails[count-1]:-1;i>=0;i=previous[i])anchors[i]=1;
    const changes=[];
    function patch(old,row){
      if(old.target!==row.target){
        const [owner,field]=row.target.split('.');
        if(old.owner.text!==owner)changes.push([old.owner,owner]);
        if(old.field.text!==field)changes.push([old.field,field]);
      }
      if(+old.beat.text!==row.beat)changes.push([old.beat,decimal(row.beat)]);
      if(+old.value.text!==row.value)changes.push([old.value,decimal(row.value)]);
      if(old.curve.text!==row.curve)changes.push([old.curve,row.curve]);
    }
    let i=0,j=0;
    for(let a=0;a<=n;a++){
      if(a<n&&!anchors[a])continue;
      const b=a<n?positions[a]:m;
      while(i<a&&j<b)patch(gestures[i++],rows[j++]);
      while(i<a)changes.push(deletion(gestures[i++]));
      if(j<b){
        const key=gestures[i]??gestures.at(-1),separator=nl+indentOf(key);
        const text=format(j,b,separator);
        changes.push(i===n?insertion(key,text):[{start:key.start,end:key.start},text+separator]);
        j=b;
      }
      if(i<n)patch(gestures[i++],rows[j++]);
    }
    return replace(changes);
  }
  function setHarmony(enabled){
    if(harmony?.enabled)return replace([[harmony.enabled,String(enabled)]]);
    if(harmony){
      if(enabled)return source;
      const at=harmony.end-1;
      return source.slice(0,at)+', enabled: false'+source.slice(at);
    }
    if(!enabled||!lock)return source;
    return insertAfter(pace.at(-1)??lock,
      'harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)');
  }
  function stemName(i){
    return decks[i>>2].name+'.'+roles[i%4];
  }
  function setStem(i,patch={}){
    if(!lock || !Number.isInteger(i) || i<0 || i>=8)return source;
    const fields=['gain','motion','depth','mute','solo'];
    if(stems[i]){
      const changes=fields.filter(k=>patch[k]!==undefined).map(k=>[stems[i][k],patch[k]]);
      return replace(changes);
    }
    const defaults={gain:1,motion:motions[i%4],depth:0.85,mute:false,solo:false};
    const props=fields.map(k=>k+': '+(patch[k]??defaults[k])).join(', ');
    const after=stems.filter(Boolean).sort((a,b)=>b.end-a.end)[0]??timbre??harmony??lock;
    return insertAfter(after,'stem('+stemName(i)+', '+props+')');
  }
  function setSidechain(i,by,depth){
    const target=stems[i],rule=sidechains[i];
    if(!target)return source;
    if(by===-1)return removeStatement(rule);
    if(!stems[by] || by===i)return source;
    if(rule){
      const changes=[[rule.by,decks[by>>2].name],[rule.signal,roles[by%4]]];
      if(depth!==undefined)changes.push([rule.depth,depth]);
      return replace(changes);
    }
    const after=[...stems,...sidechains].filter(Boolean).sort((a,b)=>b.end-a.end)[0];
    return insertAfter(after,'sidechain('+stemName(i)+', by: '+stemName(by)+', depth: '+(depth??.35)+')');
  }
  // Use the two declared deck names, never the current leader/follower.
  const sceneSources=[...decks.map(d=>d.name),'both','rest'];
  // Blood beat literals allow up to eight decimal places and no exponent.
  const beatText=n=>typeof n==='number' && n>=1e-8 && n<1e-6 && Number(n.toFixed(8))===n?n.toFixed(8):n;
  function setScene(i,patch={}){
    const rule=scenes[i];
    if(!rule)return source;
    const changes=[];
    for(const field of ['beat','fade',...roles]){
      const v=patch[field];
      if(v===undefined)continue;
      if(roles.includes(field)){
        if(!Number.isInteger(v) || v<0 || v>3)return source;
        changes.push([rule[field],sceneSources[v]]);
      }else changes.push([rule[field],beatText(v)]);
    }
    return replace(changes);
  }
  // Bind rules by section, even if an author rearranges their order.
  const choices=[...sceneSources,'auto','focus','other','scene'];
  function setArrange(i,patch={}){
    const rule=arrangements[i];
    if(!Number.isInteger(i)||!rule)return source;
    const changes=[];
    for(const role of roles){
      const pick=patch[role];
      if(pick===undefined)continue;
      if(!Number.isInteger(pick)||pick<0||pick>=choices.length)return source;
      changes.push([rule[role],choices[pick]]);
    }
    if(patch.priority!==undefined)changes.push([rule.priority,beatText(patch.priority)]);
    return replace(changes);
  }
  function setConduct(patch={}){
    if(!counterpoint)return source;
    if(conduct){
      const fields=['every','fade','confidence','enabled'];
      return replace(fields.filter(k=>patch[k]!==undefined).map(k=>[conduct[k],beatText(patch[k])]));
    }
    if(patch.enabled!==true)return source;
    const after=scenes.at(-1)??counterpoint;
    const {every=2,fade=0.5,confidence=0.65}=patch;
    const lines=['conduct(every: '+every+'beat, fade: '+beatText(fade)+'beat, confidence: '+
      beatText(confidence)+', enabled: true)'];
    const defaults=[[0,4,4,4,4],[0.8,4,5,3,6],[0.9,4,3,3,4],[1,6,5,5,4]];
    sections.forEach((section,i)=>{
      const [priority,...picks]=defaults[i];
      const fields=roles.map((role,r)=>role+': '+choices[picks[r]]);
      lines.push('arrange('+section+', priority: '+priority+', '+fields.join(', ')+')');
    });
    return insertAfter(after,lines.join(nl+indentOf(after)));
  }
  function sceneText(beat,fade,names){
    const fields=roles.map((role,r)=>role+': '+names[r]);
    return 'scene('+beatText(beat)+'beat, fade: '+beatText(fade)+'beat, '+fields.join(', ')+')';
  }
  function setCounterpoint(enabled){
    if(!lock || !stems.every(Boolean))return source;
    if(enabled && transition && transition.enabled?.text!=='false')
      return carbonSyntax(setTransition(false)).setCounterpoint(true);
    if(counterpoint)return replace([[counterpoint.enabled,String(enabled)]]);
    if(!enabled)return source;
    const after=[...stems,...sidechains].filter(Boolean).sort((a,b)=>b.end-a.end)[0];
    const [a,b]=sceneSources;
    return insertAfter(after,'counterpoint(enabled: true)'+nl+indentOf(after)+sceneText(0,0.5,[a,b,a,b]));
  }
  function insertScene(i){
    const rule=scenes[i];
    if(!rule || scenes.length>=16)return source;
    // Split the span in integer ticks at the DSL's decimal precision.
    // Leave the previous fade intact, even on a very short subdivision.
    const ticks=token=>Math.round(Number(token.text)*1e8);
    const start=ticks(rule.beat),end=ticks(scenes[i+1]?.beat??header.cycle);
    const fade=ticks(rule.fade);
    const beat=Math.max(Math.round((start+end)/2),start+fade);
    if(beat>=end)return source;
    const duration=Math.min(fade,end-beat);
    return insertAfter(rule,sceneText(beat/1e8,duration/1e8,roles.map(role=>rule[role].text)));
  }
  const removeScene=i=>i>0?removeStatement(scenes[i]):source;
  function setTimbre(enabled){
    if(timbre?.enabled)return replace([[timbre.enabled,String(enabled)]]);
    if(timbre){
      if(enabled)return source;
      const at=timbre.end-1;
      return source.slice(0,at)+', enabled: false'+source.slice(at);
    }
    if(!enabled||!lock||!harmony)return source;
    return insertAfter(harmony,'timbre(formants: 0.85, bass: 0.9, transients: 0.8, enabled: true)');
  }
  function addOverride(name,beat,value){
    if(!harmony)return source;
    return insertAfter(overrides.at(-1)??harmony,'key('+name+', at: '+beat+'beat, value: '+value+')');
  }
  const removeOverride=index=>removeStatement(overrides[index]);
  function tensionCue(cue){
    return 'on transition.tension { scatter: '+(cue?.scatter.text??'0.85')+', pull: '+(cue?.pull.text??'0.92')+' }';
  }
  function resolveCue(cue){
    return 'on transition.resolve { flash: '+(cue?.flash.text??'1')+', merge: '+(cue?.merge.text??'0.98')+' }';
  }
  function setTransition(enabled,prepare=false){
    if(enabled && counterpoint?.enabled?.text==='true' && (transition || (lock && phrase && harmony)))
      return carbonSyntax(replace([[counterpoint.enabled,'false']])).setTransition(true);
    if(transition?.enabled)return replace([[transition.enabled,String(enabled)]]);
    if(transition){
      if(enabled)return source;
      // Keep a trailing comment on its own property. Reuse the closing
      // brace's line only if the author put the block on one line.
      const end=transition.end-1,start=source.lastIndexOf('\n',end)+1;
      if(/^[ \t]*$/.test(source.slice(start,end)))
        return source.slice(0,start)+indentOf(transition.resolve)+'enabled: false'+nl+source.slice(start);
      return source.slice(0,transition.resolve.end)+' enabled: false'+source.slice(transition.resolve.end);
    }
    if((!enabled&&!prepare)||!lock||!phrase||!harmony)return source;
    const after=[harmony,timbre,phrase,pairs.at(-1),cues.at(-1),overrides.at(-1),lock]
      .filter(Boolean).sort((a,b)=>b.end-a.end)[0];
    const rule=[
      'transition('+lock.to.text+', to: '+lock.follower.text+') {',
      '  anticipate: 32beat','  duration: 16beat','  arrive: drop',
      '  harmony: '+harmony.mode.text,'  tension: gradual','  bass: exchange',
      '  resolve: native_key','  enabled: '+enabled,'}',tensionCue(),resolveCue()
    ];
    return insertAfter(after,rule.join(nl+indentOf(after)));
  }
  function setPad(i,slot,beat){
    if(!hotcues[i] || !Number.isInteger(slot) || slot<0 || slot>3)return source;
    const rule=hotcues[i][slot];
    if(beat===null)return removeStatement(rule);
    if(rule)return replace([[rule.at,beatText(beat)]]);
    const after=hotcues[i].filter(Boolean).at(-1)??keys[0];
    return insertAfter(after,'hotcue('+decks[i].name+', pad: '+(slot+1)+', at: '+beatText(beat)+'beat)');
  }
  // Replace the two source identifiers separately. A comment or a line
  // break between them is part of the user's score, even on a repatch.
  function setProjection(target,patch){
    const rule=projections.find(p=>p.target===target);
    if(patch===null)return removeStatement(rule);
    if(!rule){
      if(!patch.by)return source;
      const after=projections.at(-1)??reactions.at(-1)??routes.at(-1)??keys.at(-1);
      return insertAfter(after,'project('+target+', by: '+patch.by+', depth: '+(patch.depth??0.8)+')');
    }
    const edits=[];
    if(patch.by){
      const [bank,signal]=patch.by.split('.');
      edits.push([rule.by,bank],[rule.signal,signal]);
    }
    if(patch.depth!==undefined)edits.push([rule.depth,patch.depth]);
    return replace(edits);
  }
  function setBeatLoop(i,patch){
    const rule=beatloops[i];
    if(patch===null)return removeStatement(rule);
    if(rule)return replace(['at','length','enabled'].filter(k=>patch[k]!==undefined)
      .map(k=>[rule[k],beatText(patch[k])]));
    const {at=0,length=4,enabled=false}=patch;
    return insertAfter(hotcues[i].filter(Boolean).at(-1)??keys[0],
      'beatloop('+decks[i].name+', at: '+beatText(at)+'beat, length: '+length+'beat, enabled: '+enabled+')');
  }
  // Bind each relay to its role, irrespective of authoring order or leader.
  // Preview rules first. Handoff and Counterpoint keep their own enable keys.
  function setRelays(enabled){
    if(!enabled){
      let text=source;
      for(const role of roles.keys()){
        const syntax=carbonSyntax(text);
        text=syntax.removeStatement(syntax.relays[role]);
      }
      return text;
    }
    if(!stems.every(Boolean)||relays.some(Boolean))return source;
    if(!transition){
      const prepared=setTransition(false,true);
      return prepared===source?source:carbonSyntax(prepared).setRelays(true);
    }
    const length=Number(transition.duration.text);
    const fade=Math.min(1,length/8),window=Math.min(2,length/4);
    const lines=roles.map((role,i)=>{
      const at=length*[.5,.125,.75,.25][i];
      return 'relay('+role+', mode: auto, at: '+at+'beat, window: '+window+'beat, fade: '+fade+'beat)';
    });
    return insertAfter(transition,lines.join(nl+indentOf(transition)));
  }
  function setRelay(i,patch){
    const rule=relays[i];
    if(!Number.isInteger(i)||!rule)return source;
    return replace(['mode','at','window','fade'].filter(k=>patch[k]!==undefined)
      .map(k=>[rule[k],beatText(patch[k])]));
  }
  // Keep authored positions in beats. Shortening an overlap moves only
  // fades that would fall past its end, as one reversible edit.
  function setDuration(value){
    if(!transition)return source;
    const changes=[[transition.duration,value]],length=Number(value);
    if(Number.isInteger(length)&&length>=1)for(const rule of relays){
      if(!rule)continue;
      const fade=Number(rule.fade.text);
      if(fade>length)changes.push([rule.fade,length]);
      const latest=Math.max(0,length-fade);
      if(Number(rule.at.text)>latest+1e-9)
        changes.push([rule.at,beatText(Number(latest.toFixed(8)))]);
    }
    return replace(changes);
  }
  function setTransitionEffect(name,enabled,prior){
    if(!transition||!(name==='onTension'||name==='onResolve'))return source;
    const effect=name==='onTension'?onTension:onResolve;
    if(!enabled)return removeStatement(effect);
    const after=name==='onResolve' && onTension?onTension:transition;
    return effect?source:insertAfter(after,name==='onTension'?tensionCue(prior):resolveCue(prior));
  }
  function setPhrase(enabled){
    if(phrase?.enabled)return replace([[phrase.enabled,String(enabled)]]);
    if(phrase){
      if(enabled)return source;
      const at=phrase.end-1;
      return source.slice(0,at)+', enabled: false'+source.slice(at);
    }
    if(!enabled || !lock)return source;
    return insertAfter(lock,'phrase(length: 16beat, search: 32beat, confidence: 0.65, enabled: true)');
  }
  function setPair(kind,weight){
    if(!phrase)return source;
    const pair=pairs.find(p=>p.section.text===kind);
    return pair ? replace([[pair.weight,weight]]) :
      insertAfter(pairs.at(-1)??phrase,'pair('+kind+', weight: '+weight+')');
  }
  function addCue(name,kind,beat){
    if(!phrase)return source;
    return insertAfter(cues.at(-1)??pairs.at(-1)??phrase,'cue('+name+'.'+kind+', at: '+beat+'beat)');
  }
  // Edits are atomic. A switch of clock swaps the leader and follower
  // references in the same draft, retaining local names and formatting.
  function setMaster(leader,follower) {
    const edits=[[header.master,leader]];
    if(lock)edits.push([lock.to,leader],[lock.follower,follower]);
    if(transition)edits.push([transition.from,leader],[transition.to,follower]);
    return replace(edits);
  }
  function setLock(enabled,follower) {
    if(lock?.enabled)return replace([[lock.enabled,String(enabled)]]);
    if(lock){
      const at=lock.end-1;
      return source.slice(0,at)+', enabled: '+enabled+source.slice(at);
    }
    if(!enabled)return source;
    const at=header.bodyAt;
    const indent=source.slice(source.lastIndexOf('\n',header.start-1)+1,header.start).match(/^[ \t]*/)[0];
    return source.slice(0,at)+nl+indent+'  lock('+follower+', to: '+header.master.text+
      ', pitch: preserve, offset: 0beat, enabled: true)'+nl+source.slice(at);
  }
  function setGrid(deck,field,value){
    const d=decks[deck];
    const unit=field==='tempo'?'bpm':'ms';
    const text=value===''?'auto':value+unit;
    if(!d.tempo){
      const at=d.end-1;
      return source.slice(0,at)+', tempo: '+(field==='tempo'?text:'auto')+
        ', origin: '+(field==='origin'?text:'auto')+source.slice(at);
    }
    const changes=[[d[field],text]];
    const oldUnit=d[field+'Unit'];
    if(oldUnit)changes.push([oldUnit,'']);
    return replace(changes);
  }
  return {controls,setControl,gestures,setGestures,projections,setProjection,hotcues,beatloops,setPad,setBeatLoop,parts,partsNear,fieldEdit,sourceOffset,lineAt,keys,routes,reactions,decks,header,lock,pace,phrase,pairs,cues,harmony,overrides,setHarmony,addOverride,removeOverride,
    roles,stems,sidechains,setStem,setSidechain,
    counterpoint,scenes,setCounterpoint,setScene,insertScene,removeScene,
    conduct,arrangements,sections,choices,setConduct,setArrange,
    transition,onTension,onResolve,setTransition,setTransitionEffect,relays,setRelays,setRelay,setDuration,timbre,setTimbre,
    replace,insert,insertAfter,remove,removeStatement,setMaster,setLock,setGrid,setPhrase,setPair,addCue,removeCue};
}

export function installCarbonEditor(core,example,current,apply,getPhase,monitor,beforeOpen) {
  const dialog=document.getElementById('studio');
  const $=id=>document.getElementById('ce-'+id);
  const code=$('code'),highlight=$('highlight'),plot=$('plot'),routes=$('routing');
  const fields=['mix','pull','scatter'], inks=['#7adffc','#ff976f','#c2a1ff'];
  const stage=typeof installStagePatch==='function'?installStagePatch({
    core,dialog,read:()=>({draft,syntax}),commit:text=>checkedEdit(text),focus:followPatch
  }):null;
  const views=[...dialog.querySelectorAll('[data-view]')],lanes=[...dialog.querySelectorAll('[data-lane]')];
  const harmonyTab=views.find(el=>el.dataset.view==='harmony'),harmonies=$('harmony');
  const handoffTab=views.find(el=>el.dataset.view==='handoff'),handoff=$('handoff');
  const stemTab=views.find(el=>el.dataset.view==='stems'),stemPanel=$('stems');
  const sceneTab=views.find(el=>el.dataset.view==='scenes'),scenePanel=$('scenes');
  const scene=name=>$('scene-'+name);
  const conductTab=views.find(el=>el.dataset.view==='conduct'),conductPanel=$('conduct');
  const conduct=name=>$('conduct-'+name);
  let sectionIndex=0,relayIndex=0;
  let stemSlot=0,focusChain=false,sceneIndex=0;
  const timbreTab=views.find(el=>el.dataset.view==='timbre'),timbre=$('timbre');
  const phraseTab=views.find(el=>el.dataset.view==='phrases'),phrases=$('phrases');
  const narrow=matchMedia('(max-width:835px)');
  const undo=[],redo=[];
  let last='',draft,syntax,index=0,lane='mix',drag=null,phase=0,ticket=0;
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const pad=x=>String(x).padStart(2,'0');
  const round=x=>Math.round(x*1000)/1000;
  const label=(key)=>key[0].toUpperCase()+key.slice(1);
  const filename=()=>draft?.title==='Duplex'?'Carbon-Duplex.mleko':draft?.title==='Longplay'?'Carbon-Longplay.mleko':draft?.gestures||draft?.title==='Trace'?'Carbon-Trace.mleko':
    draft?.controls||draft?.title==='Port'?'Carbon-Port.mleko':draft?.projections||draft?.title==='Stage'?'Carbon-Stage.mleko':draft?.performance&&draft?.title==='Take'?'Carbon-Take.mleko':draft?.performance?'Carbon-Cue.mleko':draft?.relay?'Carbon-Relay.mleko':draft?.conduct?'Carbon-Conductor.mleko':draft?.counterpoint?'Carbon-Counterpoint.mleko':((draft?.title??'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,64)||'Carbon')+
    (draft?.stems?'-Stems':draft?.timbre?'-Timbre':draft?.transition?'-Handoff':draft?.harmony?'-Harmony':draft?.phrase?'-Phrase':draft?.lock?'-Lock':'')+'.mleko';
  // Keep marker references in source order. The playback plan can sort the
  // same events by beat, and a checked edit can move every token offset.
  const selectedMarker={cue:-1,key:-1};
  function bankFocus(view){
    if(view==='stage')return stage?.selected()??syntax.projections[0]??syntax.keys.at(-1);
    if(view==='patch')return syntax.routes[0]??syntax.reactions[0]??syntax.keys.at(-1);
    if(view==='phrases')return syntax.cues[selectedMarker.cue]??syntax.phrase??syntax.lock;
    if(view==='harmony')return syntax.overrides[selectedMarker.key]??syntax.harmony??syntax.lock;
    if(view==='handoff')return syntax.relays[relayIndex]??syntax.transition??syntax.counterpoint??syntax.harmony;
  }
  function focusMarker(kind,i,scroll=true){
    selectedMarker[kind]=i;
    for(const el of highlight.querySelectorAll('[data-marker="'+kind+'"]'))
      el.classList.toggle('is-selected',Number(el.dataset.slot)===i);
    if(!scroll||narrow.matches||!draft?.ok)return;
    const focus=bankFocus(dialog.dataset.panel);
    if(!focus)return;
    const line=syntax.lineAt(focus.start);
    code.scrollLeft=0;
    code.scrollTop=Math.max(0,line-5)*parseFloat(getComputedStyle(code).lineHeight);
    sync();
  }
  function panel(view){
    const from=dialog.dataset.panel;
    dialog.dataset.panel=view;
    views.forEach(el=>el.setAttribute('aria-pressed',el.dataset.view===view));
    $('timeline').hidden=view!=='timeline';
    handoff.hidden=view!=='handoff';
    stemPanel.hidden=view!=='stems';
    scenePanel.hidden=view!=='scenes';
    conductPanel.hidden=view!=='conduct';
    timbre.hidden=view!=='timbre';
    harmonies.hidden=view!=='harmony';
    routes.hidden=view!=='routing';
    $('patch').hidden=view!=='patch';
    if(view==='patch')patch?.();
    stage?.show(view);
    phrases.hidden=view!=='phrases';
    routes.parentElement.scrollTop=0;
    if(view==='routing' && draft?.ok)routing();
    if(view==='phrases' && draft?.ok)drawPhrases();
    if(view==='harmony' && draft?.ok)drawHarmony();
    if(view==='handoff' && draft?.ok)drawHandoff();
    if(view==='timbre' && draft?.ok)drawTimbre();
    if(view==='stems' && draft?.ok)drawStems();
    if(view==='scenes' && draft?.ok)drawScenes();
    if(view==='conduct' && draft?.ok)drawConduct();
    const showConduct=view==='conduct' || (view==='source' && from==='conduct');
    const showScenes=view==='scenes' || (view==='source' && from==='scenes');
    const showTone=view==='timbre' || (view==='source' && from==='timbre');
    const showStem=view==='stems' || (view==='source' && from==='stems');
    const focus=bankFocus(view==='source'?from:view)??(showTone?(syntax.timbre??syntax.harmony):
      showStem?stemFocus():showScenes?sceneFocus():showConduct?conductFocus():null);
    if(focus && draft?.ok && (!narrow.matches || view==='source')){
      const line=syntax.lineAt(focus.start);
      code.scrollTop=Math.max(0,line-(showConduct?8:showTone || showScenes?5:3))*parseFloat(getComputedStyle(code).lineHeight);
      code.scrollLeft=0;
    }
    rehearsal?.panel(view);
    if(narrow.matches)dialog.scrollTop=0;
    sync();
  }
  function warn(message){
    $('message').textContent=message;
    $('message').classList.add('ce-warning');
  }
  function sync(){
    highlight.scrollLeft=code.scrollLeft;
    highlight.scrollTop=code.scrollTop;
  }
  function push(snapshot){
    undo.push(snapshot);
    // Bound the text retained by the undo stack for multi-megabyte edits.
    let chars=0;
    for(let i=undo.length-1;i>=0;i--){
      chars+=undo[i].text.length;
      if(chars>64*1024*1024 || undo.length-i>100){undo.splice(0,i+1);break;}
    }
    redo.length=0;
  }
  function snapshot(){
    return {text:last,index,lane,stemSlot,focusChain,sceneIndex,sectionIndex,relayIndex};
  }
  function render(){
    syntax=carbonSyntax(last,draft.ok);
    const frag=document.createDocumentFragment();
    const marked=new Map([...syntax.routes,...syntax.reactions,...syntax.projections,syntax.phrase,...syntax.pairs,...syntax.cues,syntax.harmony,...syntax.overrides,
      syntax.transition,syntax.onTension,syntax.onResolve,...syntax.relays,syntax.timbre,...syntax.stems,...syntax.sidechains,syntax.counterpoint,...syntax.scenes,
      syntax.conduct,...syntax.arrangements].filter(Boolean).map(t=>[t.start,t]));
    let parent=frag,end=-1;
    for(const {text,kind,start} of syntax.parts){
      if(start>=end)parent=frag;
      const rule=marked.get(start);
      if(rule){
        parent=document.createElement('span');
        end=rule.end;
        if(syntax.routes.includes(rule)||syntax.reactions.includes(rule))parent.dataset.patch=rule.start;
        else if(rule.kind==='project'){
          parent.dataset.projection=rule.start;
          parent.classList.toggle('is-selected',stage?.selected()===rule);
        }
        else if(rule.kind==='cue'||rule.kind==='key'){
          const slot=(rule.kind==='cue'?syntax.cues:syntax.overrides).indexOf(rule);
          parent.dataset.marker=rule.kind;
          parent.dataset.slot=slot;
          parent.classList.toggle('is-selected',slot===selectedMarker[rule.kind]);
        }
        else if(rule.kind==='relay'){
          parent.dataset.policy='handoff';
          parent.dataset.relay=rule.index;
          parent.classList.toggle('is-selected',rule.index===relayIndex);
        }
        else if(['phrase','pair','harmony','transition','on'].includes(rule.kind)){
          parent.dataset.policy=rule.kind==='pair'||rule.kind==='phrase'?'phrases':
            rule.kind==='harmony'?'harmony':'handoff';
        }
        else if(rule.kind==='timbre')parent.className='ce-timbre-rule';
        else if(rule.kind==='counterpoint')parent.className='ce-counterpoint-rule';
        else if(rule.kind==='conduct')parent.className='ce-conduct-rule';
        else if(rule.kind==='arrange'){
          parent.className='ce-arrange-rule';
          parent.dataset.section=rule.index;
          parent.classList.toggle('is-selected',rule.index===sectionIndex);
        }
        else if(rule.kind==='scene'){
          parent.className='ce-scene-rule';
          parent.dataset.scene=rule.index;
          parent.classList.toggle('is-selected',rule.index===sceneIndex);
        }
        else{
          parent.className='ce-stem-rule';
          parent.dataset.stem=rule.slot;
          parent.classList.toggle('is-selected',rule.slot===stemSlot);
        }
        frag.append(parent);
      }
      if(!kind){parent.append(text);continue;}
      const span=document.createElement('span');
      span.className=kind;span.textContent=text;parent.append(span);
    }
    highlight.replaceChildren(frag,'\n');sync();
    $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
    $('patch').disabled=$('timeline').disabled=routes.disabled=phrases.disabled=harmonies.disabled=handoff.disabled=timbre.disabled=stemPanel.disabled=scenePanel.disabled=conductPanel.disabled=$('apply').disabled=$('save').disabled=!draft.ok;
    $('filename').textContent=filename();
    $('status').textContent=draft.ok?'Checked · Blood':'Check score';
    $('message').classList.remove('ce-warning');
    $('message').textContent=draft.ok?
      'Changes stay in the editor until you apply the score. Saving exports the rules without audio.':
      (draft.line?'Line '+draft.line+', column '+draft.column+' · ':'')+draft.message;
    dialog.classList.toggle('ce-invalid',!draft.ok);
    stage?.refresh();
    if(!draft.ok){
      if(narrow.matches && dialog.dataset.panel!=='source')panel('source');
      return;
    }
    harmonyTab.hidden=!draft.lock;
    stemTab.hidden=!draft.lock;
    if(stemTab.hidden && !stemPanel.hidden)panel('routing');
    conductTab.hidden=!draft.counterpoint;
    if(conductTab.hidden && !conductPanel.hidden)panel('routing');
    sceneTab.hidden=!draft.stems?.every(s=>s.declared);
    if(sceneTab.hidden && !scenePanel.hidden)panel('routing');
    sceneIndex=clamp(sceneIndex,0,Math.max(0,syntax.scenes.length-1));
    timbreTab.hidden=!(draft.lock && draft.harmony);
    if(timbreTab.hidden && !timbre.hidden)panel('routing');
    handoffTab.hidden=!(draft.lock && draft.phrase && draft.harmony);
    if(handoffTab.hidden&&!handoff.hidden)panel('routing');
    if(harmonyTab.hidden&&!harmonies.hidden)panel('routing');
    phraseTab.hidden=!draft.lock;
    if(phraseTab.hidden && !phrases.hidden)panel('routing');
    const select=$('master');
    select.replaceChildren(...draft.decks.map(({name},i)=>new Option(name,i)));
    select.value=draft.master;
    $('cycle').value=draft.cycle;
    index=clamp(index,0,draft.keys.length-1);
    draw();
    if(!routes.hidden)routing();
    if(!phrases.hidden)drawPhrases();
    if(!harmonies.hidden)drawHarmony();
    if(!handoff.hidden)drawHandoff();
    if(!timbre.hidden)drawTimbre();
    if(!stemPanel.hidden)drawStems();
    if(!conductPanel.hidden)drawConduct();
    if(!scenePanel.hidden)drawScenes();
    else markScene();
  }
  function change(text,{record=true,requireValid=false,fromField=false,select=index,sceneAt=sceneIndex,sectionAt=sectionIndex}={}){
    const checked=core.check(text);
    if(requireValid && !checked.ok){
      render();assist?.refresh();warn(checked.message);
      if(narrow.matches)$('message').scrollIntoView({block:'center'});
      return false;
    }
    if(record && text!==last)push(snapshot());
    last=text;draft=checked;index=select;sceneIndex=sceneAt;sectionIndex=sectionAt;
    if(!fromField && code.value!==text){
      const {scrollLeft,scrollTop}=code;
      code.value=text;
      code.scrollTop=scrollTop;code.scrollLeft=scrollLeft;
    }
    render();
    if(!$('patch').hidden)patch?.();
    rehearsal?.refresh();
    assist?.refresh();
    return true;
  }
  function update(token,value){
    if(!draft?.ok||!token)return;
    change(syntax.replace([[token,value]]),{requireValid:true});
  }
  function draw(){
    const {keys,cycle}=draft,key=keys[index],n=keys.length;
    const x=b=>42+338*b/cycle,y=v=>170-148*v;
    $('counter').textContent=pad(index+1)+' / '+pad(n);
    $('prev').disabled=$('next').disabled=n===1;
    $('add').disabled=n>=64;
    $('delete').disabled=$('beat').disabled=index===0;
    $('beat').max=cycle;
    for(const k of ['beat',...fields])$(k).value=key[k];
    for(const el of lanes)el.setAttribute('aria-pressed',el.dataset.lane===lane);
    const body=[];
    const svg=(type,attrs,text)=>{
      const el=document.createElementNS('http://www.w3.org/2000/svg',type);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      if(text!==undefined)el.textContent=text;
      body.push(el);
    };
    for(let i=0;i<=4;i++){
      const x0=x(cycle*i/4),y0=y(i/4);
      svg('path',{d:'M'+x0+' 22V170 M42 '+y0+'H380',stroke:'#1f2a3c'});
      svg('text',{x:x0,y:194,fill:'#9caabd','text-anchor':'middle'},cycle*i/4);
      if(!(i%2))svg('text',{x:29,y:y0+4,fill:'#9caabd','text-anchor':'end'},i/4);
    }
    // A cubic Bézier with 1/3 and 2/3 control times and level tangents
    // gives Blood's smoothstep curve, including the wrap back to key 0.
    for(const field of [...fields.filter(f=>f!==lane),lane]){
      const colour=inks[fields.indexOf(field)];
      let d='M42 '+y(keys[0][field]);
      for(let j=0;j<n;j++){
        const a=keys[j], b=keys[(j+1)%n];
        const from=x(a.beat),to=x(j===n-1?cycle:b.beat),step=(to-from)/3;
        d+=' C'+(from+step)+' '+y(a[field])+' '+(to-step)+' '+y(b[field])+' '+to+' '+y(b[field]);
      }
      if(lane===field)svg('path',{d:d+'V170 H42 Z',fill:colour,opacity:.08});
      svg('path',{d,stroke:colour,fill:'none','stroke-width':field===lane?2.4:1.4,opacity:field===lane?1:.38});
    }
    svg('path',{'data-head':'line',d:'M'+x(cycle*phase)+' 13V171',stroke:'#fff2df',opacity:.68,'stroke-dasharray':'3 4'});
    svg('path',{'data-head':'arrow',d:'M'+(x(cycle*phase)-4)+' 9h8l-4 6Z',fill:'#fff2df'});
    const colour=inks[fields.indexOf(lane)];
    for(let i=0;i<n;i++){
      const pos={cx:x(keys[i].beat),cy:y(keys[i][lane])};
      if(i===index)svg('circle',{...pos,r:12,fill:colour,opacity:.2});
      svg('circle',{...pos,r:i===index?6:4.8,stroke:colour,'stroke-width':2,fill:i===index?colour:'#0a101d'});
      svg('circle',{...pos,r:12,fill:'transparent','data-index':i});
    }
    plot.replaceChildren(...body);
    rehearsal?.plotChanged();
  }
  function choose(i) {
    index=(i+draft.keys.length)%draft.keys.length;
    draw();
    if(!narrow.matches){
      const line=syntax.lineAt(syntax.keys[index].start);
      const h=parseFloat(getComputedStyle(code).lineHeight);
      const top=h*(line-1);
      if(top<code.scrollTop || top+2*h>code.scrollTop+code.clientHeight)
        code.scrollTop=Math.max(0,top-code.clientHeight*.4);
      sync();
    }
  }
  plot.onpointerdown=e=>{
    const i=e.target.getAttribute('data-index');
    if(!draft?.ok || i===null || !e.isPrimary || e.button!==0)return;
    e.preventDefault();
    choose(+i);
    plot.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,snapshot:snapshot(),saved:false};
  };
  plot.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.id||!draft.ok)return;
    if(!drag.saved && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<3)return;
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(plot.getScreenCTM().inverse());
    const {keys,cycle}=draft,k=syntax.keys[index];
    const changes=[[k[lane],round(clamp((170-pt.y)/148,0,1))]];
    if(index){
      const scale=e.altKey?1000:1/(rehearsal?.snap??.25);
      const left=Math.floor(keys[index-1].beat*scale)+1;
      const right=Math.ceil((keys[index+1]?.beat??cycle)*scale)-1;
      if(left<=right)changes.push([k.beat,clamp(Math.round((pt.x-42)/338*cycle*scale),left,right)/scale]);
    }
    const next=syntax.replace(changes);
    if(next===last)return;
    if(!drag.saved){push(drag.snapshot);drag.saved=true;}
    change(next,{record:false,requireValid:true});
  };
  plot.onlostpointercapture=plot.onpointerup=plot.onpointercancel=()=>{drag=null;};
  $('prev').onclick=()=>choose(index-1);
  $('next').onclick=()=>choose(index+1);
  $('delete').onclick=()=>{
    if(index)change(syntax.remove(index),{select:index-1,requireValid:true});
  };
  $('add').onclick=()=>{
    const a=draft.keys[index],b=draft.keys[index+1]??draft.keys[0];
    const point={beat:round((a.beat+(b.beat||draft.cycle))/2)};
    for(const field of fields)point[field]=round((a[field]+b[field])/2);
    change(syntax.insert(index,point),{select:index+1,requireValid:true});
  };
  for(const el of views)el.onclick=()=>panel(el.dataset.view);
  for(const el of lanes)el.onclick=()=>{if(rehearsal?.finish(true)===false)return;lane=el.dataset.lane;draw();};
  for(const id of ['beat',...fields]){
    $(id).onchange=e=>update(syntax.keys[index]?.[id],e.target.value);
  }
  $('master').onchange=e=>{
    const leader=+e.target.value;
    change(syntax.setMaster(draft.decks[leader].name,draft.decks[1-leader].name),{requireValid:true});
  };
  $('cycle').onchange=e=>update(syntax.header.cycle,e.target.value);

  const kinds=['buildup','drop','breakdown'];
  const checkedEdit=text=>change(text,{requireValid:true});
  const read=()=>({text:last,syntax,draft,index,lane,sectionIndex});
  const assist=typeof installScoreAssist==='function'?installScoreAssist({
    read,replace:text=>change(text),current,visual:stage?core:null
  }):null;
  function followPatch(rule){
    if(!rule || narrow.matches || !draft?.ok)return;
    const line=syntax.lineAt(rule.start);
    code.scrollTop=Math.max(0,line-4)*parseFloat(getComputedStyle(code).lineHeight);
    code.scrollLeft=0;
    sync();
    const tag=rule.kind==='project'?'projection':'patch';
    for(const row of highlight.querySelectorAll('[data-'+tag+']'))
      row.classList.toggle('is-selected',+row.dataset[tag]===rule.start);
  }
  const patch=typeof installPatchBay==='function'?installPatchBay({
    read:()=>draft?.ok?draft:undefined,syntax:()=>syntax,commit:checkedEdit,focus:followPatch
  }):null;
  if(patch)views.find(el=>el.dataset.view==='patch').hidden=false;
  const rehearsal=monitor?installRehearsal({
    read,monitor,core,warn,commit:checkedEdit,
    reveal:()=>{
      if(dialog.dataset.panel!=='patch'||!draft?.ok)return;
      const at=highlight.querySelector('[data-patch].is-selected')?.dataset.patch;
      followPatch([...syntax.routes,...syntax.reactions].find(r=>r.start===Number(at))??bankFocus('patch'));
    },
    record:(text,beat)=>{
      const i=carbonSyntax(text).keys.findIndex(k=>Number(k.beat.text)===beat);
      const ok=change(text,{select:Math.max(0,i),requireValid:true});
      if(ok)choose(index);
      return ok;
    },
    follow:section=>{sectionIndex=section;drawConduct();followConduct();}
  }):null;
  
  const stem=name=>$('stem-'+name);
  const stemFocus=()=>(focusChain && syntax?.sidechains[stemSlot]) || syntax?.stems[stemSlot] || syntax?.lock;
  function followStem(){
    if(narrow.matches || !draft.ok || !stemFocus())return;
    const line=syntax.lineAt(stemFocus().start);
    code.scrollTop=Math.max(0,line-4)*parseFloat(getComputedStyle(code).lineHeight);
    code.scrollLeft=0;
    sync();
  }
  function markStem(){
    for(const el of highlight.querySelectorAll('[data-stem]'))
      el.classList.toggle('is-selected',Number(el.dataset.stem)===stemSlot);
  }
  function drawStems(){
    const deck=stemSlot>>2,item=draft.stems?.[stemSlot];
    stemPanel.style.setProperty('--stem-ink',draft.decks[deck].ink);
    stem('deck').replaceChildren(...draft.decks.map((d,i)=>new Option((i?'B':'A')+' · '+d.name,i)));
    stem('deck').value=deck;
    stem('role').replaceChildren(...syntax.roles.map(r=>new Option(label(r),r)));
    stem('role').value=syntax.roles[stemSlot%4];
    markStem();
    stem('empty').hidden=!!item?.declared;
    stem('settings').hidden=!item?.declared;
    if(!item?.declared)return;
    for(const k of ['mute','solo'])stem(k).setAttribute('aria-pressed',item[k]);
    stem('status').textContent=item.mute?'Muted on this deck, even while solo is on.':
      item.solo?'Only soloed stems play on this deck.':'Solo isolates stems on this deck. Mute takes priority.';
    stem('motion').value=item.motion;
    for(const shape of stem('picture').querySelectorAll('[data-shape]'))
      shape.toggleAttribute('hidden',shape.dataset.shape!==item.motion);
    const others=draft.stems.flatMap((s,i)=>i!==stemSlot && s.declared?
      [new Option((s.deck?'B':'A')+' · '+label(s.role),i)]:[]);
    stem('by').replaceChildren(new Option('Off',-1),...others);
    stem('by').value=item.by;
    stem('by').disabled=!others.length;
    stem('duck-group').hidden=item.by<0;
    const from=draft.stems[item.by];
    stem('hint').textContent=from?
      'Lower '+item.role+' on '+(deck?'B':'A')+' as the '+from.role+' level on '+(from.deck?'B':'A')+' rises.':
      others.length?'Choose another stem to lower this one as it gets louder.':'Add another stem to use it as a sidechain.';
    for(const k of ['gain','depth','duck']){
      const token=k==='duck'?syntax.sidechains[stemSlot]?.depth:syntax.stems[stemSlot][k];
      stem(k).value=stem(k+'-range').value=token?.text??0;
    }
  }
  function selectStem(){
    stemSlot=Number(stem('deck').value)*4+syntax.roles.indexOf(stem('role').value);
    focusChain=false;drawStems();followStem();
  }
  stem('deck').onchange=stem('role').onchange=selectStem;
  function editStem(text,chain=false){
    if(!checkedEdit(text))return;
    focusChain=chain;followStem();
  }
  stem('add').onclick=()=>editStem(syntax.setStem(stemSlot));
  for(const key of ['mute','solo'])
    stem(key).onclick=()=>editStem(syntax.setStem(stemSlot,{[key]:!draft.stems[stemSlot][key]}));
  stem('motion').onchange=e=>editStem(syntax.setStem(stemSlot,{motion:e.target.value}));
  stem('by').onchange=e=>editStem(syntax.setSidechain(stemSlot,Number(e.target.value)),true);
  for(const [key,title] of [['gain','Level'],['depth','Visual depth'],['duck','Duck depth']]){
    const input=document.createElement('input'),slider=document.createElement('input');
    const opts={min:0,max:1,step:key==='gain' ? .001 : .01},id='ce-stem-'+key;
    Object.assign(input,opts,{type:'number',id});
    Object.assign(slider,opts,{type:'range',id:id+'-range'});
    slider.setAttribute('aria-label',title);
    slider.oninput=()=>{input.value=slider.value;};
    slider.onchange=input.onchange=e=>{
      if(key==='duck')editStem(syntax.setSidechain(stemSlot,draft.stems[stemSlot].by,e.target.value),true);
      else editStem(syntax.setStem(stemSlot,{[key]:e.target.value}));
    };
    stem(key+'-controls').append(slider,input);
  }

  const sceneFocus=()=>syntax.scenes[sceneIndex]??syntax.counterpoint??syntax.stems.at(-1);
  function followScene(){
    if(narrow.matches || !sceneFocus())return;
    const line=syntax.lineAt(sceneFocus().start);
    code.scrollTop=Math.max(0,line-4)*parseFloat(getComputedStyle(code).lineHeight);
    code.scrollLeft=0;
    sync();
  }
  function markScene(){
    for(const el of highlight.querySelectorAll('.ce-scene-rule'))
      el.classList.toggle('is-selected',Number(el.dataset.scene)===sceneIndex);
  }
  function selectScene(){
    markScene();
    const scenes=draft.counterpoint.scenes,point=scenes[sceneIndex];
    const end=scenes[sceneIndex+1]?.beat??draft.cycle;
    scene('counter').textContent='Scene '+pad(sceneIndex+1)+' / '+pad(scenes.length);
    scene('delete').disabled=scene('beat').disabled=sceneIndex===0;
    scene('beat').min=scenes[sceneIndex-1]?.beat??0;
    scene('beat').max=end;
    scene('beat').value=syntax.scenes[sceneIndex].beat.text;
    scene('fade').value=syntax.scenes[sceneIndex].fade.text;
    scene('fade').max=(end-point.beat).toFixed(8);
    scene('add').disabled=syntax.insertScene(sceneIndex)===last;
    const full=scenes.length===16;
    scene('hint').textContent=full?'This cycle has all 16 scenes.':
      scene('add').disabled?'Shorten the fade or make room before beat '+end+' to add a scene.':
      'Pick a source in each cell. The fade starts on the selected beat and must finish by beat '+end+'.';
    const rows=scene('rows').children;
    for(let i=0;i<scenes.length;i++){
      rows[i].classList.toggle('is-selected',i===sceneIndex);
      rows[i].firstElementChild.setAttribute('aria-pressed',i===sceneIndex);
      scene('strip').children[i].classList.toggle('is-selected',i===sceneIndex);
    }
    // Keep the selected row in view without scrolling the whole dialog.
    const grid=scene('grid'),row=rows[sceneIndex],top=row.offsetTop-grid.firstElementChild.offsetHeight;
    if(top<grid.scrollTop)grid.scrollTop=top;
    else if(row.offsetTop+row.offsetHeight>grid.scrollTop+grid.clientHeight)
      grid.scrollTop=row.offsetTop+row.offsetHeight-grid.clientHeight;
  }
  function drawScenes(){
    const cp=draft.counterpoint;
    scene('enabled').setAttribute('aria-pressed',!!cp?.enabled);
    scene('enabled').textContent=cp?.enabled?'On':'Off';
    scene('status').textContent=draft.transition?.enabled?'Enabling Counterpoint bypasses Handoff.':
      !cp?'Enable to build a scene from both decks.':
      !cp.enabled?'Bypassed · mix keys play instead of scenes.':
      draft.conduct?.enabled?'Conductor uses these sources for Scene choices.':
      draft.cycle+' beats · scenes replace mix keys';
    scene('settings').hidden=!cp;
    if(!cp)return;
    const {scenes}=cp;
    const names=draft.decks.map(d=>d.name).concat(['both','rest']);
    const colours=draft.decks.map(d=>d.ink).concat(['#c6aaff','#293447']);
    for(const [i,k] of ['a','b'].entries()){
      scenePanel.style.setProperty('--deck-'+k,colours[i]);
      scene(k).textContent=k.toUpperCase()+' · '+names[i];
      scene(k).title=names[i];
    }
    const rows=[],strip=[],active=document.activeElement,grid=scene('grid');
    const saved=grid.scrollTop;
    for(const [i,point] of scenes.entries()){
      const row=document.createElement('div'),button=document.createElement('button');
      row.className='ce-scene-line';
      button.type='button';button.dataset.scene=i;button.textContent=point.beat;
      button.setAttribute('aria-label','Scene '+(i+1)+' at beat '+point.beat);
      button.title='Edit scene '+(i+1)+' at beat '+point.beat;
      row.append(button);
      // One bar per scene, proportional to its duration. The four
      // traces crossfade from the previous sources, including the wrap.
      const bar=document.createElement('span');
      const span=(scenes[i+1]?.beat??draft.cycle)-point.beat;
      bar.style.width=(100*span/draft.cycle)+'%';
      const previous=scenes.at(i-1);
      for(const [j,role] of syntax.roles.entries()){
        const select=document.createElement('select'),v=point.sources[j];
        select.dataset.scene=i;select.dataset.role=role;select.dataset.source=v;
        select.setAttribute('aria-label',label(role)+' at beat '+point.beat);
        select.title=label(role)+' · '+names[v];
        for(const [n,name] of ['A','B','Both','Rest'].entries()){
          const option=new Option(name,n);
          option.setAttribute('aria-label',names[n]);
          select.add(option);
        }
        select.value=v;
        row.append(select);
        const trace=document.createElement('i');
        trace.style.background='linear-gradient(to right,'+colours[previous.sources[j]]+','+
          colours[v]+' '+(100*point.fade/span)+'%)';
        bar.append(trace);
      }
      strip.push(bar);
      rows.push(row);
    }
    scene('strip').replaceChildren(...strip);
    scene('rows').replaceChildren(...rows);
    grid.scrollTop=saved;
    selectScene();
    if(active?.dataset.role && active.dataset.scene!==undefined)
      rows[+active.dataset.scene]?.children[1+syntax.roles.indexOf(active.dataset.role)]?.focus({preventScroll:true});
  }
  function editScene(text,sceneAt=sceneIndex){
    if(!change(text,{requireValid:true,sceneAt}))return false;
    followScene();return true;
  }
  scene('enabled').onclick=()=>editScene(syntax.setCounterpoint(!draft.counterpoint?.enabled));
  scene('rows').onclick=e=>{
    if(e.target.tagName!=='BUTTON')return;
    sceneIndex=Number(e.target.dataset.scene);
    selectScene();followScene();
  };
  scene('rows').onchange=e=>{
    const {scene,role}=e.target.dataset;
    editScene(syntax.setScene(Number(scene),{[role]:Number(e.target.value)}),Number(scene));
  };
  scene('add').onclick=()=>editScene(syntax.insertScene(sceneIndex),sceneIndex+1);
  scene('delete').onclick=()=>editScene(syntax.removeScene(sceneIndex),sceneIndex-1);
  for(const key of ['beat','fade'])
    scene(key).onchange=e=>editScene(syntax.setScene(sceneIndex,{[key]:e.target.value}));

  // Edit the policy, never the current audio-dependent choices. The same
  // row positions refer to the same sections regardless of source order.
  const conductFocus=()=>syntax.arrangements[sectionIndex]??syntax.conduct??syntax.counterpoint;
  function followConduct(){
    if(narrow.matches||!conductFocus())return;
    const line=syntax.lineAt(conductFocus().start);
    code.scrollTop=Math.max(0,line-8)*parseFloat(getComputedStyle(code).lineHeight);
    code.scrollLeft=0;
    sync();
  }
  function markConduct(){
    for(const el of highlight.querySelectorAll('.ce-arrange-rule'))
      el.classList.toggle('is-selected',Number(el.dataset.section)===sectionIndex);
  }
  function editConduct(text,sectionAt=sectionIndex){
    if(change(text,{requireValid:true,sectionAt}))followConduct();
  }
  conduct('enabled').onclick=()=>editConduct(syntax.setConduct({enabled:!draft.conduct?.enabled}));
  for(const key of ['every','fade','confidence']){
    conduct(key).onchange=e=>editConduct(syntax.setConduct({[key]:e.target.value}));
  }
  conduct('priority-range').oninput=e=>{conduct('priority').value=e.target.value;};
  conduct('priority-range').onchange=conduct('priority').onchange=e=>
    editConduct(syntax.setArrange(sectionIndex,{priority:e.target.value}));
  function makeRuleRows(){
    for(const [i,name] of syntax.sections.entries()){
      const row=document.createElement('div'),button=document.createElement('button');
      row.className='ce-arrange-line';
      button.type='button';button.dataset.section=i;
      button.textContent=label(name);
      button.onclick=()=>{sectionIndex=i;drawConduct();followConduct();};
      row.append(button);
      for(const role of syntax.roles){
        const field=document.createElement('select');
        field.dataset.role=role;field.dataset.section=i;
        field.setAttribute('aria-label',label(name)+' · '+label(role));
        for(const [n,choice] of ['A','B','Both','Rest','Auto','Focus','Other','Scene'].entries())
          field.add(new Option(choice,n));
        field.onchange=()=>editConduct(syntax.setArrange(i,{[role]:Number(field.value)}),i);
        row.append(field);
      }
      conduct('rows').append(row);
    }
  }
  function drawConduct(){
    const policy=draft.conduct,active=!!policy?.enabled;
    conduct('enabled').setAttribute('aria-pressed',active);
    conduct('enabled').textContent=active?'On':'Off';
    conduct('status').textContent=!draft.counterpoint.enabled?'Enable Counterpoint in Scenes to hear these rules.':
      !policy?'Enable to choose parts as the music changes.':
      !active?'Bypassed · use fixed scenes.':
      'Compare both decks every '+policy.every+(policy.every===1?' beat.':' beats.');
    conduct('settings').hidden=!policy;
    if(!policy)return;
    for(const key of ['every','fade','confidence'])conduct(key).value=syntax.conduct[key].text;
    conduct('fade').max=policy.every;
    const rows=conduct('rows');
    if(!rows.childElementCount)makeRuleRows();
    const colours=[...draft.decks.map(d=>d.ink),'#c9b5ff','#a0adc5','#8be6c5','#ffb2d9','#ffdb93','#bbceff'];
    for(const [i,rule] of policy.rules.entries()){
      const row=rows.children[i],button=row.firstElementChild;
      button.setAttribute('aria-pressed',i===sectionIndex);
      button.title=label(rule.section)+' · Priority '+rule.priority;
      button.style.setProperty('--priority',(100*rule.priority)+'%');
      row.classList.toggle('is-selected',i===sectionIndex);
      rule.sources.forEach((source,k)=>{
        const field=row.children[k+1];
        field.value=source;field.dataset.source=source;
        field.style.setProperty('--cell',colours[source]);
        field.title=label(rule.section)+' · '+label(syntax.roles[k])+' · '+syntax.choices[source];
        for(let d=0;d<2;d++)field.options[d].setAttribute('aria-label',draft.decks[d].name);
      });
    }
    conduct('label').textContent=label(syntax.sections[sectionIndex])+' priority';
    conduct('priority').value=syntax.arrangements[sectionIndex].priority.text;
    conduct('priority-range').value=conduct('priority').value;
    conduct('hint').textContent=sectionIndex===0?
      'A section must match or exceed Flow priority and meet the confidence threshold to take over.':
      'When sections overlap, the highest priority wins among those that meet the confidence threshold.';
    markConduct();
  }

  const toneKeys=['formants','bass','transients'];
  const tone=name=>$('timbre-'+name);
  tone('enabled').onclick=()=>checkedEdit(syntax.setTimbre(!draft.timbre?.enabled));
  for(const key of toneKeys){
    const row=document.createElement('div');
    const field=document.createElement('input'),slider=document.createElement('input');
    const id='ce-timbre-'+key;
    Object.assign(field,{type:'number',min:0,max:1,step:0.001,id});
    Object.assign(slider,{type:'range',min:0,max:1,step:0.001,id:id+'-range'});
    slider.setAttribute('aria-label',label(key)+' strength');
    for(const el of [field,slider])el.setAttribute('aria-describedby',id+'-hint');
    slider.oninput=()=>{field.value=slider.value;};
    field.onchange=slider.onchange=e=>update(syntax.timbre[key],e.target.value);
    row.append(slider,field);
    tone(key+'-hint').before(row);
  }
  function drawTimbre(){
    const t=draft.timbre;
    tone('enabled').setAttribute('aria-pressed',!!t?.enabled);
    tone('enabled').textContent=t?.enabled?'On':'Off';
    tone('status').textContent=!draft.lock.enabled || !draft.harmony.enabled?
      'Enable beat and key lock to use Timbre.':!t?'Enable to shape both decks.':
      !t.enabled?'Bypassed · settings saved in the score.':'Both decks · 0 off to 1 full strength';
    tone('settings').hidden=!t;
    if(t)for(const key of toneKeys){
      tone(key).value=syntax.timbre[key].text;
      tone(key+'-range').value=syntax.timbre[key].text;
    }
  }
  const control=name=>$('handoff-'+name);
  const mutedCues=new Map();
  let handoffDraft;
  function changeHandoff(text){
    const first=!draft.transition;
    if(!checkedEdit(text))return false;
    if(first && draft.transition && !narrow.matches){
      const line=syntax.lineAt(syntax.transition.start);
      code.scrollLeft=0;
      code.scrollTop=Math.max(0,line-3)*parseFloat(getComputedStyle(code).lineHeight);
      sync();
    }
    return true;
  }
  const policy=['anticipate','duration','arrive','harmony','tension','bass','resolve'];
  const effects=[['onTension','tension',['scatter','pull']],['onResolve','resolve',['flash','merge']]];
  control('enabled').onclick=()=>changeHandoff(syntax.setTransition(!draft.transition?.enabled));
  for(const key of policy)control(key).onchange=e=>changeHandoff(key==='duration'?
    handoffDraft.setDuration(e.target.value):handoffDraft.replace([[handoffDraft.transition[key],e.target.value]]));
  function markRelay(scroll=false){
    for(const el of highlight.querySelectorAll('[data-relay]'))
      el.classList.toggle('is-selected',Number(el.dataset.relay)===relayIndex);
    if(!scroll||narrow.matches)return;
    const rule=bankFocus('handoff');
    if(!rule)return;
    const line=syntax.lineAt(rule.start);
    code.scrollLeft=0;
    code.scrollTop=Math.max(0,line-4)*parseFloat(getComputedStyle(code).lineHeight);
    sync();
  }
  control('relay').onclick=()=>{
    if(changeHandoff(syntax.setRelays(!draft.relay)))markRelay(true);
  };
  control('relay-role').onchange=e=>{
    relayIndex=syntax.roles.indexOf(e.target.value);
    drawHandoff();markRelay(true);
  };
  for(const key of ['mode','at','window','fade'])control('relay-'+key).onchange=e=>{
    if(changeHandoff(syntax.setRelay(relayIndex,{[key]:e.target.value})))markRelay(true);
  };
  function drawRelay(t){
    const present=!!draft.relay;
    const button=control('relay');
    button.textContent=present?'Remove relay':'Add relay';
    button.disabled=!draft.stems?.every(d=>d.declared);
    control('relay-settings').hidden=!present;
    control('bass').parentElement.hidden=present;
    if(!present)return;
    const rule=syntax.relays[relayIndex];
    const data=draft.relay[relayIndex];
    control('relay-role').value=syntax.roles[relayIndex];
    for(const key of ['mode','at','window','fade'])control('relay-'+key).value=rule[key].text;
    control('relay-at').max=Number((t.duration-data.fade).toFixed(8));
    control('relay-fade').max=Number((t.duration-data.at).toFixed(8));
    control('relay-window').disabled=data.mode==='fixed';
    const hint={
      auto:'Choose the timing and fade shape from both recordings.',
      space:'Look for a gap so the parts overlap less.',
      impact:'Place the transfer near a strong attack.',
      blend:'Look for an even, sustained overlap.',
      fixed:'Start exactly on the written beat and ignore the search window.'
    };
    control('relay-hint').textContent=hint[data.mode];
  }
  for(const [name,,fields] of effects){
    control(name).onclick=()=>{
      const cue=handoffDraft[name];
      if(changeHandoff(handoffDraft.setTransitionEffect(name,!cue,mutedCues.get(name))) && cue)
        mutedCues.set(name,cue);
    };
    for(const key of fields)control(key).onchange=e=>changeHandoff(handoffDraft.replace([[handoffDraft[name][key],e.target.value]]));
  }
  function drawHandoff(){
    // Show an editable preview before a transition exists. Generate it
    // through the same checked syntax path. Browsing leaves the score alone.
    // The first dial edit inserts a bypassed block without disabling scenes.
    let t=draft.transition;
    handoffDraft=syntax;
    if(!t && document.body.classList.contains('withHardware')){
      const candidate=syntax.setTransition(false,true);
      const checked=core.check(candidate);
      if(checked.ok && checked.transition){
        handoffDraft=carbonSyntax(candidate);
        t=checked.transition;
      }
    }
    const toggle=(id,active)=>{
      control(id).setAttribute('aria-pressed',!!active);
      control(id).textContent=active?'On':'Off';
    };
    toggle('enabled',t?.enabled);
    const ready=draft.lock.enabled && draft.phrase.enabled && draft.harmony.enabled;
    control('status').textContent=draft.counterpoint?.enabled?'Enabling Handoff bypasses Counterpoint.':!ready?'Enable beat, phrase and key lock to hand over.':
      !t?.enabled?'Enable to pass the lead at a matched section.':
      draft.phrase.weights[t.arrive]===0?'Raise the '+t.arrive+' weight in Phrases to allow this arrival.':
      draft.decks[t.from].name+' → '+draft.decks[t.to].name+' · '+t.arrive;
    if(t && !draft.transition)control('status').textContent=draft.counterpoint?.enabled?
      'Preview · Edit while scenes play. Enabling Handoff bypasses Counterpoint.':
      'Preview · Edit the fade, then enable Handoff to use it.';
    control('settings').hidden=!t;
    if(!t)return;
    drawRelay(t);
    for(const key of policy)control(key).value=handoffDraft.transition[key].text;
    control('duration').max=Math.min(64,t.anticipate);
    control('anticipate').min=t.duration;
    control('hint').textContent=t.resolve==='native_key'?
      'Share the pitch change so the new lead lands in its own key.':
      'Keep the incoming deck at its matched pitch after the fade.';
    for(const [name,event,fields] of effects){
      const cue=handoffDraft[name];
      toggle(name,!!cue);
      control(event+'-fields').hidden=!cue;
      if(cue)for(const key of fields)control(key).value=cue[key].text;
    }
    // A schematic of the overlap inside the lookahead. Both ends follow
    // the deck assignments, including a live swap in the Timeline tab.
    for(const [label,curve] of [['from','out'],['to','in']]){
      const deck=draft.decks[t[label]];
      control(label).textContent='Deck '+(t[label]?'B':'A');
      control(label).style.color=deck.ink;
      control(curve).setAttribute('stroke',deck.ink);
    }
    control('span').textContent=t.duration+' beat'+(t.duration===1?'':'s')+' of '+t.anticipate;
    const start=358-356*t.duration/t.anticipate,third=(358-start)/3;
    control('grid').setAttribute('d',Array.from({length:17},(_,j)=>
      'M'+(2+j*356/16)+' 2V37').join(''));
    control('start').setAttribute('d','M'+start+' 1V38');
    for(const [name,y,end] of [['out',5,34],['in',34,5]]){
      const curve=t.tension==='linear'?'L':'C'+(start+third)+' '+y+' '+(358-third)+' '+end+' ';
      control(name).setAttribute('d','M2 '+y+'H'+start+curve+'358 '+end);
    }
  }
  $('phrase-enabled').onclick=()=>checkedEdit(syntax.setPhrase(!draft.phrase?.enabled));
  for(const key of ['length','search','confidence']){
    $('phrase-'+key).onchange=e=>update(syntax.phrase[key],e.target.value);
  }
  for(const section of kinds){
    const name='ce-pair-'+section;
    const row=document.createElement('div'),caption=document.createElement('label');
    row.className='ce-pair '+section;
    caption.htmlFor=name;caption.textContent=label(section);
    const slider=document.createElement('input'),field=document.createElement('input');
    Object.assign(slider,{type:'range',id:name+'-range',min:0,max:1,step:.01});
    slider.setAttribute('aria-label',label(section)+' weight');
    Object.assign(field,{type:'number',id:name,min:0,max:1,step:.01});
    slider.oninput=()=>{field.value=slider.value;};
    field.onchange=slider.onchange=e=>checkedEdit(syntax.setPair(section,e.target.value));
    row.append(caption,slider,field);
    $('pairs').append(row);
  }
  $('cue-add').onclick=()=>{
    const deck=draft.decks[+$('cue-deck').value].name;
    const kind=$('cue-kind').value, beat=$('cue-beat').value;
    if(checkedEdit(syntax.addCue(deck,kind,beat))){
      $('cue-beat').value=clamp(+beat+draft.phrase.length,0,1000000);
      $('cue-add').scrollIntoView({block:'nearest'});
    }
  };
  const selector=$('key-value');
  for(const mode of ['major','minor']){
    const group=document.createElement('optgroup');
    group.label=label(mode);
    for(const note of ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'])
      group.append(new Option(note.replace('b','♭')+' '+mode,note+'_'+mode));
    selector.append(group);
  }
  selector.add(new Option('Automatic','auto'));
  selector.add(new Option('Unpitched','none'));
  $('harmony-enabled').onclick=()=>checkedEdit(syntax.setHarmony(!draft.harmony?.enabled));
  for(const key of ['mode','limit','change','confidence']){
    $('harmony-'+key).onchange=e=>update(syntax.harmony[key],e.target.value);
  }
  $('key-add').onclick=()=>{
    const deck=draft.decks[+$('key-deck').value].name;
    if(checkedEdit(syntax.addOverride(deck,$('key-beat').value,selector.value))){
      $('key-beat').value=clamp(+$('key-beat').value+draft.harmony.change,0,1000000);
      $('key-add').scrollIntoView({block:'nearest'});
    }
  };
  function drawHarmony(){
    const h=draft.harmony;
    const toggle=$('harmony-enabled');
    toggle.setAttribute('aria-pressed',!!h?.enabled);
    toggle.textContent=h?.enabled?'On':'Off';
    $('harmony-status').textContent=!draft.lock.enabled?'Enable Beat lock to match keys.':
      h?.enabled && draft.transition?.enabled?'The Handoff tab sets harmony during the fade.':
      h?.enabled?(draft.master?'B leads · A adapts':'A leads · B adapts'):'Enable to match the two keys.';
    $('harmony-settings').hidden=!h;
    if(!h)return;
    for(const key of ['mode','limit','change','confidence'])
      $('harmony-'+key).value=syntax.harmony[key].text;
    $('harmony-hint').textContent=h.mode==='compatible'?
      'Prefer the smallest move to the same key, a relative key or a neighbouring fifth.':
      'Match the same tonic and mode. Different modes keep their original pitch.';
    const rows=document.createDocumentFragment(),active=document.activeElement?.id;
    syntax.overrides.forEach((marker,i)=>{
      const row=document.createElement('div');
      row.className='ce-cue-row';
      const id='ce-key-'+i+'-';
      for(const [name,token] of [['deck',marker.deck],['value',marker.value],['beat',marker.at]]){
        const input=$('key-'+name).cloneNode(true);
        input.id=id+name;
        input.value=name==='deck'?draft.decks.findIndex(d=>d.name===token.text):token.text;
        input.setAttribute('aria-label','Key '+(i+1)+' '+name);
        input.onchange=()=>update(token,name==='deck'?draft.decks[+input.value].name:input.value);
        row.append(input);
      }
      const remove=document.createElement('button');
      remove.id=id+'remove';remove.textContent='×';
      remove.setAttribute('aria-label','Remove key '+(i+1));
      remove.onclick=()=>checkedEdit(syntax.removeOverride(i));
      row.append(remove);rows.append(row);
    });
    $('key-rows').replaceChildren(rows);
    $('key-add').disabled=syntax.overrides.length>=64;
    if(/^ce-key-\d+-/.test(active))document.getElementById(active)?.focus({preventScroll:true});
  }
  function drawPhrases(){
    const {phrase,lock}=draft;
    const enabled=!!phrase?.enabled,toggle=$('phrase-enabled');
    toggle.setAttribute('aria-pressed',enabled);
    toggle.textContent=enabled?'On':'Off';
    const role=draft.master?'B leads · A follows':'A leads · B follows';
    $('phrase-status').textContent=!lock.enabled?'Turn on Beat lock in Routing to align sections.':
      enabled?role:'Enable to align matching sections.';
    $('phrase-settings').hidden=!phrase;
    if(!phrase)return;
    for(const key of ['length','search','confidence'])$('phrase-'+key).value=syntax.phrase[key].text;
    for(const kind of kinds){
      const key='pair-'+kind;
      $(key).value=phrase.weights[kind];
      $(key+'-range').value=phrase.weights[kind];
    }
    // Cue tokens stay in source order, even if the engine sorts by beat.
    const active=document.activeElement?.id;
    const rows=document.createDocumentFragment();
    syntax.cues.forEach((cue,i)=>{
      const row=document.createElement('div');
      row.className='ce-cue-row';
      const id='ce-cue-'+i+'-';
      const deck=$('cue-deck').cloneNode(true),kind=$('cue-kind').cloneNode(true);
      const beat=$('cue-beat').cloneNode(false),remove=document.createElement('button');
      for(const [el,key,token] of [[deck,'deck',cue.deck],[kind,'kind',cue.section],[beat,'beat',cue.at]]){
        el.id=id+key;
        el.setAttribute('aria-label','Cue '+(i+1)+' '+(key==='kind'?'section':key));
        el.value=el===deck ? draft.decks.findIndex(d=>d.name===token.text) : token.text;
        el.onchange=()=>update(token,el===deck?draft.decks[+el.value].name:el.value);
        row.append(el);
      }
      remove.id=id+'remove';remove.textContent='×';
      remove.setAttribute('aria-label','Remove cue '+(i+1));
      remove.onclick=()=>checkedEdit(syntax.removeCue(i));
      row.append(remove);
      rows.append(row);
    });
    $('cues').replaceChildren(rows);
    $('cue-add').disabled=syntax.cues.length>=64;
    if(/^ce-cue-\d+-/.test(active))document.getElementById(active)?.focus({preventScroll:true});
  }

  function routing(){
    const oldTop=routes.parentElement.scrollTop;
    const fragment=document.createDocumentFragment();
    const active=document.activeElement?.id;
    function group(title,items){
      const heading=document.createElement('h3');
      heading.textContent=title;
      const row=document.createElement('div');
      row.className='ce-fields';
      for(const [caption,token,menu,config] of items) {
        const box=document.createElement('label');
        const input=document.createElement(menu?'select':'input');
        input.id='ce-route-'+token.start;
        if(menu)for(const value of menu)input.add(new Option(label(value),value));
        else if(caption==='Delay · beats')
          Object.assign(input,{type:'number',min:.125,max:2,step:.125});
        else Object.assign(input,{type:'number',min:0,max:1,step:.01});
        if(config)Object.assign(input,config);
        input.value=token.text;
        input.dataset.routeParam=caption.split(" ")[0].toLowerCase();
        input.onchange=()=>update(token,input.value);
        box.append(caption,input);row.append(box);
      }
      fragment.append(heading,row);
    }
    const colours=['ice','peach','rose','cream','orange','lime','gold'];
    syntax.decks.forEach((d,i)=>group((i?'B':'A')+' · '+draft.decks[i].name,
      [['Ink',d.ink,colours],['Trim',d.trim]]));
    const match=document.createElement('div');
    match.className='ce-lock-bar';
    const title=document.createElement('strong'),toggle=document.createElement('button');
    const activeLock=draft.lock?.enabled===true;
    const leader=draft.decks[draft.master].name,follower=draft.decks[1-draft.master].name;
    title.textContent='Beat lock';
    toggle.id='ce-lock-enabled';
    toggle.type='button';
    toggle.setAttribute('aria-pressed',activeLock);
    toggle.textContent=activeLock?'On':'Off';
    toggle.onclick=()=>change(syntax.setLock(!activeLock,follower),{requireValid:true});
    match.append(title,toggle);fragment.append(match);
    if(syntax.lock){
      const readout=document.createElement('div');
      readout.className='ce-clock-note';
      readout.textContent=leader+' → '+follower+' · '+(activeLock?'Tempo locked':'Lock bypassed');
      fragment.append(readout);
      group('Phase',[['Offset · beats',syntax.lock.offset,null,{id:'ce-lock-offset',step:.01}]]);
      if(syntax.pace.length){
        const preview=document.createElement('div');
        preview.className='ce-pace';
        const spark=document.createElementNS('http://www.w3.org/2000/svg','svg');
        spark.setAttribute('viewBox','0 0 340 70');
        spark.setAttribute('aria-label','Speed through one cycle. The centre line is original speed.');
        spark.setAttribute('role','img');
        const span=Math.max(.05,...draft.pace.map(d=>Math.abs(d.speed-1)));
        const y=v=>35-(v-1)*27/span;
        const line=(d,color,width)=>{
          const el=document.createElementNS(spark.namespaceURI,'path');
          el.setAttribute('d',d);el.setAttribute('fill','none');
          el.setAttribute('stroke',color);el.setAttribute('stroke-width',width);
          spark.append(el);
        };
        line('M5 35H335','#39495c',1);
        line('M'+Array.from({length:161},(_,i)=>
          (5+i*330/160)+' '+y(core.pace(draft.cycle*i/160,draft))).join('L'),'#7adffc',1.8);
        for(const point of draft.pace){
          const dot=document.createElementNS(spark.namespaceURI,'circle');
          dot.setAttribute('cx',5+330*point.beat/draft.cycle);
          dot.setAttribute('cy',y(point.speed));dot.setAttribute('r',3.4);
          dot.setAttribute('fill','#ff976f');spark.append(dot);
        }
        const range=document.createElement('div');
        const speeds=draft.pace.map(p=>p.speed);
        range.textContent='Pace · '+Math.min(...speeds)+'× to '+Math.max(...speeds)+'× over '+draft.cycle+' beats';
        preview.append(range,spark);
        fragment.append(preview);
        syntax.pace.forEach((p,i)=>group('Pace '+(i+1),[
          ['Beat',p.beat,null,{id:'ce-pace-'+i+'-beat',min:0,max:draft.cycle,step:.25,disabled:!i}],
          ['Speed ×',p.speed,null,{id:'ce-pace-'+i+'-speed',min:.75,max:1.25,step:.01}]
        ]));
      }
    }
    if(syntax.lock)draft.decks.forEach((deck,i)=>{
      const title=document.createElement('h3'),row=document.createElement('div');
      title.textContent=(i?'B':'A')+' · Source grid';
      row.className='ce-fields';
      for(const key of ['tempo','origin']){
        const box=document.createElement('label'),input=document.createElement('input');
        const tempo=key==='tempo';
        Object.assign(input,{id:'ce-grid-'+i+'-'+key,type:'number',placeholder:'Auto',
          title:'Clear for automatic detection',min:tempo?40:0,max:tempo?240:120000,step:'any'});
        input.value=deck[key]==='auto'?'':tempo?deck[key]:Number((deck[key]*1000).toFixed(6));
        input.onchange=()=>change(syntax.setGrid(i,key,input.value),{requireValid:true});
        box.append(tempo?'Tempo · BPM':'First beat · ms',input);
        row.append(box);
      }
      fragment.append(title,row);
    });
    for(const r of syntax.routes){
      const items=[['Signal',r.signal,['energy','bass','air','hit']]];
      if(r.kind==='duck')items.push(['Depth',r.depth]);
      else items.push(['Delay · beats',r.delay],['Send',r.send]);
      group(label(r.kind)+' · '+r.by.text+' → '+r.target,items);
    }
    for(const r of syntax.reactions)group(r.deck+' · '+label(r.section.text),
      [['Pull',r.pull],['Scatter',r.scatter],['Flash',r.flash],...(r.mix?[['Mix',r.mix]]:[])]);
    const help=document.createElement('p');help.className='ce-help';
    help.textContent='Duck lowers the receiving deck’s volume. Echo adds a delayed copy. A section mix can move the fader when both decks play in Auto mix. Add routes and section cues in the source.';
    fragment.append(help);
    routes.replaceChildren(fragment);
    routes.dispatchEvent(new Event("mleko:routing"));
    routes.parentElement.scrollTop=oldTop;
    if(/^ce-(route|lock|pace)-/.test(active))document.getElementById(active)?.focus({preventScroll:true});
  }
  function restore(from,to){
    if(!from.length)return;
    to.push(snapshot());
    const previous=from.pop();
    lane=previous.lane;relayIndex=previous.relayIndex;
    stemSlot=previous.stemSlot;focusChain=previous.focusChain;sceneIndex=previous.sceneIndex;
    change(previous.text,{record:false,select:previous.index,sectionAt:previous.sectionIndex});
    if(!stemPanel.hidden)followStem();
    if(!scenePanel.hidden && draft.ok)followScene();
    if(!conductPanel.hidden && draft.ok)followConduct();
  }
  $('undo').onclick=()=>restore(undo,redo);
  $('redo').onclick=()=>restore(redo,undo);
  $('reset').onclick=()=>{mutedCues.clear();change(example,{select:0});};
  function finish(){
    rehearsal?.close();
    assist?.close();
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)finish();});
  dialog.addEventListener('cancel',()=>rehearsal?.close());
  $('close').onclick=()=>{rehearsal?.close();dialog.close();};
  $('apply').onclick=()=>{
    if(!draft?.ok)return;
    try{if(rehearsal?.finish(true)===false)return;rehearsal?.close();apply(last,draft);assist?.applied();dialog.close();}
    catch(error){warn(error.message);if(narrow.matches)panel('source');}
  };
  $('save').onclick=()=>{
    if(!draft?.ok)return;
    if(rehearsal?.finish(true)===false)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([last],{type:'text/plain;charset=utf-8'}));
    link.download=filename();link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  };
  function open(view,slot=0){
    if(dialog.open||beforeOpen?.()===false)return;
    ticket++;
    phase=clamp(getPhase()||0,0,1);
    undo.length=redo.length=0;
    selectedMarker.cue=selectedMarker.key=-1;relayIndex=0;
    mutedCues.clear();
    index=0;lane='mix';drag=null;
    sceneIndex=view==='scenes' && Number.isInteger(slot)?slot:0;
    sectionIndex=view==='conduct' && Number.isInteger(slot)?clamp(slot,0,3):0;
    stemSlot=Number.isInteger(slot)?clamp(slot,0,7):0;focusChain=false;
    $('key-deck').value='0';selector.value='C_major';$('key-beat').value='0';
    $('cue-deck').value='0';$('cue-kind').value='drop';$('cue-beat').value='0';
    dialog.showModal();
    panel('timeline');
    change(current(),{record:false});
    assist?.open();rehearsal?.open();
    code.scrollLeft=code.scrollTop=dialog.scrollTop=routes.parentElement.scrollTop=0;
    code.setSelectionRange(0,0);sync();
    if(view==='stage' && draft.ok && stage)panel('stage');
    if(view==='handoff' && draft.ok && !handoffTab.hidden)panel('handoff');
    if(view==='timbre' && draft.ok && !timbreTab.hidden)panel('timbre');
    if(view==='stems' && draft.ok && !stemTab.hidden)panel('stems');
    if(view==='scenes' && draft.ok && !sceneTab.hidden)panel('scenes');
    if(view==='conduct' && draft.ok && !conductTab.hidden)panel('conduct');
  }
  async function openFile(file){
    if(!file)return;
    open();
    if(!dialog.open)return;
    rehearsal?.stop();
    const id=++ticket;
    try{
      if(file.size>64*1024*1024)throw Error('Choose a Carbon score up to 64 MiB.');
      const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
      if(id!==ticket||!dialog.open)return;
      mutedCues.clear();
      if(narrow.matches)panel('source');
      change(text,{select:0});
      code.scrollLeft=code.scrollTop=0;sync();
    }catch(error){
      if(id===ticket&&dialog.open){warn(error.message);if(narrow.matches)panel('source');}
    }
  }
  $('open').onclick=()=>$('file').click();
  $('file').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};
  code.onscroll=sync;
  // Chromium can send one beforeinput for a multi-line edit, then hundreds
  // of input events before yielding to the audio scheduler. Keep native
  // text insertion, but check, highlight and store one undo entry per paste.
  let bulkTimer=null;
  function flushBulk(){
    if(bulkTimer===null)return;
    clearTimeout(bulkTimer);
    bulkTimer=null;
    if(dialog.open && code.value!==last)change(syntax.fieldEdit(code.value),{fromField:true});
  }
  code.addEventListener('beforeinput',event=>{
    flushBulk();
    if(event.isComposing)return;
    if(event.inputType==='insertFromPaste'||event.data?.includes('\n')||event.data?.length>512)
      bulkTimer=setTimeout(flushBulk,0);
  });
  for(const name of ['keydown','pointerdown','click','focusout'])
    dialog.addEventListener(name,flushBulk,true);
  code.oninput=event=>{
    if(bulkTimer===null)change(syntax.fieldEdit(code.value),{fromField:true});
    else event.stopPropagation(); // Completion needs a fully checked draft.
  };
  code.onkeyup=code.onclick=()=>{
    if(!draft?.ok)return;
    const at=syntax.sourceOffset(code.selectionStart);
    for(const [kind,rows] of [['cue',syntax.cues],['key',syntax.overrides]]){
      const index=rows.findIndex(m=>m.start<=at && at<=m.end);
      if(index>=0){
        focusMarker(kind,index,false);
        dialog.dispatchEvent(new CustomEvent('mleko:marker',{detail:{kind,index}}));
      }
    }
    const i=syntax.keys.findIndex(k=>k.start<=at&&at<=k.end);
    if(i>=0 && i!==index){index=i;draw();}
    const relay=syntax.relays.findIndex(k=>k && k.start<=at && at<=k.end);
    if(relay>=0 && relay!==relayIndex){
      relayIndex=relay;markRelay();
      if(!handoff.hidden)drawHandoff();
    }
    const chosen=syntax.arrangements.findIndex(k=>k && k.start<=at && at<=k.end);
    if(chosen>=0 && chosen!==sectionIndex){
      sectionIndex=chosen;
      if(!conductPanel.hidden)drawConduct();else markConduct();
    }
    const selected=syntax.scenes.findIndex(k=>k.start<=at && at<=k.end);
    if(selected>=0 && selected!==sceneIndex){
      sceneIndex=selected;
      if(!scenePanel.hidden)selectScene();else markScene();
    }
    const rule=[...syntax.stems,...syntax.sidechains].find(k=>k && k.start<=at && at<=k.end);
    if(rule){
      stemSlot=rule.slot;focusChain=rule.kind==='sidechain';
      if(!stemPanel.hidden)drawStems();else markStem();
    }
  };
  dialog.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey){
      const key=e.key.toLowerCase();
      const action=key==='z'?(e.shiftKey?'redo':'undo'):key==='y'?'redo':key==='enter'?'apply':null;
      if(action){e.preventDefault();$(action).click();}
    }else if(e.key==='Enter'&&e.target.type==='number'){e.preventDefault();e.target.blur();}
  });
  narrow.addEventListener('change',()=>{if(dialog.open && !narrow.matches && dialog.dataset.panel==='source')panel('timeline');});
  // Surface reads the same checked draft as the text view, never the playing plan.
  function editSidechain(text,stem){
    if(!checkedEdit(text))return false;
    stemSlot=stem;focusChain=true;drawStems();followStem();return true;
  }
  const surface=()=>draft?.ok?{plan:draft,session:ticket,focusMarker,key:index,scene:sceneIndex,
    stem:stemSlot,section:sectionIndex,relay:relayIndex,syntax,editScenes:editScene,editSidechain,
    auditionScene:i=>rehearsal?.toggle(i),auditioning:!!rehearsal?.playing,
    auditionSceneIndex:rehearsal?.scene??null}:undefined;
  return {open,openFile,surface};
}
