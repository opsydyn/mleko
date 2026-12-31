// The inspectors take a snapshot on open. Bind controls for that snapshot
// only, including its original cue callbacks and its exact segment widths.
import { PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Fiber } from "effect";

const slot=(name:string)=>{
  const host=document.createElement("div");
  host.className="hw "+name;
  return host;
};

function cueBank(dialog:HTMLDialogElement){
  return Effect.gen(function*(){
    const mix=!document.getElementById("bridgePlot")!.hidden;
    const rows=dialog.querySelectorAll<HTMLButtonElement>(".pairLine > button");
    for(const [index,original] of rows.entries()){
      const host=slot("inspectorCue");
      const label=original.textContent!;
      const row=original.parentElement!;
      const hint=label+" · "+row.querySelector("strong")!.textContent+" · "+row.querySelector("span")!.textContent;
      const props={shape:"Key" as const,label,hint,legend:label.toUpperCase(),ink:"#fff0dd",
        ring:mix?"#ff98c6":"#c7abff",lit:!mix||index===0};
      const read=()=>({...props,disabled:original.disabled});
      // Commit on release so the dialog stays under the pointer through
      // the gesture. Neither a cancelled gesture nor a lost focus seeks.
      let pressed=false;
      const cancel=()=>{pressed=false;};
      host.addEventListener("pointercancel",cancel,true);
      host.addEventListener("blur",cancel,true);
      const key=yield* BrowserHost.mountEffect(PushButton,read(),host,{
        key:"cue-map-"+index,head:false,onEmit:event=>{
          if(event._tag==="Pressed"){pressed=true;return;}
          const play=pressed;
          pressed=false;
          if(play && dialog.open && host.isConnected && !original.hidden && !original.disabled)
            original.click();
        }
      });
      host.hidden=original.hidden;
      original.replaceWith(host);
      const watch=new MutationObserver(()=>{
        host.hidden=original.hidden;
        key.setProps(read());
      });
      watch.observe(original,{attributeFilter:["disabled","hidden"]});
      yield* Effect.addFinalizer(()=>Effect.sync(()=>{
        watch.disconnect();
        host.replaceWith(original);
      }));
    }
  });
}

function toneBank(dialog:HTMLDialogElement){
  return Effect.gen(function*(){
    for(const [deck,strip] of dialog.querySelectorAll<HTMLElement>(".toneStrip").entries()){
      // A short key change can occupy less than a pixel on a long track.
      // Step through the existing measured spans without moving either deck.
      const spans=Array.from(strip.querySelectorAll("button"));
      if(!spans.length)continue;
      const bank=document.createElement("div");
      bank.className="inspectKeys";
      const output=document.createElement("output");
      const active=()=>spans.findIndex(s=>s.getAttribute("aria-pressed")==="true");
      const refresh:Array<(at:number)=>void>=[];
      const letter=deck?"B":"A";
      bank.setAttribute("role","group");
      bank.setAttribute("aria-label","Deck "+letter+" key changes");
      bank.append(output);
      strip.after(bank);
      yield* Effect.addFinalizer(()=>Effect.sync(()=>bank.remove()));
      for(const dir of [-1,1]){
        const host=slot("inspectorStep");
        bank.append(host);
        const label=(dir<0?"Previous":"Next")+" key on deck "+letter;
        const read=(at:number)=>({
          shape:"Key" as const,label,hint:label,legend:dir<0?"PREV":"NEXT",
          ring:deck?"#ff976f":"#7adffc",lit:!!spans[at+dir],disabled:!spans[at+dir]
        });
        const key=yield* BrowserHost.mountEffect(PushButton,read(active()),host,{
          key:"key-step-"+deck+"-"+dir,head:false,onEmit:event=>{
            if(event._tag==="Pressed" && dialog.open && bank.isConnected)spans[active()+dir]?.click();
          }
        });
        refresh.push(at=>key.setProps(read(at)));
      }
      const sync=()=>{
        const at=active();
        output.textContent=letter+" · "+(at+1)+" / "+spans.length;
        const buttons=bank.querySelectorAll("button");
        const end=at===0?0:at===spans.length-1?1:-1;
        if(end>=0 && document.activeElement===buttons[end])buttons[1-end]?.focus();
        for(const update of refresh)update(at);
      };
      strip.addEventListener("click",sync);
      sync();
      yield* Effect.addFinalizer(()=>Effect.sync(()=>strip.removeEventListener("click",sync)));
    }
  });
}

export function mountInspector(){
  return Effect.gen(function*(){
    for(const [id,mount] of [["alignment",cueBank],["tonality",toneBank]] as const){
      const dialog=document.getElementById(id) as HTMLDialogElement;
      let current:Fiber.Fiber<never>|undefined;
      function close(){
        if(current)Effect.runFork(Fiber.interrupt(current));
        current=undefined;
      }
      function sync(){
        close();
        if(dialog.open)
          current=Effect.runFork(mount(dialog).pipe(Effect.andThen(Effect.never),Effect.scoped));
      }
      const watch=new MutationObserver(sync);
      watch.observe(dialog,{attributeFilter:["open"]});
      sync();
      yield* Effect.addFinalizer(()=>Effect.sync(()=>{
        watch.disconnect();
        close();
      }));
    }
  });
}
