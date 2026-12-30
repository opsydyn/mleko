// The score owns every cable. A hand can carry an uncommitted plug between
// banks, but changing drafts or cancelling a drag never unplugs a route.
import { Cables, Knob, Port, PushButton, type CableLine } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scheduler } from "effect";

type Projection={target:string;by:string;depth:number};
type Plan={decks:{ink:string}[];projections?:Projection[]};
type Stage={
  targets:string[];
  draft():{plan:Plan;sources:string[]}|undefined;
  select(target:string):void;
  edit(target:string,patch:{by?:string;depth?:number}|null):void;
};
const mint="#80ebcc",lilac="#c5a3ff",gold="#ffcb81",rose="#ff8fae";
const banks=["Deck A","Deck B","Mix","Relay","Hands"];
const hints=["Deck A","Deck B","Mix and key","Handoff and stem transfers","Performance gestures"];
const start=[0,11,22,28,33,37];
const band=["Energy","Low band","Air","Hit","Vocals","Drums","Bass stem","Harmony","Buildup","Drop","Breakdown"];
const labels=[...band,...band,"Position","Pull","Scatter","Flash","Tension","Key change",
  "Progress","Vocals","Drums","Bass","Harmony","Fader","Cue","Loop","Jog"];
const group=(source:number)=>start.findIndex((_,i)=>source<start[i+1]);
function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,kind:K,cls:string,text=""){
  const el=document.createElement(kind);
  el.className=cls;
  el.textContent=text;
  parent.append(el);
  return el;
}

export function mountStage(){
  return Effect.gen(function*(){
    const panel=document.querySelector<HTMLFieldSetElement&{stage:Stage}>("#ce-stage");
    if(!panel?.stage)return;
    const api=panel.stage,targets=api.targets;
    const scheduler=new Scheduler.MixedScheduler("sync");
    const refresh:Array<()=>void>=[];
    function key(parent:HTMLElement,id:string,legend:string,label:string,press:()=>void,
        colour:()=>string,isOn?:()=>boolean,disabled=()=>false){
      return Effect.gen(function*(){
        const slot=add(parent,"div","hw panelPart spKey");
        slot.dataset.stageKey=id;
        const props=()=>{
          const lit=isOn?.()??false,ring=colour();
          return {shape:"Key" as const,legend:legend.toUpperCase(),label,hint:label,ring,lit,
            ink:lit||id==="unplug"?ring:"#fff2e0",disabled:disabled(),...(isOn?{on:lit}:{})};
        };
        const face=yield* BrowserHost.mountEffect(PushButton,props(),slot,{
          key:"stage-key-"+id,head:false,onEmit:e=>{if(e._tag==="Pressed"&&!disabled())press();}
        }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
        if(parent!==front)refresh.push(()=>face.setProps(props()));
      });
    }
    const front=document.getElementById("stageExpand");
    if(front){
      for(const id of ["patch","expand"]){
        yield* key(front,id,id,id==="patch"?"Patch visual signals":"Expand stage",
          ()=>front.dispatchEvent(new Event("mleko:"+id)),()=>mint);
      }
    }
    const top=add(panel,"div","spTop");
    add(top,"div","spMonitor").id="stageMonitor";
    const depth=add(top,"div","spDepth");
    const label=add(depth,"label","","Depth");
    const dial=add(depth,"div","hw panelPart spDial");
    dial.dataset.knobMaterial="Aluminium";
    const amount=add(depth,"input","");
    amount.type="number";amount.min="0";amount.max="1";amount.step="0.01";
    label.htmlFor=amount.id="ce-stage-depth";
    const address=add(panel,"output","spAddress");
    const strip=add(panel,"div","spBanks");
    const board=add(panel,"div","spBoard");
    const help=add(panel,"div","spHelp");
    const current=()=>api.draft()?.plan.projections?.find(p=>p.target===selected);
    let selected=targets[0],bank=0,held="",prior:Plan|undefined;
    let colours=["#7adffc","#ff9b79",mint,lilac,gold];
    const cancel=()=>{held="";sync();};
    const valid=()=>!!api.draft();
    yield* key(depth,"unplug","Unplug","Disconnect selected visual input",()=>{
      held="";api.edit(selected,null);
    },()=>rose,undefined,()=>!current());
    for(const [i,name] of banks.entries()){
      yield* key(strip,"bank-"+i,name,hints[i],()=>{
        if(!valid())return;
        bank=i;
        if(held.startsWith("stage-out-"))held="";
        sync();
      },()=>colours[i],()=>bank===i);
    }

    // Numeric input and dial edit the same exact token. Knob travel is local
    // until release, giving one undo step and no repeated audio auditions.
    let drag:{pointer:number;plan:Plan;target:string}|undefined;
    const knobProps=()=>{
      const value=Number(amount.value)||0;
      return {label:"Visual depth",value,min:0,max:1,rest:0.8,taper:"Linear" as const,
        valueText:Math.round(value*10000)/100+"%"};
    };
    function commitDepth(){
      const value=amount.valueAsNumber;
      held="";
      if(!current()||!Number.isFinite(value)||value<0||value>1||current()!.depth===value){sync();return;}
      api.edit(selected,{depth:value});
    }
    const knob=yield* BrowserHost.mountEffect(Knob,knobProps(),dial,{
      key:"stage-depth",head:false,onEmit:e=>{
        if(!current()||drag&&(drag.plan!==api.draft()?.plan||drag.target!==selected))return;
        amount.value=String(+e.value.toFixed(5));
        if(drag)knob.setProps(knobProps());else commitDepth();
      }
    }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
    amount.onchange=commitDepth;
    dial.addEventListener("pointerdown",e=>{
      if(e.button===0&&current()&&!drag)drag={pointer:e.pointerId,plan:api.draft()!.plan,target:selected};
    },true);
    for(const event of ["pointerup","pointercancel","lostpointercapture"] as const){
      dial.addEventListener(event,e=>{
        if(e.pointerId!==drag?.pointer)return;
        const take=event==="pointerup"&&drag.plan===api.draft()?.plan&&drag.target===selected;
        drag=undefined;
        if(take)commitDepth();else sync();
      });
    }

    const portId=(out:boolean,i:number)=>"stage-"+(out?"out":"in")+"-"+i;
    const port=(out:boolean,i:number,label:string)=>({
      id:portId(out,i),label,kind:"Control" as const,direction:out?"Out" as const:"In" as const
    });
    function press(id:string,action:string){
      const draft=api.draft();
      if(!draft)return;
      if(action==="Cancelled")return cancel();
      const incoming=id.startsWith("stage-in-");
      const target=targets[Number(id.split("-")[2])];
      if(action==="Unpatched"){
        held="";
        if(incoming){selected=target;api.edit(target,null);}else sync();
        return;
      }
      if(id===held)return cancel();
      if(incoming)selected=target;
      if(!held||incoming===held.startsWith("stage-in-")){
        held=id;
        if(incoming)api.select(selected);
        sync();
        return;
      }
      const index=Number((incoming?held:id).split("-")[2]);
      const by=draft.sources[start[bank]+index];
      held="";
      if(by&&by!==current()?.by)api.edit(selected,{by});
      else {api.select(selected);sync();}
    }
    const wires=yield* BrowserHost.mountEffect(Cables,{cables:[]},board,{
      key:"stage-projections",head:false,onEmit:e=>e._tag==="Cancelled"?cancel():press(e.port,e._tag)
    }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
    const sockets:Array<(sources:string[],routes:Projection[])=>void>=[];
    for(const out of [true,false]){
      const column=add(board,"div",out?"spOut":"spIn");
      for(let i=0;i<targets.length;i++){
        const row=add(column,"label","spRow");
        const name=add(row,"span","spLegend");
        const socket=add(row,"div","hw panelPart spSocket");
        if(!out)row.append(name);
        const id=portId(out,i);
        const host=yield* BrowserHost.mountEffect(Port,{...port(out,i,id),joined:[]},socket,{
          key:id,head:false,onEmit:e=>press(id,e._tag)
        }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
        sockets.push((sources,routes)=>{
          const index=start[bank]+i;
          row.hidden=out&&index>=start[bank+1];
          if(row.hidden){delete row.dataset.stageSource;return;}
          const path=out?sources[index]:targets[i];
          row.dataset[out?"stageSource":"stageTarget"]=path;
          const joins=routes.filter(p=>out?p.by===path:p.target===path);
          const joined=joins.map(p=>out?p.target:p.by);
          const plugs=joins.map(p=>colours[group(sources.indexOf(p.by))]);
          row.style.setProperty("--wire",plugs[0]??(out?colours[bank]:"#c5d0e1"));
          row.classList.toggle("spSelected",(!out&&selected===path)||id===held);
          row.title=path+(joined.length?" · "+joined.join(", "):"");
          name.textContent=out?labels[index]:path;
          const carrying=held?port(held.startsWith("stage-out-"),Number(held.split("-")[2]),held):undefined;
          host.setProps({...port(out,i,path),joined,plugs,held:carrying});
        });
      }
    }
    function sync(){
      const d=api.draft();
      if(!d){held="";prior=undefined;return;}
      const routes=d.plan.projections??[];
      if(prior!==d.plan){
        held="";
        if(!prior){
          selected=routes[0]?.target??targets[0];
          bank=routes.length?group(d.sources.indexOf(routes[0].by)):0;
          api.select(selected);
        }
        prior=d.plan;
      }
      const rule=current();
      colours=[d.plan.decks[0].ink,d.plan.decks[1].ink,mint,lilac,gold];
      for(const fn of refresh)fn();
      for(const fn of sockets)fn(d.sources,routes);
      const cables:CableLine[]=[];
      for(const p of routes){
        const index=d.sources.indexOf(p.by);
        if(group(index)===bank)cables.push({
          from:portId(true,index-start[bank]),to:portId(false,targets.indexOf(p.target)),colour:colours[bank]
        });
      }
      wires.setProps({cables,layout:bank,held:held?{port:held,colour:colours[bank]}:undefined});
      dial.inert=amount.disabled=!rule;
      if(!drag){
        amount.value=rule?String(rule.depth):"";
        knob.setProps(knobProps());
      }
      depth.style.setProperty("--knob-accent",rule?colours[group(d.sources.indexOf(rule.by))]:mint);
      address.textContent=rule?rule.by+"  →  "+selected:selected+"  ·  Unpatched";
      help.textContent=!held?"Drag a cable or tap a signal and a visual input. Select an input to edit depth.":
        held.startsWith("stage-in-")?"Choose a signal for "+selected+" or tap the socket again to cancel.":
        "Choose a visual input or tap the signal again to cancel.";
    }
    panel.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&held){e.preventDefault();cancel();}
    },true);
    const reset=()=>{held="";prior=undefined;};
    const dialog=panel.closest("dialog")!;
    dialog.addEventListener("close",reset);
    panel.addEventListener("mleko:stage-patch",sync);
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      panel.removeEventListener("mleko:stage-patch",sync);
      dialog.removeEventListener("close",reset);
    }));
  });
}
