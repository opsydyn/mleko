// Routing edits go through the same token-bound controls as the numeric fields.
// Every accepted edit rebuilds that form. Reuse the hardware by parameter and
// occurrence, independent of offsets in the source (which change on each edit).
import { mountPatch } from "./patch.ts";
import { Knob, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scope } from "effect";

const resets:Record<string,number>={
  trim:1, offset:0, speed:1, depth:0, delay:.5, send:0, pull:0, scatter:0, flash:0, mix:.5
};
const tones:Record<string,string>={
  depth:"#ffc489", send:"#89e9d0", delay:"#c3acff", scatter:"#c3acff", flash:"#ff9cca", mix:"#ffba86"
};

type Field=HTMLInputElement|HTMLSelectElement;
type Part={
  node:HTMLDivElement;
  field:Field;
  update:()=>void;
};

function description(field:Field){
  const row=field.closest(".ce-fields")!;
  return row.previousElementSibling!.textContent+" · "+field.parentElement!.firstChild!.textContent;
}
function commit(field:Field){
  const active=document.activeElement;
  const focused=active instanceof HTMLElement && active.closest(".routeHardware");
  field.dispatchEvent(new Event("change",{bubbles:true}));
  if(focused && active.isConnected)active.focus({preventScroll:true});
}

export function mountRouting(){
  return Effect.gen(function*(){
    yield* mountPatch();
    const scope=yield* Scope.Scope;
    const panel=document.getElementById("ce-routing") as HTMLFieldSetElement;
    const parts=new Map<string,Part>();
    function makeKnob(part:Part,key:string,param:string){
      const {node}=part;
      node.dataset.routeDial=param;
      node.dataset.knobMaterial="Matte";
      if(tones[param])node.style.setProperty("--route-ink",tones[param]);
      const read=()=>{
        const field=part.field as HTMLInputElement;
        const value=Number.isFinite(field.valueAsNumber)?field.valueAsNumber:resets[param]!;
        const valueText=param==="speed"?value+"×":param==="delay"||param==="offset"?
          value+(value===1?" beat":" beats"):Math.round(value*10000)/100+"%";
        return {label:description(field),valueText,value,rest:resets[param]!,
          min:Number(field.min),max:Number(field.max),taper:"Linear" as const};
      };
      let drag:{id:number;field:Field;start:string}|undefined;
      function set(value:number){
        const field=part.field as HTMLInputElement;
        if(!field.isConnected || panel.hidden || field.matches(":disabled") || (drag && drag.field!==field))return;
        const next=Number(Math.max(+field.min,Math.min(+field.max,value)).toFixed(5));
        if(Number(field.value)===next)return;
        field.value=String(next);
        if(!drag)commit(field);
        else part.update();
      }
      // Keep capture across the entire drag. A single release writes one
      // undoable score change, while the exact field follows each movement.
      node.addEventListener("pointerdown",e=>{
        if(e.button===0 && !node.inert)drag={id:e.pointerId,field:part.field,start:part.field.value};
      },true);
      function finish(e:PointerEvent){
        if(!drag || e.pointerId!==drag.id)return;
        const {field,start}=drag;
        drag=undefined;
        if(field!==part.field || !field.isConnected || field.value===start)return;
        if(e.type==="pointerup" && !field.matches(":disabled") && !panel.hidden)commit(field);
        else {field.value=start;part.update();}
      }
      for(const type of ["pointerup","pointercancel","lostpointercapture"] as const)
        node.addEventListener(type,finish);
      if(param==="delay" || param==="offset")node.addEventListener("keydown",e=>{
        const steps:Record<string,number>={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:4,PageDown:-4};
        if(!Object.hasOwn(steps,e.key))return;
        e.preventDefault();e.stopImmediatePropagation();
        set(Number(part.field.value)+steps[e.key]*(e.shiftKey?.01:.125));
      },true);
      node.addEventListener("click",e=>e.preventDefault());
      Effect.runFork(Scope.provide(scope)(Effect.gen(function*(){
        const dial=yield* BrowserHost.mountEffect(Knob,read(),node,{
          key,head:false,onEmit:event=>set(event.value)
        });
        part.update=()=>{
          const props=read();
          node.inert=part.field.matches(":disabled");
          node.title=props.label+" · "+props.valueText+" · Shift for fine control. Double-click to reset.";
          dial.setProps(props);
        };
        part.update();
      })));
    }

    function makeSignals(part:Part,key:string){
      const {node}=part;
      node.classList.add("routeSignals");
      node.setAttribute("role","group");
      const options=[...(part.field as HTMLSelectElement).options];
      Effect.runFork(Scope.provide(scope)(Effect.gen(function*(){
        const refresh:Array<()=>void>=[];
        for(const option of options){
          const value=option.value;
          const slot=document.createElement("div");
          let pressed:Field|undefined;
          slot.addEventListener("pointercancel",()=>{pressed=undefined;},true);
          slot.addEventListener("blur",()=>{pressed=undefined;},true);
          slot.dataset.routeSignal=value;
          node.append(slot);
          const read=()=>{
            const selected=part.field.value===value;
            return {shape:"Key" as const,label:description(part.field)+" · "+option.text,
              legend:option.text.toUpperCase(),lit:selected,on:selected,
              ring:"#7de7ce",disabled:part.field.matches(":disabled")};
          };
          const button=yield* BrowserHost.mountEffect(PushButton,read(),slot,{
            key:key+"-"+value,head:false,onEmit:event=>{
              // A release leaves the key up before its row moves to the new form.
              if(event._tag==="Pressed"){pressed=part.field;return;}
              const down=pressed;
              pressed=undefined;
              if(down!==part.field || !part.field.isConnected || panel.hidden ||
                part.field.matches(":disabled") || part.field.value===value)return;
              part.field.value=value;
              commit(part.field);
            }
          });
          refresh.push(()=>button.setProps(read()));
        }
        part.update=()=>{
          node.setAttribute("aria-label",description(part.field));
          for(const update of refresh)update();
        };
        part.update();
      })));
    }

    let previous:Element|null=null,disabled=false;
    function sync(){
      if(panel.hidden || (previous===panel.firstElementChild && disabled===panel.disabled))return;
      previous=panel.firstElementChild;
      disabled=panel.disabled;
      const counts=new Map<string,number>();
      for(const field of panel.querySelectorAll<Field>("[data-route-param]")){
        const param=field.dataset.routeParam!;
        if(param!=="signal" && !Object.hasOwn(resets,param))continue;
        const count=counts.get(param)??0;
        counts.set(param,count+1);
        const key="route-"+param+"-"+count;
        const label=field.parentElement!;
        const row=label.parentElement!;
        let part=parts.get(key);
        if(!part){
          const node=document.createElement("div");
          node.className="hw panelPart routeHardware";
          part={node,field,update:()=>{}};
          parts.set(key,part);
          if(param==="signal")makeSignals(part,key);
          else makeKnob(part,key,param);
        }
        part.field=field;
        const {node}=part;
        if(param==="signal"){
          if(node.previousElementSibling!==label)label.after(node);
        }else if(node.nextElementSibling!==field){
          field.before(node);
          if(param==="trim")node.style.setProperty("--route-ink",count?"#ff976f":"#7adffc");
        }
        row.dataset.routeLayout=param;
        part.update();
      }
    }
    panel.addEventListener("mleko:routing",sync);
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      panel.removeEventListener("mleko:routing",sync);
      for(const part of parts.values())part.node.remove();
      for(const row of panel.querySelectorAll<HTMLElement>("[data-route-layout]"))
        delete row.dataset.routeLayout;
    }));
    return sync;
  });
}
