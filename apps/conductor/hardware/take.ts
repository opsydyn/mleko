// Optional Take transport. The player owns the recorder, the retained WAV and
// session storage. The hardware never opens a database or retains a recording.
import { Lcd, PushButton } from "@opsydyn/effect-knobs";
import { BrowserHost, Html } from "effect/ui/html";
import { Effect, Scheduler, Schema } from "effect";

type Action = "record"|"stop"|"play"|"wav"|"save"|"restore"|"forget"|"export"|"open";
export interface TakePort {
  safety?:{key:(name:string)=>void};
  read():{
    safety?:{mute:boolean;still:boolean;archive:boolean;recoveries:number;locked:boolean};
    status:"idle"|"starting"|"recording"|"stopping"|"ready"|"error";
    armed?:boolean; waiting?:boolean; countdown?:number|null;
    paired?:boolean; linked?:boolean; format?:string;
    seconds:number; sampleRate:number; hasTake:boolean; playing:boolean;
    busy:boolean; slot:{size:number;saved:number}|null; storage:boolean;
    files:number; message:string; error:string|null;
  };
  act(action:Action,file?:File):boolean|Promise<boolean>;
}

const red="#ff7671",mint="#87efd4",blue="#99e5ff";
const clock=(seconds:number)=>{
  const two=(value:number)=>String(value).padStart(2,"0");
  const n=Math.max(0,Math.floor(seconds||0));
  return (n>=3600?two(Math.floor(n/3600))+":":"")+two(Math.floor(n/60)%60)+":"+two(n%60);
};
const display=Html.component({
  name:"TakeCounter",message:Schema.Never,model:Schema.Null,
  props:Schema.Struct({value:Schema.String,caption:Schema.String,ink:Schema.String})
}).make({
  init:()=>null,update:{},
  view:h=>Lcd(h,{
    label:"Take time "+h.props.value,ink:h.props.ink,fit:84,
    readouts:[{caption:h.props.caption,value:h.props.value,digits:4,size:"Small"}]
  })
});
const text=(el:HTMLElement,value:string)=>{if(el.textContent!==value)el.textContent=value;};
const byId=(name:string)=>document.getElementById(name)!;
const size=(bytes:number)=>bytes<1048576?Math.ceil(bytes/1024)+" KiB":(bytes/1048576).toFixed(1)+" MiB";

function dialog(id:string,content:string){
  const el=document.createElement("dialog");
  el.id=id;
  el.className="takeDialog";
  el.setAttribute("aria-labelledby",id+"Title");
  el.innerHTML=content;
  document.body.append(el);
  return el;
}

export function mountTake(port:TakePort){
  return Effect.gen(function*(){
    const rack=document.createElement("section");
    rack.id="takeRack";
    rack.setAttribute("aria-label","Stereo main recorder");
    rack.innerHTML=`
      <div id="takeScreen">
        <div class="hw" id="takeLcd"></div>
        <span id="takeTime" hidden></span>
        <div class="takeInfo"><b id="takeState" role="status"></b><span id="takeRate"></span></div>
      </div>
      <div class="takeKeys"></div>`;
    byId("brand").after(rack);

    const session=dialog("takeSession",`
      <div class="takeHead">
        <h2 id="takeSessionTitle">Session</h2>
        <span data-take="close"><button type="button" aria-label="Close session" autofocus>×</button></span>
      </div>
      <p id="takeContents"></p>
      <section>
        <h3>On this device</h3>
        <p id="takeSlot"></p>
        <div class="takeActions">
          <span data-take="save"><button type="button">Save on device</button></span>
          <span data-take="restore"><button type="button">Restore</button></span>
          <span data-take="forget"><button type="button">Forget</button></span>
        </div>
      </section>
      <section>
        <h3>Session file</h3>
        <p>Keep a portable copy with your local audio. Open a .mleko-session file here or drop it on the player.</p>
        <div class="takeActions">
          <span data-take="export"><button type="button">Export session</button></span>
          <span data-take="open"><button type="button">Open session</button></span>
          <input type="file" id="takeFile" accept=".mleko-session" hidden>
        </div>
      </section>
      <p id="takeMessage" role="status"></p>`);
    const confirmation=dialog("takeConfirm",`
      <h2 id="takeConfirmTitle"></h2>
      <p id="takeWarning"></p>
      <div class="takeActions">
        <span data-take="cancel"><button type="button" autofocus>Cancel</button></span>
        <span data-take="confirm"><button type="button"></button></span>
      </div>`);
    confirmation.setAttribute("aria-describedby","takeWarning");
    const button=(id:string)=>document.querySelector<HTMLButtonElement>('[data-take="'+id+'"] button')!;
    const input=byId("takeFile") as HTMLInputElement;
    const compact=matchMedia("(min-width:861px) and (max-width:1080px), (max-width:505px)");
    let state=port.read(),pending:(()=>void)|undefined,ended=false;
    const capturing=()=>["starting","recording","stopping"].includes(state.status);
    const busy=()=>state.busy||capturing();
    const counter=()=>({
      value:clock(state.seconds),
      caption:state.playing?"Replay":state.waiting?"Count":state.armed?"Armed":capturing()?"Rec L/R":state.hasTake?"Take":"Main L/R",
      ink:capturing()?red:state.playing?mint:blue
    });
    let previous=counter();
    const lcd=yield* BrowserHost.mountEffect(display,previous,byId("takeLcd"),{head:false,key:"take-counter"});
    const status=byId("takeState"),time=byId("takeTime"),rate=byId("takeRate");
    const updates:Array<()=>void>=[];
    let saved=-1;
    function sync(){
      if(ended)return;
      state=port.read();
      const next=counter();
      if(next.value!==previous.value||next.caption!==previous.caption){
        previous=next;
        lcd.setProps(next);
      }
      const mode=state.playing?"Replay":state.waiting?(state.countdown==null?"Play deck":"In "+state.countdown):state.armed?"Armed":({
        idle:"Standby",starting:"Arming",recording:"Rec",stopping:"Writing",ready:"Ready",error:"Error"
      })[state.status];
      text(time,next.value);
      text(status,mode);
      text(rate,(state.sampleRate/1000)+"k · 24b");
      if(rack.dataset.mode!==mode)rack.dataset.mode=mode;
      for(const update of updates)update();
      if(!session.open)return;
      const contents=["the score","mixer settings","deck positions"];
      if(state.files)contents.push(state.files===1?"1 local audio file":state.files+" local audio files");
      if(state.hasTake)contents.push(state.paired?"the stereo take with its recorded score and clock":"the recorded WAV");
      const last=contents.pop();
      text(byId("takeContents"),"Includes "+contents.join(", ")+" and "+last+". Sessions reopen paused."+(state.safety?" Finished MKV files must be saved separately.":""));
      const slot=state.slot;
      if((slot?.saved??0)!==saved){
        saved=slot?.saved??0;
        if(slot)text(byId("takeSlot"),new Date(slot.saved).toLocaleString()+" · "+size(slot.size));
      }
      if(!slot)text(byId("takeSlot"),state.storage?"One slot in this browser. Save manually to keep changes.":
        "Browser storage is unavailable. You can still export a session file.");
      text(button("save"),slot?"Replace save":"Save on device");
      button("save").disabled=busy()||!state.storage;
      button("restore").disabled=button("forget").disabled=busy()||!state.storage||!slot;
      button("open").disabled=button("export").disabled=busy();
      const message=byId("takeMessage");
      text(message,state.error||(capturing()?"Stop the recorder to save or open a session.":state.message));
      message.classList.toggle("failed",!!state.error);
    }

    async function act(action:Action,file?:File){
      const done=port.act(action,file);
      sync();
      const ok=await done;
      if(ended)return;
      if(ok&&(action==="restore"||action==="open"))session.close();
      sync();
    }
    const confirm=(title:string,warning:string,yes:string,run:()=>void)=>{
      if(confirmation.open)return;
      text(byId("takeConfirmTitle"),title);
      text(byId("takeWarning"),warning);
      text(button("confirm"),yes);
      pending=run;
      confirmation.showModal();
    };
    const show=()=>{
      if(!session.open)session.showModal();
      sync();
    };
    const replace="The current score, decks and take will be replaced. Unsaved changes will be lost.";
    const openFile=(file:File)=>{
      if(ended||confirmation.open)return;
      show();
      if(!busy())confirm("Open session?",file.name+" · "+replace,"Open",()=>void act("open",file));
    };
    button("close").onclick=()=>session.close();
    button("save").onclick=()=>state.slot?
      confirm("Replace saved session?","This overwrites the copy stored in this browser.","Replace",()=>void act("save")):
      void act("save");
    button("restore").onclick=()=>confirm("Restore saved session?",replace,"Restore",()=>void act("restore"));
    button("forget").onclick=()=>confirm("Forget saved session?",
      "Remove the local copy from this browser. Your current decks and exported files will stay intact.",
      "Forget",()=>void act("forget"));
    button("export").onclick=()=>void act("export");
    button("open").onclick=()=>input.click();
    input.onchange=()=>{
      const file=input.files?.[0];
      input.value="";
      if(file)openFile(file);
    };
    button("cancel").onclick=()=>confirmation.close();
    button("confirm").onclick=()=>{
      const run=pending;
      pending=undefined;
      confirmation.close();
      run?.();
    };
    confirmation.onclose=()=>{if(!confirmation.open)pending=undefined;};
    session.onclose=sync;
    compact.addEventListener("change",sync);
    yield* Effect.addFinalizer(()=>Effect.sync(()=>{
      ended=true;
      pending=undefined;
      compact.removeEventListener("change",sync);
      for(const el of [confirmation,session,rack])el.remove();
    }));

    // Keep the browser's user activation for starting audio and requesting a download.
    const scheduler=new Scheduler.MixedScheduler("sync");
    for(const slot of document.querySelectorAll<HTMLElement>("[data-safe-key]")){
      const id=slot.dataset.safeKey!;
      const props=()=>{
        const s=state.safety!;
        const lib=id==="safeLibrary",mute=id==="safeMute",motion=id==="safeMotion";
        const on=lib?s.recoveries>0:mute?s.mute:motion?s.still:s.archive;
        const legend=lib?(on?"Takes "+s.recoveries:"Recovery"):mute?"Mute Out":motion?(on?"Still":"Full"):(on?"Archive":"Public");
        const label=lib?"Open take recovery and storage":mute?"Mute listening outputs only":motion?"Still picture for next movie":"Include source score in movie";
        const hint=lib?"Recover recordings and manage local storage":mute?"Mute main and cue outputs. Recording continues.":
          motion?"Toggle full motion and a stationary movie before REC":"Public saves picture and stereo. Archive includes the score and comments.";
        return {shape:"Key" as const,legend,label,hint,ring:mute?red:motion?blue:lib?mint:"#ffbf70",on:lib?undefined:on,lit:on,
          disabled:motion?s.locked:!lib&&!mute&&state.busy};
      };
      let previous=props();
      const mounted=yield* BrowserHost.mountEffect(PushButton,previous,slot,{
        key:"safeguard-"+id,head:false,onEmit:e=>{if(e._tag==="Pressed")port.safety?.key(id);}
      }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
      slot.querySelector("button")!.id=id;
      updates.push(()=>{
        const next=props();
        if(next.legend!==previous.legend||next.lit!==previous.lit||next.disabled!==previous.disabled){
          mounted.setProps(next);
          previous=next;
        }
      });
    }
    for(const id of ["record","stop","play","wav","session"] as const){
      const slot=document.createElement("div");
      slot.className="hw takeKey";
      slot.dataset.take=id;
      rack.querySelector(".takeKeys")!.append(slot);
      const props=()=>{
        const common={shape:"Key" as const,ring:mint,lit:false,disabled:false};
        const narrow=compact.matches;
        switch(id){
          case "record":return {...common,label:state.safety?"Record stereo main and armed linked tracks":"Record stereo main",legend:narrow?"":"REC",icon:"record" as const,
            ring:red,ink:red,lit:capturing(),on:capturing(),disabled:busy()||state.playing,
            hint:"Record 24-bit stereo before headphone routing · Duration depends on available storage"};
          case "stop":return {...common,label:"Stop recording or replay",legend:narrow?"":"STOP",
            icon:"stop" as const,disabled:state.status!=="recording"&&state.status!=="starting"&&!state.armed&&!state.playing};
          case "play":return {...common,label:state.playing?"Stop replay":"Play recorded take",legend:narrow?"":"PLAY",
            icon:"play" as const,lit:state.playing,on:state.playing,disabled:busy()||!!state.armed||!state.hasTake};
          case "wav":return {...common,label:"Download recorded WAV",legend:"WAV",ring:blue,lit:state.hasTake,
            disabled:busy()||!!state.armed||!state.hasTake,hint:"Download the 24-bit stereo recording · WAV or RF64"};
          case "session":return {...common,label:"Session",legend:"SESSION",disabled:!!state.armed,ring:"#ffbf70",lit:session.open||!!state.slot,
            discloses:{panel:"takeSession",open:session.open},hint:"Save or open a session"};
        }
      };
      const initial=props();
      let last=initial;
      const key=yield* BrowserHost.mountEffect(PushButton,initial,slot,{
        key:"take-"+id,head:false,onEmit:e=>{
          if(e._tag!=="Pressed")return;
          if(id==="session"){show();return;}
          if(id==="record"&&state.hasTake){
            confirm("Record a new take?",state.safety?"A new take replaces the loaded stereo, performance data and movie. Save the finished MKV separately and export a session to keep your source tracks.":"Download the previous WAV first if you want to keep it. A new take will replace it.",
              "Record",()=>void act("record"));
          }else void act(id);
        }
      }).pipe(Effect.provideService(Scheduler.Scheduler,scheduler));
      if(id==="session")button("session").setAttribute("aria-haspopup","dialog");
      updates.push(()=>{
        const next=props();
        if(next.lit!==last.lit||next.disabled!==last.disabled||next.legend!==last.legend||
           ("discloses" in last&&last.discloses.open!==session.open)){
          last=next;
          key.setProps(next);
        }
      });
    }
    let lastTime=0;
    return {sync,openFile,frame(){
      const now=performance.now();
      if(now-lastTime<100)return;
      lastTime=now;
      sync();
    }};
  });
}
