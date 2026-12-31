// Scene transformations edit a checked draft in one source operation. The
// clipboard holds deck indices, so renaming a deck cannot leave an old name.
import { Cables, Port, type CableLine } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scheduler, type Scope } from "effect";
import type { Draft } from "./studio.ts";

type Token={start:number;end:number;text:string};
type Rule={beat:Token;fade:Token;end:number;vocals:Token;drums:Token;bass:Token;harmony:Token};
type Change=[Pick<Token,"start"|"end">,string];
export type SceneSyntax={
  scenes:Rule[];
  parts:Token[];
  header:{cycle:Token};
  replace:(edits:Change[])=>string;
  setScene:(index:number,patch:Record<string,string|number>)=>string;
  setSidechain:(target:number,sender:number)=>string;
};
type Refresh=(d:Draft)=>void;
type Test=(d:Draft)=>boolean;
type Surface={
  render:Record<"scenes"|"stems",Refresh[]>;
  key:(mode:"scenes",parent:HTMLElement,id:string,label:string,legend:string,color:string,
    action:Refresh,on?:Test,disabled?:Test)=>Effect.Effect<HTMLDivElement,never,Scope.Scope>;
  read:()=>Draft|undefined;
  sync:()=>void;
  memories:HTMLElement;
  sendGrid:HTMLElement;
};
const roles=["vocals","drums","bass","harmony"] as const;
const mint="#83e7c6",violet="#c1a5ff",gold="#ffd381",rose="#ff98bf";
const digits=(n:number)=>String(n+1).padStart(2,"0");
const points=(d:Draft)=>d.plan.counterpoint!.scenes;
const ticks=(n:number)=>Math.round(n*1e8);
const beats=(n:number)=>(n/1e8).toFixed(8).replace(/\.?0+$/,"");
const span=(d:Draft,i:number)=>ticks(points(d)[i+1]?.beat??d.plan.cycle)-ticks(points(d)[i].beat);
const extension=(d:Draft)=>Math.ceil(span(d,d.scene)/1e8);
const duplicateBlocked=(d:Draft)=>points(d).length>=16 || d.plan.cycle+extension(d)>256;
const watching=(d:Draft)=>d.auditioning && d.auditionSceneIndex===d.scene;
const put=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};
function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,cls:string,text=""){
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=text;
  parent.append(el);
  return el;
}

// Move the duration and the fade with the four assignments. An adjacent
// exchange only changes one boundary, even for fractional-beat scenes.
function move(d:Draft,delta:number){
  const index=d.scene+delta,first=Math.min(index,d.scene);
  const [a,b]=d.syntax.scenes.slice(first,first+2);
  const end=ticks(points(d)[first].beat)+span(d,first+1);
  const edits:Change[]=[[b.beat,beats(end)]];
  for(const k of ["fade",...roles] as const){
    edits.push([a[k],b[k].text],[b[k],a[k].text]);
  }
  d.editScenes(d.syntax.replace(edits),index);
}

// Append past the old cycle edge, leaving every existing beat in place.
// A cycle has a whole number of beats. Round the new slot up if needed.
function duplicate(d:Draft){
  const s=d.syntax,scene=s.scenes[d.scene],last=s.scenes.at(-1)!;
  const source=s.parts.map(t=>t.text).join("");
  const nl=source.includes("\r\n")?"\r\n":"\n";
  const indent=source.slice(source.lastIndexOf("\n",last.beat.start-1)+1,last.beat.start).match(/^[ \t]*/)![0];
  const tail=source.slice(last.end).match(/^[ \t]*(?:#[^\r\n]*)?(?=\r?\n|$)/)?.[0]??"";
  const end=last.end+tail.length;
  const picks=roles.map(r=>r+": "+scene[r].text).join(", ");
  const line="scene("+d.plan.cycle+"beat, fade: "+scene.fade.text+"beat, "+picks+")";
  d.editScenes(s.replace([[s.header.cycle,String(d.plan.cycle+extension(d))],
    [{start:end,end},nl+indent+line]]),s.scenes.length);
}

export function mountSceneTools({render,key,read,sync,memories,sendGrid}:Surface){
  return Effect.gen(function*(){
    const strip=node(memories,"div","scTools");
    const note=node(memories,"output","scInfo");
    note.setAttribute("aria-live","polite");
    type Clip={session:number;index:number;fade:string;picks:readonly number[]};
    let clip:Clip|undefined;
    const available=(d:Draft)=>clip?.session===d.session;
    function copy(d:Draft){
      clip={session:d.session,index:d.scene,fade:d.syntax.scenes[d.scene].fade.text,
        picks:[...points(d)[d.scene].sources]};
      sync();
    }
    function paste(d:Draft){
      if(!clip||!available(d))return;
      const length=span(d,d.scene);
      const fade=ticks(+clip.fade)>length?beats(length):clip.fade;
      const patch=Object.fromEntries(roles.map((role,i)=>[role,clip!.picks[i]]));
      d.editScenes(d.syntax.setScene(d.scene,{...patch,fade}),d.scene);
    }
    yield* key("scenes",strip,"scene-copy","Copy scene assignments and fade","COPY",mint,copy);
    yield* key("scenes",strip,"scene-paste","Paste scene into this slot","PASTE",mint,paste,undefined,d=>!available(d));
    yield* key("scenes",strip,"scene-duplicate","Duplicate scene at cycle end","DUPLICATE",gold,duplicate,undefined,duplicateBlocked);
    yield* key("scenes",strip,"scene-left","Move scene earlier","◂ EARLIER",violet,d=>move(d,-1),undefined,d=>!d.scene);
    yield* key("scenes",strip,"scene-right","Move scene later","LATER ▸",violet,d=>move(d,1),undefined,d=>d.scene>=points(d).length-1);
    yield* key("scenes",strip,"scene-audition","Audition this scene","AUDITION",rose,
      d=>d.auditionScene(d.scene),watching);
    render.scenes.push(d=>{
      const selected=watching(d);
      const copy=available(d) && clip?"Copied "+digits(clip.index)+
        (ticks(+clip.fade)>span(d,d.scene)?" · Fade shortened to fit on paste":""):"";
      const extra=duplicateBlocked(d)?"": "Duplicate extends the cycle by "+extension(d)+(extension(d)===1?" beat":" beats");
      put(note,[selected?"Hearing "+digits(d.scene)+" · Press Audition to stop":copy,extra].filter(Boolean).join("   /   "));
      note.classList.toggle("hearing",selected);
    });

    // Two labelled rows expose the full stem sidechain graph. The pad bank
    // below it stays available for one-handed edits to the selected stem.
    const bay=node(sendGrid.parentElement!,"div","scPatch");
    sendGrid.before(bay);
    const board=node(bay,"div","scBoard");
    const caption=node(bay,"output","scInfo");
    caption.setAttribute("aria-live","polite");
    const dialog=document.getElementById("studio") as HTMLDialogElement;
    const scheduler=new Scheduler.MixedScheduler("sync");
    const port=(i:number,out:boolean)=>({
      id:"sc-"+(out?"out":"in")+"-"+i,
      direction:out?"Out" as const:"In" as const,kind:"Control" as const,
      label:(i<4?"A ":"B ")+roles[i%4]+(out?" send":" duck input")
    });
    const ports=Array.from({length:16},(_,i)=>port(i%8,i<8));
    const idOf=(i:number)=>ports[i].id;
    let holding=-1,prior:Draft["plan"]|undefined,message="";
    function press(id:string,action:string){
      const d=read();
      if(!d||!dialog.open||dialog.dataset.panel!=="stems")return;
      const i=ports.findIndex(p=>p.id===id);
      if(i<0||!d.plan.stems?.[i%8]?.declared)return;
      let dest=-1,send=-1;
      message="";
      if(action==="Cancelled" || i===holding)holding=-1;
      else if(action==="Unpatched"){
        holding=-1;
        if(i>=8)dest=i-8;
        else message="Use Delete on a duck input to unplug its cable.";
      }else if(holding<0 || (holding<8)===(i<8))holding=i;
      else{
        dest=Math.max(i,holding)-8;
        send=Math.min(i,holding);
        holding=-1;
        if(dest===send){
          message="Choose two different stems.";
          dest=-1;
        }else if(d.plan.stems[dest].by===send)send=-1;
      }
      if(dest>=0&&d.plan.stems[dest].by!==send)
        d.editSidechain(d.syntax.setSidechain(dest,send),dest);
      sync();
    }
    const wires=yield* BrowserHost.mountEffect(Cables,{cables:[]},board,{
      key:"stem-sidechains",head:false,onEmit:e=>{
        if(e._tag==="Cancelled"){holding=-1;message="";sync();}
        else press(e.port,e._tag);
      }
    }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
    const refreshPorts:Refresh[]=[];
    for(const out of [true,false]){
      const lane=node(board,"div","scLane");
      const labels=node(lane,"div","scLabels");
      for(const deck of ["A","B"])node(labels,"b","",deck+(out?" · send":" · duck"));
      const row=node(lane,"div","scSockets");
      if(!out)lane.append(labels);
      for(let j=0;j<8;j++){
        const k=(out?0:8)+j,meta=ports[k];
        const cell=node(row,"div","scCell");
        const text=node(cell,"span","",["Vox","Drm","Bass","Har"][j%4]);
        const slot=node(cell,"div","scSocket");
        if(!out)cell.append(text);
        const host=yield* BrowserHost.mountEffect(Port,{...meta,joined:[]},slot,{
          key:meta.id,head:false,onEmit:e=>press(meta.id,e._tag)
        }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
        let last="";
        refreshPorts.push(d=>{
          const stems=d.plan.stems!,disabled=!stems[j].declared;
          const links=out?stems.flatMap((s,n)=>s.declared&&s.by===j?[n+8]:[]):
            disabled||stems[j].by<0?[]:[stems[j].by];
          const joined=links.map(n=>ports[n].label);
          const plugs=links.map(n=>d.plan.decks[(out?j:n)>>2].ink);
          const signature=[holding,disabled,...joined,...plugs].join("/");
          cell.classList.toggle("scCurrent",!out&&j===d.stem);
          if(signature===last)return;
          last=signature;
          slot.inert=disabled;
          slot.title=meta.label+(joined.length?" · "+joined.join(", "):"");
          host.setProps({...meta,joined,plugs,...(holding>=0?{held:ports[holding]}:{})});
        });
      }
    }
    // A cancelled patch must never dismiss the editor or drop the old cable.
    board.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&holding>=0){e.preventDefault();holding=-1;message="";sync();}
    },true);
    let signature="";
    render.stems.push(d=>{
      if(prior!==d.plan){holding=-1;message="";prior=d.plan;}
      if(!d.plan.stems?.[d.stem]?.declared)return;
      for(const update of refreshPorts)update(d);
      const cables:CableLine[]=d.plan.stems.flatMap((s,i)=>s.declared&&s.by>=0?
        [{from:idOf(s.by),to:idOf(i+8),colour:d.plan.decks[s.by>>2].ink}]:[]);
      const held=holding>=0?{port:idOf(holding),colour:d.plan.decks[(holding%8)>>2].ink}:undefined;
      const next=JSON.stringify([cables,held]);
      if(next!==signature){signature=next;wires.setProps({cables,held});}
      put(caption,holding>=0?ports[holding].label+" · Choose the other end or press Esc":
        message||"Drag or tap two jacks. Repeat the same pair to unplug.");
    });
  });
}
