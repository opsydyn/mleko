import { Knob, Pad, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Fiber, Scheduler } from "effect";

export function transport(play:()=>void, restart:()=>void, next:()=>void, drive:(v:number)=>void){
  const host=(id:string)=>document.getElementById(id)!;
  let playing=true;
  const props=()=>({icon:playing?"pause" as const:"play" as const,label:playing?"Pause trace":"Play trace",
    lit:playing,legend:"",ring:"#ff75a1"});
  let sync=()=>{};
  const start=Effect.gen(function*(){
    const main=yield* BrowserHost.mountEffect(PushButton,props(),host("play"),{
      head:false,key:"play",onEmit:e=>{if(e._tag==="Pressed")play()}
    });
    sync=()=>main.setProps(props());
    for(const [id,icon,label,action] of [["restart","previous","Restart trace",restart],["next","next","Next event",next]] as const){
      yield* BrowserHost.mountEffect(PushButton,{legend:"",icon,label,lit:false,ring:"#78ceff"},host(id),{
        head:false,key:id,onEmit:e=>{if(e._tag==="Pressed")action()}
      });
    }
    const dial={label:"Motion intensity",value:.6,min:0,max:1,rest:.6,valueText:"60 percent",taper:"Linear" as const};
    const knob=yield* BrowserHost.mountEffect(Knob,dial,host("drive"),{
      head:false,key:"drive",onEmit:e=>{
        const valueText=Math.round(e.value*100)+" percent";
        knob.setProps({...dial,value:e.value,valueText});drive(e.value);
      }
    });
    yield* Effect.never;
  }).pipe(Effect.scoped, Effect.provideService(Scheduler.Scheduler,new Scheduler.MixedScheduler("sync")));
  const fiber=Effect.runFork(start);
  window.addEventListener("pagehide",e=>{if(!e.persisted)Effect.runFork(Fiber.interrupt(fiber))});
  return (on:boolean)=>{playing=on;sync()};
}

// Studio keeps one scoped hardware surface across cue changes.
export function studioDials(root: HTMLElement, turn:(key:string,value:number)=>void){
  type Dial={key:string,label:string,value:number,text:string,rest:number,disabled:boolean};
  const sync=new Map<string,(state:Dial)=>void>();
  const start=Effect.gen(function*(){
    for(const key of ['hz','gain','threshold','ratio','spread']){
      const slot=document.createElement('div'),face=document.createElement('div');
      const label=document.createElement('button'),readout=document.createElement('output');
      slot.dataset.dial=key;
      face.dataset.knobMaterial="Aluminium";
      face.className="studioFace";
      label.dataset.parameter=key;
      slot.append(label,face,readout);root.append(slot);
      const props=(name:string,value:number,rest:number,valueText:string)=>({
        label:name,value,min:0,max:1,rest,valueText,taper:"Linear" as const
      });
      const dial=yield* BrowserHost.mountEffect(Knob,props(key,0,0,""),face,{
        head:false,key:root.id+"-"+key,onEmit:e=>{if(!face.inert)turn(key,e.value)}
      });
      sync.set(key,s=>{
        label.textContent=s.label;readout.textContent=s.text;
        face.inert=s.disabled;
        dial.setProps(props(s.label,s.value,s.rest,s.text));
      });
    }
    yield* Effect.never;
  }).pipe(Effect.scoped,Effect.provideService(Scheduler.Scheduler,new Scheduler.MixedScheduler("sync")));
  const fiber=Effect.runFork(start);
  window.addEventListener("pagehide",e=>{if(!e.persisted)Effect.runFork(Fiber.interrupt(fiber))});
  return (s:Dial)=>sync.get(s.key)?.(s);
}

// The pad light follows the public label only. Keep source routing and
// measured levels out of the hardware surface, including its ARIA labels.
export function listeningPads(press:(label:string)=>void){
  const lamps:Array<(active:string|null)=>void>=[];
  const start=Effect.gen(function*(){
    for(const name of ["a","b","x"]){
      const slot=document.getElementById("bfPad"+name.toUpperCase())!;
      const props=(lit:boolean)=>({label:"Listen to "+name.toUpperCase(),status:"",
        color:name==="x"?"#ff91b5":"#8df4d7",lit});
      const pad=yield* BrowserHost.mountEffect(Pad,props(false),slot,{
        key:"listen-"+name,head:false,onEmit:e=>{if(e._tag==="Struck")press(name)}
      });
      const button=slot.querySelector<HTMLElement>('[role="button"]')!;
      button.setAttribute("aria-keyshortcuts",name.toUpperCase());
      button.setAttribute("aria-pressed","false");
      let lit=false;
      lamps.push(active=>{
        if(lit===(name===active))return;
        lit=name===active;
        pad.setProps(props(lit));
        button.setAttribute("aria-pressed",String(lit));
      });
    }
    yield* Effect.never;
  }).pipe(Effect.scoped, Effect.provideService(Scheduler.Scheduler,new Scheduler.MixedScheduler("sync")));
  const fiber=Effect.runFork(start);
  window.addEventListener("pagehide",e=>{if(!e.persisted)Effect.runFork(Fiber.interrupt(fiber))});
  return (active:string|null)=>{for(const light of lamps)light(active)};
}
