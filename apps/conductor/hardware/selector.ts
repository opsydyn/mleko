// Panel selection is independent of the enable keys inside each editor.
// The original buttons still own navigation, including draft validation and
// routes from the inspectors. Only one set of controls is in the document.
import { PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect } from "effect";

export function mountSelector(){
  return Effect.gen(function*(){
    const dialog=document.querySelector<HTMLDialogElement>("#studio")!;
    const original=dialog.querySelector<HTMLElement>(".ce-tabs")!;
    const bar=document.createElement("div");
    bar.id="scoreSelect";
    bar.className="ce-tabs panelPart";
    bar.setAttribute("role","toolbar");
    bar.setAttribute("aria-label","Score banks");
    bar.innerHTML='<div class="panelEnd" aria-hidden="true"></div><div class="selectKeys"></div><div class="panelEnd" aria-hidden="true"></div>';
    const matrix=bar.querySelector<HTMLElement>(".selectKeys")!;
    const narrow=matchMedia("(max-width:835px)");
    const entries:Array<{button:HTMLButtonElement,original:HTMLButtonElement,refresh:()=>void}>=[];
    for(const proxy of original.querySelectorAll<HTMLButtonElement>("[data-view]")){
      const view=proxy.dataset.view!;
      const label=proxy.textContent!;
      const slot=document.createElement("div");
      slot.className="hw selectKey";
      slot.dataset.view=view;
      matrix.append(slot);
      const on=()=>proxy.getAttribute("aria-pressed")==="true";
      const disabled=()=>proxy.hidden||proxy.disabled;
      const read=()=>({
        shape:"Key" as const, label, legend:label.toUpperCase(),
        hint:disabled()?label+" unavailable in this score":"Show "+label,
        on:on(), lit:on(), disabled:disabled(),
        ring:"#86f5d4",ink:on()?"#9effdf":"#f4eee3"
      });
      const choose=()=>{
        if(dialog.open && !disabled() && !on() && (view!=="source"||narrow.matches))proxy.click();
      };
      // Pointer activation goes through native click on release. This also
      // covers assistive clicks and the existing programmatic [data-view] API.
      // PushButton handles Space/Enter, preventing the native keyboard click.
      let keyboard=false;
      slot.addEventListener("keydown",e=>{keyboard=e.key===" "||e.key==="Enter";},true);
      slot.addEventListener("pointerdown",()=>{keyboard=false;},true);
      slot.addEventListener("click",choose);
      let props=read();
      const control=yield* BrowserHost.mountEffect(PushButton,props,slot,{
        key:"select-"+view,head:false,onEmit:e=>{
          if(e._tag==="Pressed" && keyboard)choose();
        }
      });
      const button=slot.querySelector("button")!;
      button.setAttribute("aria-controls",view==="source"?"ce-code":"ce-"+view);
      entries.push({button,original:proxy,refresh(){
        if(props.on===on() && props.disabled===disabled())return;
        props=read();
        control.setProps(props);
      }});
    }
    const available=()=>entries.filter(({original:o})=>!o.hidden && !o.disabled &&
      (o.dataset.view!=="source"||narrow.matches));
    const rove=(current?:HTMLButtonElement)=>{
      for(const {button,original:o} of entries){
        const chosen=current?button===current:o.getAttribute("aria-pressed")==="true";
        button.tabIndex=chosen?0:-1;
      }
    };
    const sync=()=>{
      for(const entry of entries)entry.refresh();
      rove();
    };
    // Arrowing past a bank must never finish a recording. Only activate on
    // an explicit press. Up/down follow the actual rows after reflow.
    bar.addEventListener("keydown",e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const keys=available().map(entry=>entry.button);
      const at=keys.findIndex(k=>k===e.target);
      if(at<0)return;
      let next:HTMLButtonElement|undefined;
      switch(e.key){
        case "Home":next=keys[0];break;
        case "End":next=keys.at(-1);break;
        case "ArrowRight":next=keys[(at+1)%keys.length];break;
        case "ArrowLeft":next=keys[(at+keys.length-1)%keys.length];break;
        case "ArrowDown":
        case "ArrowUp":{
          const direction=e.key==="ArrowDown"?1:-1;
          const {x,y,width}=keys[at].getBoundingClientRect();
          let nearest=Infinity;
          for(const key of keys){
            const r=key.getBoundingClientRect();
            if((r.y-y)*direction<=0)continue;
            const distance=Math.abs(r.y-y)*1000+Math.abs(r.x+r.width/2-x-width/2);
            if(distance<nearest){nearest=distance;next=key;}
          }
          break;
        }
        default:return;
      }
      e.preventDefault();
      if(next){rove(next);next.focus({preventScroll:true});}
    },true);
    bar.addEventListener("focusout",e=>{
      if(!bar.contains(e.relatedTarget as Node|null))rove();
    });
    const observer=new MutationObserver(sync);
    observer.observe(original,{subtree:true,attributeFilter:["aria-pressed","hidden","disabled"]});
    original.replaceWith(bar);
    sync();
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      observer.disconnect();
      bar.replaceWith(original);
    }));
  });
}
