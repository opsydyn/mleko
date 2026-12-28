// The native editor owns validation, token replacement, history and selection.
// Keep one set of controls per bank. A memory addresses a source row by its
// position in the text, independent of the engine's playback order.
import { Effect, type Scope } from "effect";
import type { Draft } from "./studio.ts";

export type Bank="phrases"|"harmony"|"handoff";
export type KeyFace={name:string;legend:string;id:string};
type Update=(d:Draft)=>void;
type Check=(d:Draft)=>boolean;
type Mount<T>=Effect.Effect<T,never,Scope.Scope>;
type Controls={
  rack:(bank:Bank)=>HTMLDivElement;
  render:Record<Bank,Update[]>;
  key:(bank:Bank,parent:HTMLElement,id:string,label:string,legend:string,color:string,
    action:Update,on?:Check,disabled?:Check,visible?:Check,face?:()=>KeyFace)=>Mount<HTMLDivElement>;
  dial:(bank:Bank,parent:HTMLElement,id:string,label:string,rest:number,ink:string,off?:Check)=>Mount<void>;
  move:(parent:HTMLElement,child:HTMLElement)=>void;
  sync:()=>void;
  read:()=>Draft|undefined;
};

const ice="#75dfff",peach="#ff9c71",mint="#83e7c6",gold="#ffd381",violet="#c1a5ff",rose="#ff98bf";
const sections=[["buildup",ice],["drop",peach],["breakdown",violet]] as const;
const notes=["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const modes=[["major","Major"],["minor","Minor"],["auto","Auto"],["none","Unpitched"]] as const;
const field=(id:string)=>document.getElementById("ce-"+id) as HTMLInputElement|HTMLSelectElement;
const button=(id:string)=>document.getElementById("ce-"+id) as HTMLButtonElement;
const deck=(n:string)=>n==="0"?"A":"B";
const pad=(n:number)=>String(n).padStart(2,"0");
const put=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};
const mark=(el:HTMLElement,hide:boolean)=>{if(el.hidden!==hide)el.hidden=hide;};
function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,className:string,text?:string){
  const el=document.createElement(tag);
  el.className=className;
  if(text!==undefined)el.textContent=text;
  parent.append(el);
  return el;
}
const group=(parent:HTMLElement,style:string)=>node(parent,"div",style);
const heading=(parent:HTMLElement,label:string)=>node(parent,"div","bankTitle",label);
function setField(el:HTMLInputElement|HTMLSelectElement,value:string){
  if(el.value===value||el.matches(":disabled"))return;
  el.value=value;
  el.dispatchEvent(new Event("change",{bubbles:true}));
}
function* options(ctx:Controls,bank:Bank,parent:HTMLElement,id:string,title:string,ink:string){
  const row=group(parent,"bankOptions");
  node(row,"span","stLabel",title);
  if(id==="handoff-bass")ctx.render.handoff.push(d=>mark(row,!!d.plan.relay));
  const keys=group(row,"bankKeys");
  const input=field(id) as HTMLSelectElement;
  for(const option of input.options){
    const value=option.value;
    yield* ctx.key(bank,keys,id+"-"+value,title+" · "+option.text,option.text.toUpperCase(),ink,
      ()=>setField(input,value),()=>input.value===value);
  }
}

// Keep the input address stable as the editor reconstructs its cue and
// override rows. The New slot stages a marker until Add. Recalled slots
// edit in place. Only eight buttons are mounted for up to 64 markers.
function* markers(ctx:Controls,rack:HTMLElement,kind:"cue"|"key"){
  const piano=kind==="key",bank=piano?"harmony":"phrases",color=piano?gold:violet;
  const noun=piano?"key override":"cue",param=piano?"value":"kind";
  const rows=document.getElementById(piano?"ce-key-rows":"ce-cues")!;
  const render=ctx.render[bank];
  const size=8;
  let index=-1,page=0,count=0,session=-1,lastPitch="C_major";
  const id=(suffix:string,i=index)=>kind+"-"+(i<0?"":i+"-")+suffix;
  const source=(suffix:string,i=index)=>field(id(suffix,i));
  const describe=(i:number)=>{
    const val=source(param,i).value;
    return deck(source("deck",i).value)+" · "+(val==="none"?"Unpitched":val.replace("b_","♭_").replace("_"," "))+
      " · Beat "+source("beat",i).value;
  };
  const select=(d:Draft,i:number)=>{
    index=i;
    if(i>=0)page=Math.floor(i/size);
    d.focusMarker(kind,i);
  };
  const edit=(suffix:string,value:string)=>{
    const target=source(suffix);
    if(!target)return;
    setField(target,value);
    if(index>=0)ctx.read()?.focusMarker(kind,index);
    ctx.sync();
  };
  const frame=group(rack,"markerBank");
  const top=group(frame,"markerTop");
  heading(top,piano?"Key overrides":"Manual cues");
  const address=node(top,"output","markerAddress");
  const memory=group(frame,"markerMemory");
  const nav=group(memory,"markerPages"),slots=group(memory,"markerSlots");
  const pageText=node(nav,"span","stLabel");
  const editor=group(frame,"markerEditor");
  const beatRow=group(editor,"markerPosition");
  const decks=group(beatRow,"bankKeys markerDeck");
  const steps=group(beatRow,"markerSteps");
  const beat=node(steps,"input","markerBeat");
  Object.assign(beat,{id:"console-"+kind+"-beat",type:"number",min:"0",max:"1000000",step:"1"});
  beat.setAttribute("aria-label",noun+" source beat");
  beat.onchange=()=>{
    if(!ctx.read())return;
    if(Number.isInteger(beat.valueAsNumber)&&beat.validity.valid)edit("beat",String(beat.valueAsNumber));
    beat.value=source("beat").value;
  };
  const action=group(beatRow,"bankKeys markerActions");
  const value=()=>source(param).value;
  const tone=()=>value().includes("_")?value():lastPitch;
  render.push(d=>{
    if(session!==d.session){session=d.session;index=-1;page=0;lastPitch="C_major";}
    const n=rows.childElementCount;
    if(n!==count){
      if(n>count)page=Math.floor((n-1)/size);
      if(index>=n||n<count)index=-1;
      count=n;
    }
    page=Math.max(0,Math.min(page,Math.ceil(count/size)-1));
    if(value().includes("_"))lastPitch=value();
    if(document.activeElement!==beat && beat.value!==source("beat").value)beat.value=source("beat").value;
    put(address,(index<0?"New":pad(index+1))+" · "+describe(index));
    mark(memory,count===0);
    mark(nav,count<=size);
    put(pageText,"Bank "+(page+1)+" / "+Math.ceil(count/size));
  });
  const recall=(event:Event)=>{
    const detail=(event as CustomEvent<{kind:string;index:number}>).detail;
    if(detail.kind!==kind||detail.index<0)return;
    index=detail.index;page=Math.floor(index/size);
    ctx.sync();
  };
  const studio=document.getElementById("studio")!;
  studio.addEventListener("mleko:marker",recall);
  yield* Effect.addFinalizer(()=>Effect.sync(()=>studio.removeEventListener("mleko:marker",recall)));
  for(const direction of [-1,1]){
    const word=direction===1?"Next":"Prev";
    yield* ctx.key(bank,nav,kind+"-"+word.toLowerCase(),word+" bank",word.toUpperCase(),color,
      ()=>{page+=direction;},undefined,()=>direction<0?page===0:(page+1)*size>=count);
  }
  for(let i=0;i<size;i++){
    const at=()=>page*size+i;
    const slot=group(slots,"markerSlot");
    const host=yield* ctx.key(bank,slot,kind+"-slot-"+i,"Recall "+noun,pad(i+1),color,
      d=>select(d,at()),()=>index===at(),undefined,()=>at()<count,()=>{
        const j=at();
        return {id:kind+"-recall-"+j,name:"Recall "+noun+" "+(j+1)+" · "+describe(j),
          legend:pad(j+1)+" · "+deck(source("deck",j).value)};
      });
    const caption=node(slot,"span","markerLabel");
    render.push(()=>{
      mark(slot,host.hidden);
      if(!host.hidden){
        const j=at(),v=source(param,j).value;
        const name=piano?v.replace("b_","♭_").replace("_minor","m").replace("_major",""):
          v.replace("buildup","build").replace("breakdown","break");
        put(caption,name+" · "+source("beat",j).value);
        slot.style.setProperty("--ink",source("deck",j).value==="0"?ice:peach);
      }
    });
  }
  for(const [n,ink] of [[0,ice],[1,peach]] as const){
    yield* ctx.key(bank,decks,kind+"-deck-"+n,"Deck "+deck(String(n)),deck(String(n)),ink,
      ()=>edit("deck",String(n)),()=>source("deck").value===String(n));
  }
  for(const direction of [-1,1]){
    const up=direction>0;
    const step=yield* ctx.key(bank,steps,kind+(up?"-plus":"-minus"),(up?"Next":"Previous")+" beat",up?"+":"−",ice,
      ()=>edit("beat",String(+source("beat").value+direction)),undefined,
      ()=>up?+source("beat").value>=1000000:+source("beat").value<=0);
    if(!up)steps.prepend(step);
  }
  yield* ctx.key(bank,action,kind+"-new","New "+noun,"NEW",color,d=>select(d,-1),()=>index<0);
  yield* ctx.key(bank,action,kind+"-add","Add "+noun,"ADD",mint,()=>{
    const before=rows.childElementCount;
    button(kind+"-add").click();
    if(rows.childElementCount>before)ctx.read()?.focusMarker(kind,before);
  },undefined,()=>button(kind+"-add").disabled,()=>index<0);
  yield* ctx.key(bank,action,kind+"-remove","Delete "+noun,"DELETE",rose,d=>{
    button(id("remove")).click();select(d,-1);
  },undefined,undefined,()=>index>=0);
  const choices=group(editor,"bankKeys markerKinds");
  if(!piano){
    for(const [v,ink] of sections){
      yield* ctx.key(bank,choices,"cue-kind-"+v,"Cue "+v,v.toUpperCase(),ink,
        ()=>edit(param,v),()=>value()===v);
    }
  }else{
    for(const [v,label] of modes){
      yield* ctx.key(bank,choices,"key-mode-"+v,label,label.toUpperCase(),v==="auto"?mint:gold,
        ()=>edit(param,v==="auto"||v==="none"?v:tone().split("_")[0]+"_"+v),
        ()=>value()===v||value().endsWith("_"+v));
    }
    const keyboard=group(editor,"bankPiano");
    keyboard.setAttribute("role","group");
    keyboard.setAttribute("aria-label","Override tonic");
    let white=0;
    for(const note of notes){
      const flat=note.length===2;
      const host=yield* ctx.key(bank,keyboard,"key-note-"+note,"Tonic "+note.replace("b"," flat"),note.replace("b","♭"),gold,
        ()=>edit(param,note+"_"+tone().split("_")[1]),()=>value().startsWith(note+"_"));
      host.classList.add(flat?"accidental":"natural");
      host.style.gridColumn=flat?String(white*4)+" / span 2":String(white*4+1)+" / span 4";
      if(!flat)white++;
    }
  }
  const hint=node(frame,"p","stNote");
  render.push(()=>put(hint,piano?(index<0?"Choose a tonic and mode, then press Add. ":"Edits update this override. ")+
    "Auto restores detection. Unpitched leaves the passage unchanged.":
    "A cue replaces automatic detection for that section on its deck. Beat 0 is the first beat."));
}

// The thin bar is the allowed search interval, the solid bar the written
// fade. These are authoring limits. Actual choices belong to the transport.
function* relayBank(ctx:Controls,parent:HTMLElement){
  const frame=group(parent,"bankRelay");
  const title=group(frame,"stLine");
  heading(title,"Stem handoff");
  const id="handoff-relay";
  const role=field(id+"-role");
  const controls=group(frame,"bankRelayControls");
  const update=ctx.render.handoff;
  const hint=node(frame,"p","stNote");
  yield* ctx.key("handoff",title,id,"Add relay","ADD RELAY",mint,()=>button(id).click(),
    undefined,()=>button(id).disabled,undefined,()=>{
      const remove=!field(id+"-settings").hidden;
      return {name:remove?"Remove stem relay":"Add stem relay",legend:remove?"REMOVE":"ADD RELAY",id};
    });
  update.push(d=>{
    mark(controls,!d.plan.relay);
    put(hint,d.plan.relay?field(id+"-hint").textContent??"":
      button(id).disabled?"Declare all eight parts in Stems to enable a relay.":"Set a separate handoff time and fade for each part.");
  });
  const map=group(controls,"relayMap");
  const header=group(map,"relayHeader");
  node(header,"span","","Part");
  const range=node(header,"span","relayRange");
  node(header,"span","","Mode");
  update.push(d=>put(range,"0  —  "+(d.plan.transition?.duration??0)+" beats"));
  const accents=[violet,peach,mint,ice];
  for(const [i,option] of Array.from((role as HTMLSelectElement).options).entries()){
    const row=group(map,"relayRow"),ink=accents[i];
    row.style.setProperty("--part",ink);
    const part=option.value;
    yield* ctx.key("handoff",row,id+"-role-"+part,"Edit "+part+" handoff",option.text.toUpperCase(),ink,
      ()=>setField(role,part),()=>role.value===part);
    const track=group(row,"relayTrack");
    const search=node(track,"i","relaySearch"),fade=node(track,"i","relayFade");
    const policy=node(row,"span","relayCaption");
    let last="";
    update.push(d=>{
      const lane=d.plan.relay?.[i],duration=d.plan.transition?.duration;
      if(!lane||!duration)return;
      const selected=role.value===part;
      const key=[lane.at,lane.window,lane.fade,lane.mode,duration,selected].join("/");
      if(key===last)return;
      last=key;
      row.classList.toggle("selected",selected);
      const pct=(value:number)=>value/duration*100+"%";
      const first=Math.max(0,lane.at-lane.window),end=Math.min(duration-lane.fade,lane.at+lane.window);
      mark(search,lane.mode==="fixed"||first===end);
      search.style.left=pct(first);search.style.width=pct(end-first);
      fade.style.left=pct(lane.at);fade.style.width=pct(lane.fade);
      track.title="Beat "+lane.at+" · Fade "+lane.fade+" beats"+
        (lane.mode==="fixed"?"":" · Search "+first+" to "+Number(end.toFixed(8)));
      put(policy,lane.mode);
    });
  }
  yield* options(ctx,"handoff",controls,id+"-mode","Mode",mint);
  const dials=group(controls,"stKnobRow bankTriple");
  yield* ctx.dial("handoff",dials,id+"-at","Start",0,ice);
  yield* ctx.dial("handoff",dials,id+"-window","± Range",2,violet);
  yield* ctx.dial("handoff",dials,id+"-fade","Fade",1,mint);
}

export function mountBanks(ctx:Controls){
  return Effect.gen(function*(){
    const {rack,render,dial,move}=ctx;
    // PushButton fires on press, before the browser normally blurs a
    // precision input. Commit the previous gesture before reading the beat.
    const studio=document.getElementById("studio")!;
    const finishEntry=(e:PointerEvent)=>{
      const active=document.activeElement;
      if(e.button!==0||!(active instanceof HTMLInputElement)||active.type!=="number"||
         !(e.target instanceof Element)||!e.target.closest(".hw button,.stWheel"))return;
      if(active.closest("#ce-phrases,#ce-harmony,#ce-handoff"))active.blur();
    };
    studio.addEventListener("pointerdown",finishEntry,true);
    yield* Effect.addFinalizer(()=>Effect.sync(()=>studio.removeEventListener("pointerdown",finishEntry,true)));
    const phrases=rack("phrases");
    const clock=group(phrases,"stKnobRow bankTriple");
    yield* dial("phrases",clock,"phrase-length","Length",16,violet);
    yield* dial("phrases",clock,"phrase-search","Search",32,ice);
    yield* dial("phrases",clock,"phrase-confidence","Confidence",.65,mint);
    heading(phrases,"Section weights");
    const weights=group(phrases,"stKnobRow bankTriple bankWeights");
    for(const [section,ink] of sections){
      const lane=group(weights,"bankWeight");
      const scale=group(lane,"bankScale");
      scale.style.setProperty("--ink",ink);
      scale.setAttribute("aria-hidden","true");
      const bars=Array.from({length:20},(_,i)=>{
        const bar=node(scale,"i","");
        const x=i/19;
        bar.style.height=(section==="drop"?x<.3?18:100-(x-.3)*46:
          section==="buildup"?20+80*x*x:100-76*Math.sqrt(x))+"%";
        return bar;
      });
      let last=-1;
      render.phrases.push(()=>{
        const level=Math.round(+field("pair-"+section).value*20);
        if(level!==last)bars.forEach((bar,i)=>bar.classList.toggle("lit",i<level));
        last=level;
      });
      yield* dial("phrases",lane,"pair-"+section,section,section==="drop"?1:section==="buildup"? .8:.75,ink);
    }
    node(phrases,"p","stNote","Higher weights favour a match. Zero excludes that section.");
    yield* markers(ctx,phrases,"cue");

    const harmony=rack("harmony");
    yield* options(ctx,"harmony",harmony,"harmony-mode","Matching",gold);
    const match=group(harmony,"stKnobRow bankTriple");
    yield* dial("harmony",match,"harmony-limit","Limit",3,gold);
    yield* dial("harmony",match,"harmony-change","Change",4,ice);
    yield* dial("harmony",match,"harmony-confidence","Confidence",.55,mint);
    const info=node(harmony,"p","stNote");
    render.harmony.push(()=>put(info,field("harmony-hint").textContent??""));
    yield* markers(ctx,harmony,"key");

    const handoff=rack("handoff");
    const timing=group(handoff,"bankTiming");
    yield* dial("handoff",timing,"handoff-anticipate","Lookahead",32,ice);
    move(timing,document.querySelector<HTMLElement>("#ce-handoff-settings .ce-arc")!);
    yield* dial("handoff",timing,"handoff-duration","Duration",16,peach);
    yield* relayBank(ctx,handoff);
    for(const [id,title,ink] of [
      ["arrive","Arrival",peach],["harmony","Harmony",gold],["tension","Curve",violet],
      ["bass","Bass",mint],["resolve","Resolve",ice]
    ] as const)yield* options(ctx,"handoff",handoff,"handoff-"+id,title,ink);
    const note=node(handoff,"p","stNote");
    render.handoff.push(()=>put(note,field("handoff-hint").textContent??""));
    const cues=group(handoff,"bankEffects");
    for(const [phase,ink,params] of [
      ["Tension",violet,[["scatter",.85],["pull",.92]]],
      ["Resolve",mint,[["flash",1],["merge",.98]]]
    ] as const){
      const module=group(cues,"bankFX");
      const id="handoff-on"+phase;
      const enabled=()=>button(id).getAttribute("aria-pressed")==="true";
      yield* ctx.key("handoff",module,id,phase+" visuals",phase.toUpperCase()+" FX",ink,()=>button(id).click(),enabled);
      const row=group(module,"stKnobRow bankDouble");
      for(const [param,rest] of params)yield* dial("handoff",row,"handoff-"+param,param,rest,ink,()=>!enabled());
      render.handoff.push(()=>mark(row,!enabled()));
    }
  });
}
