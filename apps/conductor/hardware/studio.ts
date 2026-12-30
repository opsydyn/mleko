// Stable front-panel controls for the editor. The Blood-checked draft owns
// every assignment. Proxies use the same undo, validation and text selection
// path as number entry. No studio event goes to the live transport.
import { mountSceneTools, type SceneSyntax } from "./scene-tools.ts";
import { mountBanks, type Bank, type KeyFace } from "./banks.ts";
import { Knob, Pad, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scheduler } from "effect";

type Row={sources:readonly number[]};
type Scene=Row & {beat:number;fade:number};
type Stem={declared:boolean;mute:boolean;solo:boolean;by:number;motion:string};
export type Draft={
  session:number;
  syntax:SceneSyntax;
  editScenes:(text:string,selectIndex:number)=>boolean;
  editSidechain:(text:string,stem:number)=>boolean;
  auditionScene:(index:number)=>void;
  auditionSceneIndex:number|null;
  auditioning:boolean;
  focusMarker:(kind:"cue"|"key",index:number)=>void;
  plan:{
    decks:readonly {name:string;ink:string}[];
    stems?:readonly Stem[];
    counterpoint?:{scenes:readonly Scene[]};
    conduct?:{rules:readonly Row[]};
    keys:readonly {beat:number}[];
    cycle:number;
    transition?:{duration:number};
    relay?:readonly {role:string;mode:string;at:number;window:number;fade:number}[];
  };
  key:number;
  section:number;
  relay:number;
  scene:number;
  stem:number;
};
type Panel=Bank|"stems"|"scenes"|"conduct"|"timeline";
type Refresh=(draft:Draft)=>void;
type Select=(draft:Draft)=>boolean;
const roles=["vocals","drums","bass","harmony"];
const sections=["Flow","Buildup","Breakdown","Drop"];
const choices=["A","B","Both","Rest","Auto","Focus","Other","Scene"];
const tips=["Deck A","Deck B","Equal-power blend","Silence","Choose from the audio","Follow the winning deck","Take its partner","Use the written scene"];
const colors=["#73ddff","#ff966d","#c9afff","#bac6d6","#7ae8ca","#ff9cc9","#ffd078","#9bb6ff"];
const roleInk=["#d3a6ff","#ffb36b","#75e3ca","#8bbaff"];
const deck=(n:number)=>n?"B":"A";
const title=(s:string)=>s[0].toUpperCase()+s.slice(1);
const digits=(v:number)=>String(v).padStart(2,"0");
const fixed=(n:number)=>n.toFixed(8).replace(/\.?0+$/,"");
const tick=1e-8;
const ce=(name:string)=>document.getElementById("ce-"+name)!;
const field=(name:string)=>ce(name) as HTMLInputElement;
const change=(el:HTMLInputElement|HTMLSelectElement,value:string)=>{
  if(el.matches(":disabled")||el.value===value)return;
  el.value=value;
  el.dispatchEvent(new Event("change",{bubbles:true}));
};
const el=<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,style:string,label?:string)=>{
  const node=document.createElement(tag);
  node.className=style;
  if(label!==undefined)node.textContent=label;
  parent.append(node);
  return node;
};
const group=(parent:HTMLElement,style:string)=>el(parent,"div",style);
const put=(node:HTMLElement,text:string)=>{if(node.textContent!==text)node.textContent=text;};
const selected=(d:Draft)=>d.plan.stems?.[d.stem];
const isBankField=(id:string)=>/^(phrase|pair|harmony|handoff)-/.test(id);
const limits=(d:Draft,id:string):[number,number]=>{
  if(id==="conduct-every")return [Math.max(1,Math.ceil(field("conduct-fade").valueAsNumber)),16];
  if(id==="conduct-fade")return [0,field("conduct-every").valueAsNumber];
  if(id==="beat"){
    const points=d.plan.keys;
    return !d.key?[0,0]:[points[d.key-1].beat+tick,(points[d.key+1]?.beat??d.plan.cycle)-tick];
  }
  if(id==="scene-beat"||id==="scene-fade"){
    const points=d.plan.counterpoint!.scenes;
    const i=d.scene,point=points[i],previous=points[i-1];
    const end=points[i+1]?.beat??d.plan.cycle;
    if(id==="scene-fade")return [0,end-point.beat];
    // Do not let a start cut off the previous fade, or push its own fade
    // into the next scene. Even zero-length fades need distinct starts.
    return !i?[0,0]:[previous.beat+Math.max(tick,previous.fade),end-Math.max(tick,point.fade)];
  }
  if(isBankField(id)){
    const input=field(id);
    return [+input.min,+input.max];
  }
  return [0,1];
};
export function mountStudio(read:()=>Draft|undefined){
  return Effect.gen(function*(){
    const dialog=document.getElementById("studio") as HTMLDialogElement;
    const render:Record<Panel,Refresh[]>={stems:[],scenes:[],conduct:[],timeline:[],phrases:[],harmony:[],handoff:[]};
    const racks:HTMLElement[]=[];
    const restore:Array<()=>void>=[];
    const move=(parent:HTMLElement,node:HTMLElement)=>{
      const placeholder=document.createComment("studio input");
      node.before(placeholder);
      parent.append(node);
      restore.push(()=>placeholder.replaceWith(node));
    };
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      for(const fn of restore)fn();
      for(const rack of racks)rack.remove();
    }));
    function rack(panel:Panel){
      const node=group(ce(panel),"hw panelPart stRack");
      node.dataset.rack=panel;
      racks.push(node);
      return node;
    }
    function sync(){
      if(!dialog.open)return;
      const d=read(),mode=dialog.dataset.panel as Panel;
      const rack=racks.find(r=>r.dataset.rack===mode);
      if(!rack)return;
      rack.inert=!d;
      if(!d)return;
      rack.style.setProperty("--a",d.plan.decks[0].ink);
      rack.style.setProperty("--b",d.plan.decks[1].ink);
      const settings=mode==="phrases"?"phrase":mode==="harmony"||mode==="handoff"?mode:null;
      rack.hidden=settings?ce(settings+"-settings").hidden:
        (mode==="conduct"&&!d.plan.conduct)||(mode==="scenes"&&!d.plan.counterpoint);
      if(!rack.hidden)for(const fn of render[mode])fn(d);
    }
    const current=(mode:Panel)=>dialog.open && dialog.dataset.panel===mode?read():undefined;

    // Use one live host per physical key, including the 16 scene memories.
    // Only a key's props change when the editor reconstructs a grid.
    function key(mode:Panel,parent:HTMLElement,id:string,name:string,legend:string,color:string,
      action:Refresh,on?:Select,disabled?:Select,visible?:Select,face?:()=>KeyFace){
      return Effect.gen(function*(){
        const slot=group(parent,"stKey");
        const bank=mode==="phrases"||mode==="harmony"||mode==="handoff";
        if(bank)slot.dataset.consoleKey=id;
        else slot.dataset.studioKey=id;
        const props={shape:"Key" as const,label:name,hint:name,legend,ring:color,lit:false};
        const button=yield* BrowserHost.mountEffect(PushButton,props,slot,{
          key:"studio-"+id,head:false,onEmit:event=>{
            if(event._tag!=="Pressed")return;
            const d=current(mode);
            if(d && !disabled?.(d) && (!visible||visible(d))){
              action(d);
              if(bank)sync();
            }
          }
        });
        let last="";
        render[mode].push(d=>{
          const hidden=!!visible&&!visible(d);
          if(slot.hidden!==hidden)slot.hidden=hidden;
          if(hidden)return;
          const lit=!!on?.(d),off=!!disabled?.(d),custom=face?.();
          const state=String(+lit)+Number(off)+(custom?.name??"");
          if(state===last)return;
          last=state;
          if(custom)slot.dataset.consoleKey=custom.id;
          button.setProps({...props,...(custom?{legend:custom.legend,label:custom.name,hint:custom.name}:{}),
            lit,disabled:off,...(on?{on:lit}:{}),ink:lit?color:"#f7ebdd"});
        });
        return slot;
      });
    }

    // The selected source has both a backlight and a text readout. Only a
    // strike changes a route. Hold and release do not make duplicate edits.
    // Flush each pad strike on the current event's microtask queue. A deferred
    // strike can otherwise redraw the form after typing has already started
    // in the next field. Scope this scheduler to the pad streams only.
    const padScheduler=new Scheduler.MixedScheduler("sync");
    function pad(mode:Panel,parent:HTMLElement,id:string,color:string,label:(d:Draft)=>string,
      lit:Select,press:Refresh,unavailable:Select=()=>false){
      return Effect.gen(function*(){
        const slot=group(parent,"stPad");
        if(mode==="stems")slot.dataset.send=id;else slot.dataset.route=id;
        const host=yield* BrowserHost.mountEffect(Pad,{label:id,color,lit:false,status:""},slot,{
          key:"route-"+id,head:false,onEmit:e=>{
            const d=current(mode);
            if(d && e._tag==="Struck" && !unavailable(d) && !lit(d))press(d);
          }
        }).pipe(Effect.provideService(Scheduler.Scheduler,padScheduler));
        const face=slot.querySelector<HTMLElement>('[role="button"]')!;
        let last="";
        render[mode].push(d=>{
          const active=lit(d),disabled=unavailable(d),name=label(d);
          const state=name+Number(active)+Number(disabled);
          if(state===last)return;
          last=state;
          slot.inert=disabled;
          slot.title=name;
          face.setAttribute("aria-pressed",String(active));
          host.setProps({label:name,color,lit:active,status:disabled?"Unavailable":active?"Assigned":""});
        });
      });
    }

    function dial(mode:Panel,parent:HTMLElement,id:string,label:string,rest:number,ink:string,
      disabled?:Select){
      return Effect.gen(function*(){
        const slot=group(parent,"stDial");
        slot.dataset.dial=id;
        slot.style.setProperty("--dial",ink);
        const input=field(id);
        const bank=isBankField(id),pitch=id==="harmony-limit";
        const integer=id==="conduct-every"||(bank && input.step==="1");
        const beats=integer||id.startsWith("handoff-relay-")||id==="beat"||id==="scene-beat"||id.endsWith("-fade");
        const caption=el(slot,"label","stLabel",pitch?label+" · st":beats && id!=="beat"?label+" · bt":label);
        caption.htmlFor=input.id;
        const wheel=group(slot,"stWheel");
        wheel.dataset.knobMaterial=beats?"Aluminium":"Matte";
        move(slot,input);
        input.step=integer?"1":"any";
        const toText=(v:number)=>pitch?fixed(v)+(v===1?" semitone":" semitones"):beats?fixed(v)+(v===1?" beat":" beats"):fixed(v*100)+"%";
        let lo=0,hi=1,drag:number|undefined,preview:number|undefined;
        let bound:Draft|undefined;
        const clamp=(n:number)=>Math.max(lo,Math.min(hi,n));
        const props=(n:number)=>({label:label+(pitch?" in semitones":beats?" in beats":""),taper:"Linear" as const,
          min:lo,max:hi>lo?hi:lo+1,rest:clamp(rest),value:clamp(n),valueText:toText(n)});
        const commit=(v:number)=>{
          const d=current(mode);
          if(!d||wheel.inert||disabled?.(d)||input.matches(":disabled"))return;
          const next=fixed(clamp(v));
          if(Number(next)!==input.valueAsNumber)change(input,next);
          sync();
        };
        const knob=yield* BrowserHost.mountEffect(Knob,props(0),wheel,{
          key:"studio-dial-"+id,head:false,onEmit:e=>{
            if(wheel.inert)return;
            const unit=integer?1:beats ? .01 : .001;
            const next=clamp(Math.round(e.value/unit)*unit);
            if(drag===undefined){commit(next);return;}
            preview=next;
            input.value=fixed(next);
            knob.setProps(props(next));
          }
        });
        // One checked edit per drag. Keyboard and direct numeric entry are
        // immediate. Cancellation restores the original text and knob.
        let original="";
        wheel.addEventListener("pointerdown",e=>{
          if(e.button!==0||drag!==undefined)return;
          drag=e.pointerId;preview=undefined;original=input.value;bound=current(mode);
        },true);
        // Chromium can classify a vertical knob turn as a fling and eat
        // the next tap (for example Undo). Only consume movement that
        // starts on the wheel. The rest of the bank scrolls normally.
        wheel.addEventListener("touchmove",e=>{
          if(e.cancelable && !wheel.inert)e.preventDefault();
        },{passive:false});
        const end=(e:PointerEvent)=>{
          if(drag!==e.pointerId)return;
          const value=preview,d=current(mode);
          drag=preview=undefined;
          if(!d||!bound||d.plan!==bound.plan||d.scene!==bound.scene||d.stem!==bound.stem||
              d.key!==bound.key||d.section!==bound.section||d.relay!==bound.relay)return;
          input.value=original;
          if(value!==undefined && e.type==="pointerup")commit(value);
          else knob.setProps(props(input.valueAsNumber));
        };
        for(const type of ["pointerup","pointercancel","lostpointercapture"] as const)
          wheel.addEventListener(type,end);
        if(beats||bank)slot.addEventListener("keydown",e=>{
          if(!wheel.contains(e.target as Node))return;
          const amount=integer?1:beats?(e.shiftKey ? .01 : .25):(e.shiftKey ? .002 : .02);
          const steps:Record<string,number>={ArrowUp:1,ArrowRight:1,ArrowLeft:-1,ArrowDown:-1,PageUp:4,PageDown:-4};
          if(!(e.key in steps))return;
          e.preventDefault();e.stopPropagation();
          commit(input.valueAsNumber+steps[e.key]*amount);
        },true);
        let last="";
        render[mode].push(d=>{
          if(drag!==undefined && bound?.plan===d.plan && bound.stem===d.stem && bound.scene===d.scene &&
              bound.key===d.key && bound.section===d.section && bound.relay===d.relay)return;
          const off=!!disabled?.(d);
          const v=off?0:input.valueAsNumber||0;
          const bounds=limits(d,id);
          lo=Number(fixed(bounds[0]));hi=Math.max(lo,Number(fixed(bounds[1])));
          const locked=off||input.matches(":disabled")||lo===hi;
          const stamp=[v,lo,hi,locked].join("/");
          if(last===stamp)return;
          last=stamp;
          wheel.inert=locked;
          slot.classList.toggle("fixedDial",locked);
          input.readOnly=locked;
          if(off)input.value="0";
          input.min=fixed(lo);input.max=fixed(hi);
          wheel.title=label+" · "+toText(v)+(locked?" · Fixed":" · Shift for fine control · Double-click to reset");
          knob.setProps(props(v));
        });
      });
    }

    // A matrix is a single Tab stop. Arrow navigation follows its visible
    // geometry, including the transposed phone layout and disabled sends.
    function padBank(grid:HTMLElement,mode:Panel,label:string){
      grid.setAttribute("role","group");
      grid.setAttribute("aria-label",label);
      const buttons=()=>Array.from(grid.querySelectorAll<HTMLElement>('.stPad:not([inert]) [role="button"]'));
      let stop:HTMLElement|undefined;
      function tabTo(active:HTMLElement|undefined){
        stop=active;
        for(const btn of buttons())btn.tabIndex=btn===active?0:-1;
      }
      render[mode].push(()=>{
        if(!stop||stop.closest("[inert]")){
          const list=buttons();
          tabTo(list.find(b=>b.getAttribute("aria-pressed")==="true")??list[0]);
        }
      });
      grid.addEventListener("focusin",e=>tabTo(e.target as HTMLElement));
      grid.addEventListener("keydown",e=>{
        const direction:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowDown:1,ArrowUp:-1};
        if(!Object.hasOwn(direction,e.key))return;
        e.preventDefault();
        const axis=e.key==="ArrowLeft"||e.key==="ArrowRight"?"offsetLeft":"offsetTop";
        const cross=axis==="offsetLeft"?"offsetTop":"offsetLeft";
        const origin=e.target as HTMLElement;
        const candidates=buttons().filter(b=>Math.abs(b[cross]-origin[cross])<2 &&
          (b[axis]-origin[axis])*direction[e.key]>0);
        candidates.sort((a,b)=>(a[axis]-b[axis])*direction[e.key]);
        candidates[0]?.focus();
      },true);
    }
    const stems=rack("stems");
    const bank=group(stems,"stBank");
    const top=group(bank,"stLine");
    el(top,"strong","stTitle","Stem routing");
    const address=el(top,"output","stAddress");
    const strip=group(bank,"stChannels");
    for(const i of [0,1]){
      yield* key("stems",strip,"stem-deck-"+i,"Deck "+deck(i),deck(i),colors[i],
        ()=>change(field("stem-deck"),String(i)),d=>(d.stem>>2)===i);
    }
    for(const [i,role] of roles.entries()){
      yield* key("stems",strip,"stem-role-"+role,title(role),role.toUpperCase(),roleInk[i],
        ()=>change(field("stem-role"),role),d=>d.stem%4===i);
    }
    const add=group(stems,"stEmpty");
    el(add,"p","stNote","This part has no stem rule yet.");
    yield* key("stems",add,"stem-add","Add stem","ADD STEM",colors[4],()=>ce("stem-add").click());
    const mixer=group(stems,"stMixer");
    const stripRow=group(mixer,"stKnobRow");
    yield* dial("stems",stripRow,"stem-gain","Level",1,colors[0]);
    yield* dial("stems",stripRow,"stem-depth","Visual depth",.85,colors[2]);
    yield* dial("stems",stripRow,"stem-duck","Duck depth",.35,colors[1],d=>(selected(d)?.by??-1)<0);
    const gates=group(stripRow,"stGates");
    for(const k of ["mute","solo"] as const){
      yield* key("stems",gates,"stem-"+k,title(k)+" stem",k.toUpperCase(),k==="solo"?colors[6]:"#ff827d",
        ()=>ce("stem-"+k).click(),d=>!!selected(d)?.[k]);
    }
    const motions=group(mixer,"stMotion");
    const motion=group(motions,"stGlyph");
    el(motion,"span","stLabel","Motion");
    motion.append(ce("stem-picture").querySelector("svg")!.cloneNode(true));
    render.stems.push(d=>{
      for(const glyph of motion.querySelectorAll<SVGElement>("[data-shape]"))
        glyph.toggleAttribute("hidden",glyph.dataset.shape!==selected(d)?.motion);
    });
    for(const value of ["veil","sparks","rings","threads","none"]){
      yield* key("stems",motions,"stem-motion-"+value,"Motion · "+title(value),value.toUpperCase(),colors[2],
        ()=>change(field("stem-motion"),value),d=>selected(d)?.motion===value);
    }
    const sends=group(mixer,"stPatch");
    const sendHead=group(sends,"stLine");
    el(sendHead,"strong","stTitle","Sidechain");
    const sendName=el(sendHead,"output","stAddress");
    yield* key("stems",sendHead,"stem-off","Disconnect sidechain","OFF",colors[3],
      ()=>change(field("stem-by"),"-1"),d=>selected(d)?.by===-1);
    const sendGrid=group(sends,"stSendGrid");
    el(sendGrid,"span","stLabel","From");
    for(const name of roles)el(sendGrid,"span","stLabel",title(name));
    for(const i of [0,1]){
      el(sendGrid,"b","", "Deck "+deck(i)).style.color=colors[i];
      for(let r=0;r<4;r++){
        const n=i*4+r;
        yield* pad("stems",sendGrid,String(n),colors[i],
          d=>"Sidechain from "+deck(i)+" "+roles[r]+" to "+deck(d.stem>>2)+" "+roles[d.stem%4],
          d=>selected(d)?.by===n,()=>change(field("stem-by"),String(n)),
          d=>n===d.stem||!d.plan.stems?.[n]?.declared);
      }
    }
    padBank(sendGrid,"stems","Sidechain source");
    const sendHint=el(sends,"p","stNote");
    render.stems.push(d=>{
      const item=selected(d),sender=item?.by??-1;
      const dest=deck(d.stem>>2)+" · "+title(roles[d.stem%4]);
      put(address,dest+(item?.mute?" · Muted":item?.solo?" · Solo":""));
      address.style.color=d.plan.decks[d.stem>>2].ink;
      mixer.hidden=!item?.declared;
      add.hidden=!!item?.declared;
      put(sendName,sender<0?"Disconnected":deck(sender>>2)+" "+title(roles[sender%4])+" → "+dest.replace(" · "," "));
      put(sendHint,ce("stem-hint").textContent??"");
    });

    function* matrix(mode:"conduct"|"scenes",parent:HTMLElement){
      const rule=mode==="conduct",prefix=rule?"conduct":"scene",count=rule?8:4;
      const selectedRow=(d:Draft)=>rule?d.section:d.scene;
      const sources=(d:Draft)=>(rule?d.plan.conduct!.rules[d.section]:d.plan.counterpoint!.scenes[d.scene]).sources;
      const matrix=group(parent,"stMatrix");
      const heading=el(matrix,"span","stLabel","Source");
      for(let n=0;n<count;n++){
        const caption=el(matrix,"span","stLabel",choices[n]);
        caption.style.color=colors[n];
        caption.title=tips[n];
      }
      for(const [r,name] of roles.entries()){
        const legend=group(matrix,"stRole");
        el(legend,"strong","",title(name));
        const route=el(legend,"span","");
        render[mode].push(d=>{
          const source=sources(d)[r];
          put(route,choices[source]);
          route.style.color=colors[source];
        });
        for(let n=0;n<count;n++){
          yield* pad(mode,matrix,prefix+"-"+name+"-"+n,colors[n],
            d=>(rule?sections[d.section]:"Scene "+(d.scene+1))+" · "+name+" · "+tips[n]+
              (n<2?" ("+d.plan.decks[n].name+")":""),
            d=>sources(d)[r]===n,d=>{
              // Row elements are replaced after checked edits. Always
              // resolve the current native field at strike time.
              const row=ce(prefix+"-rows").children[selectedRow(d)];
              change(row.querySelector<HTMLSelectElement>('select[data-role="'+name+'"]')!,String(n));
            });
        }
      }
      padBank(matrix,mode,rule?"Adaptive sources":"Scene sources");
      render[mode].push(d=>{
        put(heading,rule?sections[d.section]:"Scene "+digits(d.scene+1));
      });
    }
    const scenes=rack("scenes");
    const memories=group(scenes,"stMemories");
    const sceneHead=group(memories,"stLine");
    const sceneLabel=el(sceneHead,"output","stAddress");
    for(const [k,word] of [["add","Split"],["delete","Delete"]]){
      yield* key("scenes",sceneHead,"scene-"+k,word+" scene",word.toUpperCase(),k==="add"?colors[4]:colors[1],
        ()=>ce("scene-"+k).click(),undefined,()=>field("scene-"+k).disabled);
    }
    const sceneKeys=group(memories,"stSceneKeys");
    for(let i=0;i<16;i++){
      yield* key("scenes",sceneKeys,"scene-"+i,"Recall scene "+(i+1),digits(i+1),colors[4],
        ()=>ce("scene-rows").querySelector<HTMLButtonElement>('button[data-scene="'+i+'"]')!.click(),
        d=>d.scene===i,undefined,d=>i<d.plan.counterpoint!.scenes.length);
    }
    move(memories,ce("scene-strip"));
    const ruler=group(memories,"stRuler");
    const ticks=Array.from({length:5},()=>el(ruler,"span","stLabel"));
    render.scenes.push(d=>ticks.forEach((v,i)=>put(v,fixed(i*d.plan.cycle/4))));
    const scenePatch=group(scenes,"stScenePatch");
    yield* matrix("scenes",scenePatch);
    const timings=group(scenePatch,"stTiming");
    yield* dial("scenes",timings,"scene-beat","Start",0,colors[4]);
    yield* dial("scenes",timings,"scene-fade","Fade",.5,colors[2]);
    const sceneHint=el(scenes,"p","stNote");
    render.scenes.push(d=>{
      const points=d.plan.counterpoint!.scenes;
      put(sceneLabel,"Scene "+digits(d.scene+1)+" / "+digits(points.length)+" · "+d.plan.cycle+" beats");
      put(sceneHint,ce("scene-hint").textContent?.replace("Pick a source in each cell.","Select one pad per stem.")??"");
    });

    const rules=rack("conduct");
    const sectionsRow=group(rules,"stSections");
    for(const [i,section] of sections.entries()){
      yield* key("conduct",sectionsRow,"section-"+i,"Edit "+section+" rule",section.toUpperCase(),colors[5],
        ()=>ce("conduct-rows").querySelector<HTMLButtonElement>('button[data-section="'+i+'"]')!.click(),
        d=>d.section===i);
    }
    yield* matrix("conduct",rules);
    const policy=group(rules,"stKnobRow");
    yield* dial("conduct",policy,"conduct-every","Every",2,colors[0]);
    yield* dial("conduct",policy,"conduct-fade","Fade",.5,colors[2]);
    yield* dial("conduct",policy,"conduct-confidence","Confidence",.65,colors[4]);
    yield* dial("conduct",policy,"conduct-priority","Priority",.8,colors[5]);
    const policyNote=el(rules,"p","stNote");
    const help=el(rules,"p","stNote stLegend");
    help.textContent="Auto listens to both decks. Focus follows the winning deck. Other takes its partner. Scene recalls your written routing.";
    render.conduct.push(d=>{
      put(policyNote,sections[d.section]+" priority · "+ce("conduct-hint").textContent);
    });
    const timeline=rack("timeline");
    const clock=group(timeline,"stClock");
    el(clock,"span","stLabel","Clock");
    for(const i of [0,1]){
      yield* key("timeline",clock,"clock-"+i,"Lead deck "+deck(i),deck(i),colors[i],
        ()=>change(field("master"),String(i)),()=>field("master").value===String(i));
    }
    const cycle=el(clock,"label","stLabel","Cycle · beats");
    cycle.htmlFor="ce-cycle";
    move(clock,field("cycle"));
    const lanes=group(timeline,"stLanes");
    for(const [i,lane] of ["mix","pull","scatter"].entries()){
      const original=ce("timeline").querySelector<HTMLButtonElement>('[data-lane="'+lane+'"]')!;
      yield* key("timeline",lanes,"lane-"+lane,"Edit "+lane+" curve",lane.toUpperCase(),colors[i],
        ()=>original.click(),()=>original.getAttribute("aria-pressed")==="true");
    }
    move(timeline,ce("plot"));
    const tools=group(timeline,"stNavigation");
    const count=el(tools,"output","stAddress");
    for(const [k,name] of [["prev","Prev"],["next","Next"],["add","Add"],["delete","Delete"]]){
      yield* key("timeline",tools,"key-"+k,name+" key",name.toUpperCase(),k==="delete"?colors[1]:colors[0],
        ()=>ce(k).click(),undefined,()=>field(k).disabled);
    }
    render.timeline.push(()=>put(count,ce("counter").textContent??""));
    const values=group(timeline,"stKnobRow");
    yield* dial("timeline",values,"beat","Beat",0,colors[4]);
    yield* dial("timeline",values,"mix","Mix",.5,colors[0]);
    yield* dial("timeline",values,"pull","Pull",.5,colors[1]);
    yield* dial("timeline",values,"scatter","Scatter",.5,colors[2]);
    ce("timeline").querySelector(".ce-values")!.after(timeline);
    yield* mountSceneTools({memories,sendGrid,key,read,render,sync});
    yield* mountBanks({rack,render,key,dial,move,sync,read});
    return sync;
  });
}
