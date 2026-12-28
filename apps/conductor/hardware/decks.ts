// Per-deck performance controls. Keep the deck clock, queue and audio
// measurements in the transport. Effect UI displays their current values.
import { JogWheel, Fader, PushButton, Meter, holdPeak, holdOver, notOver, meterFall, capLength } from "@opsydyn/effect-knobs";
import { BrowserHost, Html } from "effect/ui/html";
import { Effect, Schema } from "effect";

export interface Transport {
  state(i:number): {time:number, duration:number, playing:boolean, speed:number, tune:number, loop:boolean};
  enableMeters():void;
  levels(i:number):number[];
  seek(i:number,time:number):void;
  nudge(i:number,seconds:number):void;
  trimDeck(i:number):number;
  setRate(i:number,speed:number):void;
  setTune(i:number,semitones:number):void;
}

const secondsPerTurn=1.8;
const clock=(time:number)=>{
  const ticks=Math.floor(time*100);
  return Math.floor(ticks/6000)+":"+String(Math.floor(ticks/100)%60).padStart(2,"0")+"."+String(ticks%100).padStart(2,"0");
};
const signed=(v:number)=> (v>0?"+":"") + v.toFixed(Math.abs(v*100-Math.round(v*100))<1e-6?2:3);
const text=(el:HTMLElement,value:string)=>{ if(el.textContent!==value)el.textContent=value; };
export const levelView=Html.component({
  name:"DeckChannel", message:Schema.Never, model:Schema.Null,
  props:Schema.Struct({label:Schema.String,level:Schema.Number,peak:Schema.Number,over:Schema.Boolean})
}).make({
  init:()=>null, update:{},
  view:h=>Meter(h,{...h.props,segments:24,orientation:"Horizontal"})
});

function channel(slot:HTMLElement,label:string){
  return Effect.gen(function*(){
    let level=0, peak={level:0,age:0}, over=notOver;
    const lamp=yield* BrowserHost.mountEffect(levelView,{label,level:0,peak:0,over:false},slot,{
      key:label, head:false
    });
    const readout=slot.nextElementSibling as HTMLElement;
    return (measured:number,dt:number,playing:boolean)=>{
      const old=level, oldPeak=peak.level, latched=over.lit;
      level=playing?meterFall(level,measured,dt):0;
      peak=playing?holdPeak(peak,measured,dt):{level:0,age:0};
      over=playing?holdOver(over,measured,dt):notOver;
      if(old===level&&oldPeak===peak.level&&latched===over.lit&&readout.textContent)return;
      lamp.setProps({label,level,peak:peak.level,over:over.lit});
      text(readout,over.lit?"OVER":peak.level<.004?"−∞":(20*Math.log10(peak.level)).toFixed(1));
      readout.classList.toggle("over",over.lit);
    };
  });
}

export function deckSurface(i:number,t:Transport){
  return Effect.gen(function*(){
    const root=document.querySelector<HTMLElement>("#deck"+i)!;
    const side="AB"[i], prefix="Deck "+side+" ";
    const node=document.createElement("section");
    node.className="deckSurface";
    node.setAttribute("aria-label",prefix+"transport");
    node.innerHTML=`
      <div class="hw hwJog"></div>
      <div class="deckBank">
        <div class="deckPeaks" title="Stereo sample peaks · dBFS · before master">
          <span>L</span><div class="hw hwLeft"></div><span class="peakText" aria-hidden="true"></span>
          <span>R</span><div class="hw hwRight"></div><span class="peakText" aria-hidden="true"></span>
        </div>
        <div class="deckKeys">
          <div class="hw hwCue"></div><div class="hw hwPlay"></div>
          <div class="hw hwLoop"></div><div class="hw hwLead"></div>
        </div>
      </div>
      <div class="deckPitch">
        <div class="hw hwPitch"></div>
        <div class="pitchInfo">
          <div class="hw hwMode"></div><span class="pitchValue"></span><span class="pitchUnit"></span>
        </div>
      </div>`;
    root.querySelector(".stemRack")!.before(node);
    const ui=(name:string)=>node.querySelector<HTMLElement>("."+name)!;
    const original=(name:string)=>root.querySelector<HTMLButtonElement>(".deckControls ."+name)!;
    const meters=[
      yield* channel(ui("hwLeft"),prefix+"left level"),
      yield* channel(ui("hwRight"),prefix+"right level")
    ];
    let held=false, hand:number|undefined, moved=false, nudging=false;
    let nudge=0;
    let mode=false, pending:number|undefined, trimTarget=i;
    let timer:number|undefined, jogTimer:number|undefined;
    let length=capLength+1, lastTick=-Infinity, lastPlay=false;
    const slot=ui("hwPitch"), platter=ui("hwJog");
    const readout=ui("pitchValue"), unit=ui("pitchUnit");
    const disable=(el:HTMLElement,state:boolean)=>{if(el.inert!==state)el.inert=state;};

    // The platter previews a position while held. A release or a keyboard
    // nudge commits a seek. Ignore uncommanded coast after the cue is set.
    const cancelJog=()=>{
      window.clearTimeout(jogTimer);
      held=moved=nudging=false;
      nudge=0;
      hand=undefined;
    };
    const commitJog=()=>{
      const target=hand;
      const seek=moved, offset=nudge;
      cancelJog();
      if(offset)t.nudge(i,offset);
      else if(seek && target!==undefined)t.seek(i,target);
      showJog();
    };
    const strip=root.querySelector<HTMLInputElement>(".seek")!;
    strip.addEventListener("input",cancelJog);
    platter.title="Turn and release to seek · Shift + arrows for fine nudges · A locked follower snaps to the beat";
    platter.addEventListener("keydown",event=>{
      if(event.key.startsWith("Arrow")||event.key==="PageUp"||event.key==="PageDown")nudging=true;
    },true);
    const jogProps=(time:number,playing:boolean,reduced:boolean)=>({
      label:prefix+"jog",valueText:clock(time),turns:reduced&&!held?0:time/secondsPerTurn,
      ring:"Halo" as const,surface:"Turntable" as const,lit:playing
    });
    let reduced=false, jogState=jogProps(0,false,false);
    const jog=yield* BrowserHost.mountEffect(JogWheel,jogState,platter,{
      head:false,key:side+"-jog",onEmit:e=>{
        const state=t.state(i);
        if(!state.duration)return;
        if(e._tag==="Held"){
          if(e.held){
            cancelJog();
            held=true;
            hand=state.time;
          }else if(held)commitJog();
        }else if(held||nudging){
          if(!held)nudge+=secondsPerTurn*e.turns;
          hand=Math.max(0,Math.min(state.duration,held?(hand??state.time)+secondsPerTurn*e.turns:state.time+nudge));
          moved=true;
          showJog();
          if(!held){
            if(state.playing||t.state(1-i).playing){
              window.clearTimeout(jogTimer);
              jogTimer=window.setTimeout(commitJog,95);
            }else commitJog();
          }
        }
      }
    });
    function showJog(){
      const s=t.state(i);
      disable(platter,!s.duration);
      const next=jogProps(hand??s.time,s.playing,reduced);
      if(next.valueText!==jogState.valueText || next.lit!==jogState.lit || next.turns!==jogState.turns){
        jogState=next;
        jog.setProps(next);
      }
    }

    // The percent trim follows the lead while locked. Tuning is always
    // local. A drag previews immediately and re-plans live audio once settled.
    function pitchProps(){
      const target=mode?i:t.trimDeck(i);
      const value=pending??(mode?t.state(i).tune:Math.round((t.state(target).speed-1)*100000)/1000);
      const limit=mode?6:8;
      const detail=mode?" semitones":"%"+(target!==i?" · follows "+"AB"[target]:"");
      return {label:prefix+(mode?"tune":"pitch"),valueText:signed(value)+detail,
        min:-limit,max:limit,rest:0,value,length,taper:"Linear" as const,orientation:"Vertical" as const};
    }
    const cancelPitch=()=>{ window.clearTimeout(timer); timer=undefined; pending=undefined; };
    const applyPitch=()=>{
      const v=pending;
      cancelPitch();
      if(v===undefined)return;
      if(mode)t.setTune(i,v);
      else if(t.trimDeck(i)===trimTarget && Math.abs(t.state(trimTarget).speed-(1+v/100))>1e-9)
        t.setRate(i,1+v/100);
      showPitch();
    };
    let pitchState=pitchProps();
    const pitch=yield* BrowserHost.mountEffect(Fader,pitchState,slot,{
      head:false,key:side+"-pitch",onEmit:e=>{
        if(!t.state(i).duration)return;
        trimTarget=t.trimDeck(i);
        pending=Math.round(e.value*1000)/1000;
        showPitch();
        // Bound graph replacements during a sustained drag without
        // waiting for the hand to stop before the music follows.
        if(t.state(0).playing||t.state(1).playing)timer??=window.setTimeout(applyPitch,160);
        else applyPitch();
      }
    });
    function showPitch(){
      disable(slot,!t.state(i).duration);
      const next=pitchProps();
      if(next.value!==pitchState.value || next.length!==pitchState.length ||
         next.label!==pitchState.label || next.valueText!==pitchState.valueText || !readout.textContent){
        pitchState=next;
        pitch.setProps(next);
        text(readout,signed(next.value)+(mode?" st":"%"));
        readout.classList.toggle("fine",readout.textContent!.length>7);
        const lead=t.trimDeck(i);
        text(unit,mode?"±6 ST":lead===i?"±8%":"LINK "+"AB"[lead]);
        slot.title=next.label+" · "+next.valueText+" · Shift for fine adjustment · Double-click to reset";
      }
    }
    const observer=new ResizeObserver(([entry])=>{
      length=Math.max(capLength+1,Math.floor(entry.contentRect.height));
      showPitch();
    });
    observer.observe(slot);

    const updates:Array<()=>void>=[];
    for(const role of ["Cue","Play","Loop","Lead","Mode"] as const){
      const button=role==="Mode"?null:original(role==="Lead"?"sync":role.toLowerCase());
      const props=()=>{
        const st=t.state(i);
        const disabled=button?button.disabled:!st.duration;
        const base={disabled,ring:"var(--deck)",shape:"Key" as const};
        switch(role){
          case "Play":return {...base,shape:"Round" as const,legend:st.playing?"PAUSE":"PLAY",
            label:(st.playing?"Pause":"Play")+" deck "+side,icon:st.playing?"pause" as const:"play" as const,
            lit:st.playing,hint:button!.title,shortcut:side};
          case "Cue":return {...base,shape:"Round" as const,legend:"CUE",label:"Cue deck "+side,
            ring:"#ffc46d",lit:!disabled && !st.playing && st.time===0,hint:"Return deck "+side+" to the start"};
          case "Loop":return {...base,legend:"LOOP",label:"Loop deck "+side,lit:st.loop,on:st.loop,hint:"Repeat the full track"};
          case "Lead":{
            const lead=button!.getAttribute("aria-pressed")==="true";
            return {...base,legend:"LEAD",label:"Lead with deck "+side,lit:lead,on:lead,hint:button!.title};
          }
          case "Mode":return {...base,legend:mode?"TUNE":"PITCH",label:prefix+"tuning mode",
            lit:mode,on:mode,ring:"#e9b2ff",hint:mode?"Switch to tempo trim (±8%)":"Switch to independent tuning (±6 semitones)"};
        }
      };
      let state=props();
      const control=yield* BrowserHost.mountEffect(PushButton,state,ui("hw"+role),{
        key:side+"-"+role,head:false,onEmit:e=>{
          if(e._tag!=="Pressed")return;
          if(button){
            if(role==="Cue")cancelJog();
            button.click();
          }else{
            applyPitch();
            mode=!mode;
            showPitch();
            updates.forEach(update=>update());
          }
        }
      });
      updates.push(()=>{
        const next=props();
        if(next.lit!==state.lit || next.disabled!==state.disabled || next.label!==state.label || next.hint!==state.hint){
          state=next;
          control.setProps(next);
        }
      });
    }
    const reset=()=>{
      cancelJog();
      cancelPitch();
      mode=false;
      lastTick=-Infinity;
      meters.forEach(show=>show(0,0,false));
    };
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      observer.disconnect();
      strip.removeEventListener("input",cancelJog);
      cancelPitch();
      cancelJog();
      node.remove();
    }));
    function frame(reduce:boolean){
      reduced=reduce;
      const now=performance.now();
      const active=t.state(i).playing;
      if(active && lastPlay && now-lastTick<32)return;
      const elapsed=Number.isFinite(lastTick)?now-lastTick:0;
      lastTick=now;
      lastPlay=active;
      showJog();
      showPitch();
      updates.forEach(update=>update());
      const levels=t.levels(i);
      meters.forEach((show,k)=>show(levels[k],elapsed,active));
    }
    return {frame,reset};
  });
}
