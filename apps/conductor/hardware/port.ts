// Device discovery, score edits and transport actions belong to the host.
// Mounted hardware keys and their light states follow the same checked score.
import { PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scheduler } from "effect";

type KeyState={legend:string;label:string;ring:string;on?:boolean;disabled?:boolean};
export function mountPort(trace=false,desk=false){
  return Effect.gen(function*(){
    const rack=document.querySelector<HTMLElement & {
      keys?:{face:(key:string)=>KeyState;press:(key:string)=>void}
    }>(desk?"#deskRail":trace?"#traceRack":"#portPanel");
    const keys=rack?.keys;
    if(!keys)return;
    const scheduler=new Scheduler.MixedScheduler("sync");
    for(const slot of document.querySelectorAll<HTMLElement>(desk?"[data-desk-key]":trace?"[data-trace-key]":"[data-port-key]")){
      const key=(desk?slot.dataset.deskKey:trace?slot.dataset.traceKey:slot.dataset.portKey)!;
      slot.classList.add("hw","panelPart","ioKey");
      const props=()=>{
        const {legend,label,ring,on,disabled}=keys.face(key);
        return {shape:"Key" as const,legend:legend.toUpperCase(),label,ring,hint:label,
          lit:on===true,ink:on?ring:"#fff2e0",disabled:!!disabled,...(on===undefined?{}:{on})};
      };
      const initial=props();
      let previous=JSON.stringify(initial);
      const face=yield* BrowserHost.mountEffect(PushButton,initial,slot,{
        key:(desk?"desk-":trace?"trace-":"port-")+key,head:false,onEmit:e=>{
          if(e._tag==="Pressed"&&!keys.face(key).disabled)keys.press(key);
        }
      }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
      slot.addEventListener("mleko:io",()=>{
        const next=props(),id=JSON.stringify(next);
        if(previous===id)return;
        previous=id;
        face.setProps(next);
      });
    }
  });
}
