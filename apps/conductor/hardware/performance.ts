// Optional live controls for Carbon Cue. The transport owns cue positions,
// loop bounds, audio routing and meter history. Only CLEAR is a local latch.
import { Knob, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Scheduler } from "effect";
import { levelView } from "./decks.ts";

type Route = "main" | "cue" | "split" | "four";
interface Reading {
  decks: Array<{ ready:boolean, grid:boolean, pads:(number|null)[], active:number,
    length:number, loop:boolean, beat:number }>;
  phones: { pfl:boolean[], mode:Route, four:boolean, level:number, blend:number };
  meter: { peak:number[], rms:number[], truePeak:number[], hold:number[], clips:number,
    correlation:number, momentary:number, shortTerm:number, mode:string };
}
export interface PerformancePort {
  read():Reading;
  act(action:"pad"|"clear"|"loop"|"length"|"pfl"|"mode"|"level"|"blend"|"reset",
    deck?:number,value?:number|Route):void;
}

const routes = {
  main: ["MAIN", "Stereo main", "Send the stereo main mix to outputs 1 and 2"],
  cue: ["CUE", "Phones replace main", "Preview stereo headphones on outputs 1 and 2, replacing the main mix"],
  split: ["SPLIT", "L phones · R main", "Left channel mono headphones, right channel mono main"],
  four: ["4 CH", "1/2 main · 3/4 phones", "Stereo main on outputs 1 and 2, stereo headphones on 3 and 4"]
} as const;
const mint="#89edd2", amber="#ffc46d", coral="#ff866c";
const text=(node:HTMLElement,value:string)=>{ if(node.textContent!==value)node.textContent=value; };
const db=(value:number)=>value<=-120?"−∞":value.toFixed(1);
// Stored cue positions use the score's zero-based beat offsets. The live
// counter shows the containing beat, a pad keeps its exact subdivision.
const beat=(index:number)=>String(Number(index.toFixed(8)));
const pct=(value:number)=>Math.round(100*value)+"%";
const find=(node:HTMLElement,selector:string)=>node.querySelector<HTMLElement>(selector)!;
type Key = {legend:string,label:string,ring?:string,lit?:boolean,on?:boolean,disabled?:boolean,ink?:string};

export function mountPerformance(port:PerformancePort){
  return Effect.gen(function*(){
    const roots:HTMLElement[]=[];
    yield* Effect.addFinalizer(()=>Effect.sync(()=>roots.forEach(node=>node.remove())));
    let state=port.read();
    const updates:Array<()=>void>=[];
    const clear=[false,false];
    const sync=()=>{
      state=port.read();
      for(const i of [0,1]){
        const deck=state.decks[i];
        if(!deck.ready||!deck.grid||!deck.pads.some(v=>v!=null))clear[i]=false;
      }
      for(const update of updates)update();
    };
    const act=(...args:Parameters<PerformancePort["act"]>)=>{port.act(...args);sync();};

    // Use a synchronous event stream for timing-sensitive strikes. Only the
    // press fires, so a sustained touch cannot repeatedly jump or erase.
    const scheduler=new Scheduler.MixedScheduler("sync");
    function key(parent:HTMLElement,id:string,read:()=>Key,press:()=>void){
      return Effect.gen(function*(){
        const slot=document.createElement("div");
        slot.className="hw cueKey";
        slot.dataset.cue=id;
        parent.append(slot);
        const props=()=>{
          const k=read();
          return {shape:"Key" as const,ring:mint,lit:!!k.on,...k,hint:k.label};
        };
        let prev=props();
        const button=yield* BrowserHost.mountEffect(PushButton,prev,slot,{
          key:"cue-"+parent.closest("section")!.id+"-"+id,head:false,
          onEmit:e=>{if(e._tag==="Pressed"&&!prev.disabled)press();}
        }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
        updates.push(()=>{
          const p=props();
          if(p.on===prev.on&&p.lit===prev.lit&&p.disabled===prev.disabled&&p.legend===prev.legend&&
             p.label===prev.label&&p.ring===prev.ring&&p.ink===prev.ink)return;
          prev=p;
          button.setProps(p);
        });
      });
    }

    for(const i of [0,1]){
      const prefix="Deck "+"AB"[i]+" ";
      const strip=document.createElement("section");
      roots.push(strip);
      strip.id="cueDeck"+i;
      strip.className="cueDeck";
      strip.setAttribute("aria-label",prefix+"hot cues and beat loop");
      strip.innerHTML=`
        <div class="cuePads">
          <div class="cueLabel">Hot cue <span class="cueBeat"></span></div>
          <div class="cueKeys"></div>
        </div>
        <div class="cueLoop">
          <div class="cueLabel">Beat loop</div>
          <div class="cueKeys"></div>
        </div>
        <div class="cuePfl"><div class="cueLabel">Phones</div></div>`;
      find(document.getElementById("deck"+i)!,".stemRack").before(strip);
      const deck=()=>state.decks[i];
      const unavailable=()=>!deck().ready||!deck().grid;
      const status=find(strip,".cueBeat");
      updates.push(()=>{
        text(status,clear[i]?"CLEAR?":!deck().ready?"—":!deck().grid?"NO GRID":"B"+Math.floor(deck().beat));
        if(strip.classList.contains("clearing")!==clear[i])strip.classList.toggle("clearing",clear[i]);
      });
      const pads=find(strip,".cuePads .cueKeys");
      for(let n=0;n<4;n++){
        yield* key(pads,"pad-"+n,()=>{
          const index=deck().pads[n],set=index!=null;
          const what=clear[i]?"Clear":set?"Jump to":"Store";
          const label=prefix+what+" hot cue "+(n+1)+(set?" · Beat "+beat(index):"");
          const active=set&&deck().active===n;
          return {legend:String(n+1),label,disabled:unavailable()||(clear[i]&&!set),
            lit:set,ring:clear[i]?coral:active?"#fff3e1":"var(--deck)",
            ink:set?(clear[i]?coral:active?"#fff3e1":"var(--deck)"):"#d2d8e4"};
        },()=>{
          const action=clear[i]?"clear":"pad";
          clear[i]=false;
          act(action,i,n);
        });
      }
      yield* key(pads,"clear",()=>({
        label:prefix+(clear[i]?"Cancel clear":"Clear one hot cue · Press a stored pad next"),
        legend:"CLR",on:clear[i],ring:coral,disabled:unavailable()||!deck().pads.some(v=>v!=null)
      }),()=>{clear[i]=!clear[i];sync();});
      const loop=find(strip,".cueLoop .cueKeys");
      yield* key(loop,"half",()=>({label:prefix+"Halve beat loop length",legend:"÷2",
        disabled:unavailable()||deck().length<=.5}),()=>act("length",i,deck().length/2));
      yield* key(loop,"loop",()=>{
        const length=deck().length;
        return {label:prefix+(deck().loop?"Exit":"Start")+" "+length+" beat loop",
          legend:length===.5?"½":String(length),on:deck().loop,disabled:unavailable(),ring:"var(--deck)"};
      },()=>act("loop",i));
      yield* key(loop,"double",()=>({label:prefix+"Double beat loop length",legend:"×2",
        disabled:unavailable()||deck().length>=16}),()=>act("length",i,deck().length*2));
      yield* key(find(strip,".cuePfl"),"pfl",()=>({label:prefix+"Pre-fader listen in headphones",
        legend:"PFL",on:state.phones.pfl[i],ring:amber,disabled:!deck().ready}),()=>act("pfl",i));
    }

    const rack=document.createElement("section");
    roots.push(rack);
    rack.id="cueMonitor";
    rack.setAttribute("aria-label","Monitor routing and main mix meters");
    rack.innerHTML=`
      <section id="cuePhones" aria-label="Headphone routing">
        <div class="cueLabel">Output <span id="cueRoute" role="status"></span></div>
        <div class="cueKeys"></div>
        <div class="cueDials"></div>
      </section>
      <section id="cueMeters" aria-label="Stereo main mix">
        <div class="cueLabel">Main <span id="cueMeterMode"></span> <span>Max dBTP</span></div>
        <div class="cueChannels"></div>
        <div class="cueStats">
          <span title="Momentary loudness · 400 ms">LUFS M <b id="cueMomentary"></b></span>
          <span title="Short-term loudness · 3 s">LUFS S <b id="cueShort"></b></span>
          <span title="Left and right channel correlation">Corr <b id="cueCorr"></b></span>
          <span title="True peak crossings at 0 dBTP">Clips <b id="cueClips"></b></span>
        </div>
      </section>`;
    document.getElementById("master")!.append(rack);
    const route=find(rack,"#cueRoute");
    updates.push(()=>{
      text(route,routes[state.phones.mode][1]);
      if(rack.dataset.route!==state.phones.mode)rack.dataset.route=state.phones.mode;
    });
    for(const mode of Object.keys(routes) as Route[]){
      const [legend,,hint]=routes[mode];
      yield* key(find(rack,".cueKeys"),mode,()=>{
        const disabled=mode==="four"&&!state.phones.four;
        return {legend,label:disabled?"Requires four audio output channels":hint,
          disabled,on:mode===state.phones.mode,ring:mode==="main"?mint:amber};
      },()=>act("mode",0,mode));
    }
    for(const id of ["blend","level"] as const){
      const blend=id==="blend";
      const group=document.createElement("div");
      group.className="cueDial";
      group.innerHTML=`<div class="hw hwKnob" data-knob-material="Aluminium"></div>
        <span>${blend?"To main":"Level"}<b></b></span>`;
      find(rack,".cueDials").append(group);
      const dial=find(group,".hwKnob"),value=find(group,"b");
      dial.dataset.cue=id;
      dial.title=(blend?"Headphone blend · PFL to main":"Headphone level")+" · Drag vertically, Shift for fine adjustment, double-click to reset";
      const label=blend?"Headphone blend from PFL to main":"Headphone level";
      const props=()=>{
        const v=state.phones[id];
        return {label,value:v,min:0,max:1,rest:blend?0:.5,taper:"Linear" as const,
          valueText:pct(v)+(blend?" toward main":"")};
      };
      let prev=props();
      const knob=yield* BrowserHost.mountEffect(Knob,prev,dial,{
        head:false,key:"cue-"+id,onEmit:e=>act(id,0,e.value)
      });
      updates.push(()=>{
        if(prev.value===state.phones[id]&&value.textContent)return;
        prev=props();
        knob.setProps(prev);
        text(value,pct(prev.value));
      });
    }

    for(const i of [0,1]){
      const row=document.createElement("div"),side="LR"[i];
      row.className="cueChannel";
      row.innerHTML=`<span>${side}</span><div class="hw"></div><b></b>`;
      find(rack,".cueChannels").append(row);
      const label="Main "+(i?"right":"left")+" RMS", maximum=find(row,"b");
      const meter=yield* BrowserHost.mountEffect(levelView,{label,level:0,peak:0,over:false},
        find(row,".hw"),{key:label,head:false});
      let rms=NaN,tp=NaN,hold=NaN,peak=NaN;
      updates.push(()=>{
        const m=state.meter;
        if(rms===m.rms[i]&&tp===m.truePeak[i]&&hold===m.hold[i]&&peak===m.peak[i])return;
        rms=m.rms[i];tp=m.truePeak[i];hold=m.hold[i];peak=m.peak[i];
        meter.setProps({label,level:10**(rms/20),peak:10**(tp/20),over:hold>=0});
        row.title=label+" "+db(rms)+" dBFS · Sample peak "+db(peak)+" dBFS · True peak "+db(tp)+" dBTP";
        text(maximum,db(hold));
        maximum.classList.toggle("over",hold>=0);
      });
    }
    const mode=find(rack,"#cueMeterMode"),clips=find(rack,"#cueClips"),corr=find(rack,"#cueCorr");
    const shortTerm=find(rack,"#cueShort"),momentary=find(rack,"#cueMomentary");
    mode.title="Snapshot mode can miss peaks if the display stalls";
    updates.push(()=>{
      const m=state.meter;
      text(mode,m.mode==="analyser"?"SNAP":m.mode==="starting"?"…":"");
      text(momentary,db(m.momentary));
      text(shortTerm,db(m.shortTerm));
      text(corr,m.correlation.toFixed(2));
      text(clips,String(m.clips));
      corr.classList.toggle("over",m.correlation<0);
      clips.classList.toggle("over",m.clips>0);
    });
    yield* key(find(rack,".cueStats"),"reset",()=>({legend:"RESET",ring:coral,
      label:"Reset held true peaks and clip count",lit:state.meter.clips>0}),()=>act("reset"));

    // The meter publishes every 50 ms. No need to run a second animation loop.
    let last=-Infinity;
    return {sync,reset(i:number){clear[i]=false;sync();},frame(reduced:boolean){
      const now=performance.now();
      if(now-last<(reduced?150:45))return;
      last=now;
      sync();
    }};
  });
}
