// The sockets and cable geometry belong to the local editor. Use the same
// hardware keys and rotary controls as the rest of Conductor for its rack.
import { Knob, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scheduler } from "effect";

const colours:Record<string,string>={depth:"#ffc489",delay:"#b7a1ff",send:"#7ee8ce",
  pull:"#7adffc",scatter:"#c3acff",flash:"#ff9cca",mix:"#ffb271"};
export function mountPatch(){
  return Effect.gen(function*(){
    const panel=document.getElementById("ce-patch") as HTMLFieldSetElement|null;
    if(!panel)return;
    const current=()=>panel.closest("dialog")?.open && !panel.disabled && !panel.hidden;
    const refresh:Array<()=>void>=[];
    const scheduler=new Scheduler.MixedScheduler("sync");
    for(const slot of panel.querySelectorAll<HTMLElement>("[data-patch-key]")){
      const native=slot.querySelector("button")!;
      const id=slot.dataset.patchKey!;
      const ring=id==="remove"?"#ff7d93":id.includes("0")?"#7adffc":"#ff996e";
      const host=document.createElement("div");
      host.className="hw panelPart patchCap";
      slot.append(host);
      const read=()=>{
        const lit=native.getAttribute("aria-pressed")==="true";
        return {shape:"Key" as const,label:native.title||native.textContent!,
          hint:native.title||native.textContent!,legend:native.textContent!.toUpperCase(),
          lit,ring,ink:lit||id==="remove"?ring:"#f8eedf",disabled:native.matches(":disabled"),
          ...(native.hasAttribute("aria-pressed")?{on:lit}:{})};
      };
      const button=yield* BrowserHost.mountEffect(PushButton,read(),host,{
        key:"patch-"+id,head:false,onEmit:event=>{
          if(event._tag==="Pressed"&&current()&&!slot.hidden)native.click();
        }
      }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
      refresh.push(()=>button.setProps(read()));
    }
    for(const host of panel.querySelectorAll<HTMLElement>("[data-patch-knob]")){
      const name=host.dataset.patchKnob!;
      const input=host.nextElementSibling as HTMLInputElement;
      const info=host.closest<HTMLElement>(".patchInspector")!;
      const low=Number(input.min),high=Number(input.max),delay=name==="delay";
      host.style.setProperty("--knob-accent",colours[name]);
      host.dataset.knobMaterial=delay?"Aluminium":"Matte";
      let drag:{id:number;value:string;binding:string|undefined}|undefined;
      const read=()=>{
        const value=Number.isFinite(input.valueAsNumber)?input.valueAsNumber:low;
        return {label:delay?"Delay in beats":input.labels![0].textContent!,value,min:low,max:high,
          valueText:delay?value+" beats":Math.round(value*10000)/100+"%",
          rest:delay||name==="mix"?.5:0,taper:"Linear" as const};
      };
      const valid=()=>current()&&!host.parentElement!.hidden&&!input.matches(":disabled");
      const apply=()=>input.dispatchEvent(new Event("change",{bubbles:true}));
      function set(value:number){
        if(!valid()||drag&&drag.binding!==info.dataset.patchBinding)return;
        const next=Number(Math.max(low,Math.min(high,value)).toFixed(5));
        if(next===input.valueAsNumber)return;
        input.value=String(next);
        if(drag)dial.setProps(read());else apply();
      }
      const dial=yield* BrowserHost.mountEffect(Knob,read(),host,{
        key:"patch-dial-"+name,head:false,onEmit:event=>set(event.value)
      }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
      host.addEventListener("pointerdown",e=>{
        if(e.button===0&&valid()&&!drag)drag={id:e.pointerId,value:input.value,binding:info.dataset.patchBinding};
      },true);
      const finish=(e:PointerEvent)=>{
        if(e.pointerId!==drag?.id)return;
        const {value,binding}=drag;
        drag=undefined;
        if(!valid()||info.dataset.patchBinding!==binding)return;
        if(e.type==="pointerup"&&input.value!==value)apply();
        else {input.value=value;dial.setProps(read());}
      };
      for(const event of ["pointerup","pointercancel","lostpointercapture"] as const)host.addEventListener(event,finish);
      if(delay)host.parentElement!.addEventListener("keydown",e=>{
        if(!host.contains(e.target as Node))return;
        if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        set(input.valueAsNumber+(["ArrowUp","ArrowRight"].includes(e.key)?1:-1)*(e.shiftKey?.01:.125));
      },true);
      refresh.push(()=>{if(valid()&&!drag)dial.setProps(read());});
    }
    const sync=()=>{for(const update of refresh)update();};
    panel.addEventListener("mleko:patch",sync);
    sync();
    yield* Effect.addFinalizer(()=>Effect.sync(()=>panel.removeEventListener("mleko:patch",sync)));
  });
}
