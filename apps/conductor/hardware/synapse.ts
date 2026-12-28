import { Knob, PushButton } from "@opsydyn/effect-knobs";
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
