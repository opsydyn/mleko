// The score owns preview state. These hosts read a face and send gestures
// back to the local editor without becoming a second source of score data.
import { Knob, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect } from "effect";

type Face={label:string;legend:string;color:string;on:boolean;disabled:boolean;value?:number};
type Mount=HTMLElement & {face:Face;strike:(n?:number)=>void};
export function mountRehearsal(){
  return Effect.gen(function*(){
    const slots=document.querySelectorAll<Mount>("#studio [data-rehearsal]");
    for(const node of slots){
      const key="monitor-"+node.dataset.rehearsal;
      const props=()=>{
        const {label,legend,color,on,disabled}=node.face;
        return {shape:"Key" as const,label,legend,ring:color,lit:on,on,disabled,ink:on?color:"#f7ebdd",hint:label};
      };
      const rotary=()=>{
        const {value=0,label}=node.face;
        return {label,value,rest:.5,min:0,max:1,taper:"Linear" as const,valueText:Math.round(100*value)+"%"};
      };
      let sync:()=>void;
      if(node.dataset.rehearsal==="write"){
        const knob=yield* BrowserHost.mountEffect(Knob,rotary(),node,{
          head:false,key,onEmit:event=>{if(!node.face.disabled)node.strike(event.value);}
        });
        sync=()=>{node.inert=node.face.disabled;knob.setProps(rotary());};
      }else{
        const button=yield* BrowserHost.mountEffect(PushButton,props(),node,{
          head:false,key,onEmit:event=>{
            if(event._tag==="Pressed"&&!node.face.disabled)node.strike();
          }
        });
        sync=()=>button.setProps(props());
      }
      sync();
      node.addEventListener("mleko:face",sync);
      yield* Effect.addFinalizer(()=>Effect.sync(()=>node.removeEventListener("mleko:face",sync)));
    }
  });
}
