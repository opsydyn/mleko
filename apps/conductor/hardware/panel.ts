import { mountStage } from "./stage.ts";
// Conductor's performance panel. The score owns enabled states and DSP
// values, the transport owns actual synchronisation and the live clock.
import { mountSelector } from "./selector.ts";
import { mountInspector } from "./inspector.ts";
import { mountRehearsal } from "./rehearsal.ts";
import { mountRouting } from "./routing.ts";
import { mountStudio, type Draft } from "./studio.ts";
import { Knob, Lcd, Led, PushButton, Screw } from "@opsydyn/effect-knobs";
import { BrowserHost, Html } from "effect/ui/html";
import { Effect, Schema } from "effect";

const tones = [
  ["formants", "Formants", .85, "#7ae5ca"],
  ["bass", "Bass", .9, "#ffb775"],
  ["transients", "Transients", .8, "#c8b3ff"]
] as const;
type Tone = typeof tones[number][0];
type Values = Record<Tone,number>;
export interface Score {
  draft():Draft|undefined;
  timbre(): Values|undefined;
  edit(values: Partial<Values>): void;
  playing(): boolean;
}
export interface Clock {
  bpm:string;
  lead:string;
  beat:string;
  cycle:string;
  reason:string;
}

const byId=(id:string)=>document.getElementById(id)!;
const text=(element:Element,value:string)=>{
  if(element.textContent!==value)element.textContent=value;
};
const visible=(el:HTMLElement,on:boolean)=>{
  if(el.hidden===on)el.hidden=!on;
};
const ClockDisplay=Html.component({
  name:"ConductorClock", message:Schema.Never, model:Schema.Null,
  props:Schema.Struct({bpm:Schema.String,lead:Schema.String,beat:Schema.String,cycle:Schema.String})
}).make({
  init:()=>null, update:{},
  view:h=>Lcd(h,{
    label:"Lead "+h.props.lead+", "+h.props.bpm+" BPM, beat "+h.props.beat+" of "+h.props.cycle,
    ink:"#9de9ff",fit:h.props.cycle.length>2?216:183,
    readouts:[
      {caption:"BPM · "+h.props.lead,value:h.props.bpm,digits:4},
      {caption:"Beat",value:h.props.beat,digits:h.props.cycle.length},
      {caption:"Cycle",value:h.props.cycle,digits:2}
    ]
  })
});
const SyncLight=Html.component({
  name:"ConductorSync",message:Schema.Never,model:Schema.Null,
  props:Schema.Struct({lit:Schema.Boolean,color:Schema.String})
}).make({
  init:()=>null,update:{},
  view:h=>Led(h,{on:h.props.lit,color:h.props.color})
});
const Fastener=Html.component({
  name:"ConductorScrew",message:Schema.Never,model:Schema.Null,props:Schema.Struct({turn:Schema.Number})
}).make({
  init:()=>null,update:{},view:h=>Screw(h,{kind:"Hex",turn:h.props.turn})
});

type KeySpec = readonly [id:string,caption:string,ink:string,label:string];
const syncKeys:KeySpec[]=[
  ["beatLock","BEAT LOCK","#7be9ce","Beat lock"],
  ["phraseLock","PHRASE","#ccacff","Phrase lock"],
  ["keyLock","KEY LOCK","#ffd38c","Key lock"],
  ["sceneLock","ADAPTIVE","#ff98c6","Adaptive"],
  ["handoffLock","HANDOFF","#b39eff","Handoff"]
];
const timbreKeys:KeySpec[]=[
  ["timbreLock","TIMBRE","#7be9ce","Timbre"],
  ["timbreEdit","EDIT","#7be9ce","Edit Timbre settings"]
];
const masterKeys:KeySpec[]=[
  ["mute","MUTE","#ff786f","Mute master and recorded programme"],
  ["together","PLAY BOTH","#92ffe2","Play both"],
  ["stemToggle","STEMS","#cfadff","Show or hide stems"],
  ["auto","AUTO","#fff0c9","Auto balance"]
];
const routingKeys:KeySpec[]=[
  ["editRules","RULES","#ff98c6","Edit rules"],
  ["editScenes","SCENES","#ff98c6","Edit scenes"],
  ["sceneMap","PHRASES","#ccacff","Inspect phrase matches"]
];
const editorKeys:KeySpec[]=[
  ["ce-lock-enabled","BEAT LOCK","#7be9ce","Beat lock"],
  ["ce-phrase-enabled","ENABLE","#ccacff","Enable phrase matching"],
  ["ce-harmony-enabled","ENABLE","#ffd38c","Enable key lock"],
  ["ce-timbre-enabled","ENABLE","#7be9ce","Enable timbre"],
  ["ce-conduct-enabled","ENABLE","#ff98c6","Enable adaptive rules"],
  ["ce-scene-enabled","ENABLE","#ff98c6","Enable Counterpoint"],
  ["ce-handoff-enabled","ENABLE","#b39eff","Enable predictive handoff"]
];

export function mountPanel(score:Score){
  return Effect.gen(function*(){
    const face=document.createElement("section");
    face.id="performancePanel";
    face.setAttribute("aria-label","Clock, synchronisation and timbre");
    face.innerHTML=`
      <div class="panelEnd"></div>
      <section class="syncModule" aria-label="Synchronisation">
        <div class="panelCaption"><span>Sync</span><span class="syncReading"><i></i><b></b></span></div>
        <div class="syncKeys"></div>
      </section>
      <section class="clockModule" aria-label="Musical clock"><div class="clockDisplay"></div></section>
      <section class="toneModule" aria-label="Timbre processor">
        <div class="toneKeys"></div>
      </section>
      <div class="panelEnd"></div>`;
    byId("stage").after(face);
    const find=(selector:string)=>face.querySelector<HTMLElement>(selector)!;
    const steps=byId("steps");
    find(".clockModule").append(steps);
    const mounts:HTMLElement[]=[];
    const host=(name:string)=>{
      const el=document.createElement("div");
      el.className="hw panelPart "+name;
      mounts.push(el);
      return el;
    };
    let current:Clock={lead:"A",beat:"01",cycle:"16",bpm:"---.-",reason:""};
    const lcd=yield* BrowserHost.mountEffect(ClockDisplay,current,find(".clockDisplay"),{key:"panel-clock",head:false});
    const light=yield* BrowserHost.mountEffect(SyncLight,{lit:false,color:"#80ead2"},find(".syncReading i"),{key:"sync-light",head:false});
    yield* mountSelector();
    yield* mountStage();
    for(const [n,end] of document.querySelectorAll("#performancePanel .panelEnd, #scoreSelect .panelEnd").entries()){
      for(const k of [0,1]){
        const slot=document.createElement("div");
        end.append(slot);
        yield* BrowserHost.mountEffect(Fastener,{turn:11+n*27+k*34},slot,{head:false,key:"screw-"+n+k});
      }
    }
    const reading=find(".syncReading b");
    const status:Record<string,string>={
      locked:"Locked",armed:"Armed",free:"Free",pulse:"No pulse",range:"Out of range",short:"No match",empty:"Waiting"
    };
    function clock(next:Clock){
      if(next.reason!==current.reason){
        face.dataset.sync=next.reason;
        text(reading,status[next.reason]??"Waiting");
        light.setProps({lit:!["free","empty"].includes(next.reason),color:next.reason==="locked"?"#80ead2":"#ffbd73"});
      }
      if(next.bpm!==current.bpm||next.beat!==current.beat||next.lead!==current.lead||next.cycle!==current.cycle)
        lcd.setProps(next);
      current=next;
    }

    const live:Array<()=>void>=[],draft:Array<()=>void>=[];
    const toneGroup=find(".toneModule");
    let pending:Partial<Values>={};
    let timer:number|undefined;
    function flush(){
      window.clearTimeout(timer);
      timer=undefined;
      const changes=pending;
      pending={};
      if(Object.keys(changes).length && score.timbre())score.edit(changes);
    }
    function sync(){
      visible(toneGroup,!!score.timbre());
      for(const fn of live)fn();
    }
    function syncDraft(){ for(const fn of draft)fn(); }

    // A score can change the available buttons, and can rebuild a scene
    // bank or editor row. Keep one instance per action across those changes.
    const actions=[...syncKeys,...timbreKeys,...masterKeys,...routingKeys,...editorKeys];
    for(const [id,caption,ink,label] of actions){
      const slot=host("panelKey");
      slot.dataset.action=id;
      const bank=syncKeys.some(k=>k[0]===id)?find(".syncKeys"):
        timbreKeys.some(k=>k[0]===id)?find(".toneKeys"):null;
      if(bank)bank.append(slot);
      const proxy=()=>document.getElementById(id) as HTMLButtonElement|null;
      const props=(button:HTMLButtonElement|null)=>{
        const pair=id==="together", stems=id==="stemToggle", mute=id==="mute";
        const running=pair && button?.textContent?.trim()==="Pause both";
        const on=mute?button?.getAttribute("aria-label")==="Unmute":
          stems?button?.getAttribute("aria-expanded")==="true":
          button?.hasAttribute("aria-pressed")?button.getAttribute("aria-pressed")==="true":undefined;
        const scenes=id==="sceneLock" && byId("sceneLabel").textContent==="Scenes";
        const title=pair?(running?"Pause both":"Play both"):scenes?"Scenes":
          id==="auto"?button?.textContent?.trim()||label:label;
        const held=on && button?.dataset.held;
        const hint=held?title+" · Paused by "+held.toLowerCase():pair?title+" (Space)":id==="timbreEdit"?"Edit Timbre · "+button?.title:button?.title||title;
        return {
          shape:"Key" as const,ring:ink,label:title,hint,
          legend:held?(id==="phraseLock"?"PHR HOLD":"XFR HOLD"):pair?title.toUpperCase():scenes?"SCENES":caption,
          ...(pair?{icon:running?"pause" as const:"play" as const}:{}),
          ...(on!==undefined?{on}:{}),lit:!!(on||running),
          disabled:!button||button.matches(":disabled"),
          ...(button?.accessKey?{shortcut:button.accessKey}:button?.getAttribute("aria-keyshortcuts")?
            {shortcut:button.getAttribute("aria-keyshortcuts")!}:{}),
          ...(stems?{discloses:{panel:"rack0 rack1",open:!!on}}:{})
        };
      };
      const button=yield* BrowserHost.mountEffect(PushButton,props(proxy()),slot,{
        head:false,key:"action-"+id,onEmit:event=>{
          if(event._tag!=="Pressed")return;
          if(!id.startsWith("ce-"))flush();
          proxy()?.click();
        }
      });
      let last="";
      const update=()=>{
        const original=proxy();
        if(!original){visible(slot,false);return;}
        if(!original.classList.contains("panelProxy"))original.classList.add("panelProxy");
        if(!bank && slot.previousElementSibling!==original)original.after(slot);
        if(original.hasAttribute("aria-haspopup"))slot.querySelector("button")?.setAttribute("aria-haspopup","dialog");
        visible(slot,!original.hidden);
        const next=props(original),state=JSON.stringify(next);
        if(last!==state){last=state;button.setProps(next);}
      };
      (id.startsWith("ce-")?draft:live).push(update);
    }

    for(const [key,label,rest,accent] of tones){
      const help=byId("ce-timbre-"+key+"-hint").textContent!;
      for(const editor of [false,true]){
        const channel=host(editor?"draftTone":"toneDial");
        const input=byId("ce-timbre-"+key) as HTMLInputElement;
        const dial=document.createElement("div");
        dial.className="toneWheel";
        dial.dataset.knobMaterial=editor?"Matte":"Aluminium";
        channel.style.setProperty("--tone-ink",accent);
        const name=document.createElement("span"),value=document.createElement("b");
        name.textContent=label;
        value.setAttribute("aria-hidden","true");
        channel.append(dial,name,value);
        if(editor){
          channel.dataset.draftTone=key;
          input.before(channel);
        }else{
          channel.dataset.tone=key;
          toneGroup.append(channel);
        }
        const read=()=>{
          const amount=editor?(input.valueAsNumber||0):pending[key]??score.timbre()?.[key]??rest;
          return {label:"Timbre "+label.toLowerCase(),rest,min:0,max:1,value:amount,taper:"Linear" as const,
            valueText:Math.round(amount*1000)/10+"%"};
        };
        let previous=-1;
        const knob=yield* BrowserHost.mountEffect(Knob,read(),dial,{
          head:false,key:(editor?"draft-":"live-")+key,onEmit:event=>{
            const v=Math.round(event.value*1000)/1000;
            if(editor){
              if(input.matches(":disabled")||input.valueAsNumber===v)return;
              input.value=String(v);
              input.dispatchEvent(new Event("change",{bubbles:true}));
              syncDraft();
            }else if(score.timbre()){
              pending[key]=v;
              update();
              if(score.playing())timer??=window.setTimeout(flush,160);
              else flush();
            }
          }
        });
        dial.querySelector('[role=slider]')?.setAttribute("aria-describedby","ce-timbre-"+key+"-hint");
        const update=()=>{
          if(editor)channel.inert=input.matches(":disabled");
          const next=read();
          if(next.value===previous)return;
          previous=next.value;
          knob.setProps(next);
          text(value,next.valueText);
          dial.title=label+" · "+next.valueText+" · "+help+" Shift for fine adjustment. Double-click to reset.";
        };
        (editor?draft:live).push(update);
      }
    }
    yield* mountInspector();
    yield* mountRehearsal();
    draft.push(yield* mountStudio(score.draft));
    draft.push(yield* mountRouting());
    const studio=byId("studio");
    // Only observe editor actions and changes to the draft. The editor is
    // independent of the playing score until Apply score is pressed.
    const watch=new MutationObserver(records=>{
      if(records.some(r=>!(r.target as Element).closest?.(".panelPart")))syncDraft();
    });
    watch.observe(studio,{subtree:true,childList:true,attributes:true,attributeFilter:["aria-pressed","hidden","open","disabled"]});
    studio.addEventListener("mleko:monitor",syncDraft);
    yield* Effect.addFinalizer(()=>Effect.sync(()=>studio.removeEventListener("mleko:monitor",syncDraft)));
    syncDraft();
    sync();
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      window.clearTimeout(timer);
      watch.disconnect();
      byId("clock").append(steps);
      face.remove();
      for(const el of mounts)el.remove();
      document.querySelectorAll(".panelProxy").forEach(el=>el.classList.remove("panelProxy"));
    }));
    return {sync,flush,clock};
  });
}
