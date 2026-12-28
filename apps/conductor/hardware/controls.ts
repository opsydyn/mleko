// A scoped Effect UI boundary for Conductor. The input handlers remain the
// owners of transport and DSL changes. Reconcile also covers edits made by
// the score editor, restore from mute and automatic crossfader movement.
import { mountPort } from "./port.ts";
import { mountTake, type TakePort } from "./take.ts";
import { mountPanel, type Score, type Clock } from "./panel.ts";
import { deckSurface, type Transport } from "./decks.ts";
import { mountPerformance, type PerformancePort } from "./performance.ts";
import { Knob, Fader, PushButton, capLength } from "@opsydyn/effect-knobs";
import { BrowserHost } from "effect/ui/html";
import { Effect, Fiber } from "effect";

const percent = (level: number) => Math.round(level * 1000) / 10 + "%";
const slider = (input: HTMLInputElement, rest: number) => {
  const value = input.valueAsNumber / Number(input.max);
  const label = input.getAttribute("aria-label") ?? input.title;
  const valueText = input.id === "mix"
    ? value === 0.5 ? "Centre" : percent(value) + " toward B"
    : percent(value);
  return { label, value, rest, valueText, min: 0, max: 1, taper: "Linear" as const };
};

function request(input: HTMLInputElement, value: number) {
  if (input.disabled) return;
  const next = Math.round(value * 1000) * Number(input.max) / 1000;
  if (next === input.valueAsNumber) return;
  input.valueAsNumber = next;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

export function install(transport: Transport,score:Score & {performance?:PerformancePort,take?:TakePort}) {
  let panel: {sync():void,flush():void,clock(value:Clock):void}|undefined;
  let takeRack: {sync():void,frame():void,openFile(file:File):void}|undefined;
  let performanceRack: {sync():void,frame(reduced:boolean):void,reset(i:number):void}|undefined;
  const surfaces: Array<{ frame: (reduced:boolean)=>void, reset: ()=>void }> = [];
  const refresh: Array<() => void> = [];
  let balance = () => {};
  let traceDial = () => {};
  const hosts: HTMLElement[] = [];
  const host = (node: HTMLElement, name: string) => {
    const slot = document.createElement("div");
    slot.className = "hw " + name;
    node.after(slot);
    hosts.push(slot);
    return slot;
  };
  const start = Effect.gen(function* () {
    const mix = document.querySelector<HTMLInputElement>("#mix")!;
    const mount = host(mix, "hwBalance");
    let length = capLength + 1;
    const props = () => ({
      ...slider(mix, .5), orientation: "Horizontal" as const,
      length
    });
    let current = props();
    const fader = yield* BrowserHost.mountEffect(Fader, current, mount, {
      head: false, key: "balance", onEmit: e => request(mix, e.value)
    });
    let lastValue = mix.value;
    const update = () => {
      const next = props();
      if (current.length !== next.length || current.label !== next.label || current.value !== next.value) {
        current = next;
        lastValue = mix.value;
        fader.setProps(next);
      }
    };
    // Follow automation without forcing a layout measurement on every frame.
    balance = () => { if (mix.value !== lastValue) update(); };
    refresh.push(update);
    const resize = new ResizeObserver(([entry]) => {
      length = Math.max(capLength + 1, Math.floor(entry.contentRect.width));
      update();
    });
    resize.observe(mount);
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      resize.disconnect();
      document.body.classList.remove("withHardware");
      for (const el of hosts) el.remove();
      refresh.length = 0;
      balance = () => {};
    }));

    for (const input of document.querySelectorAll<HTMLInputElement>("#volume, #safeLevel, .stemRow > input, #traceTouch")) {
      const master = input.id === "volume", trace = input.id === "traceTouch";
      const index = input.closest<HTMLElement>(".stemRow")?.dataset.stem;
      const key = input.id === "safeLevel" ? "monitor-gain" : trace ? "trace-dial" : master ? "master" : "gain-" + index;
      const slot = host(input, "hwGain");
      const dial = document.createElement("div");
      dial.className = "hwKnob";
      dial.dataset.knobMaterial = master ? "Aluminium" : "Matte";
      const readout = document.createElement("span");
      readout.className = "hwValue";
      readout.setAttribute("aria-hidden","true");
      slot.append(dial, readout);
      const read = () => slider(input, trace ? .5 : master ? .72 : 1);
      let state = read();
      const control = yield* BrowserHost.mountEffect(Knob, state, dial, {
        head: false, key, onEmit: e => request(input,e.value)
      });
      const syncDial = () => {
        if (slot.inert !== input.disabled) slot.inert = input.disabled;
        const next = read();
        if (readout.textContent && state.value === next.value && state.label === next.label) return;
        control.setProps(next);
        state = next;
        readout.textContent = state.valueText;
        dial.title = state.label + " · " + state.valueText + " · Drag vertically, Shift for fine adjustment, double-click to reset";
      };
      if(trace)traceDial=syncDial;
      refresh.push(syncDial);
    }

    for (const button of document.querySelectorAll<HTMLButtonElement>(".stemMute, .stemSolo")) {
      const legend = button.classList.contains("stemMute") ? "M" : "S";
      const slot = host(button, "hwKey hw" + legend);
      const key = legend + "-" + button.closest<HTMLElement>(".stemRow")!.dataset.stem;
      const read = () => {
        const on = button.getAttribute("aria-pressed") === "true";
        return {
          shape: "Key" as const, label: button.title, hint: button.title, legend,
          ring: legend === "M" ? "#ff826d" : "#81f0d3", lit: on, on, disabled: button.disabled
        };
      };
      let state = read();
      const control = yield* BrowserHost.mountEffect(PushButton, state, slot, {
        head: false, key, onEmit: e => { if (e._tag === "Pressed") button.click(); }
      });
      refresh.push(() => {
        const next = read();
        if (next.on !== state.on || next.disabled !== state.disabled) control.setProps(next);
        state = next;
      });
    }
    transport.enableMeters();
    for(const i of [0,1]) surfaces.push(yield* deckSurface(i,transport));
    if(score.performance){
      performanceRack=yield* mountPerformance(score.performance);
      refresh.push(performanceRack.sync);
    }
    if(score.take){
      takeRack=yield* mountTake(score.take);
      refresh.push(takeRack.sync);
    }
    panel=yield* mountPanel(score);
    if (document.getElementById("portPanel")) yield* mountPort();
    if (document.getElementById("traceRack")) yield* mountPort(true);
    if (document.getElementById("deskRail")) yield* mountPort(false,true);
    document.body.classList.add("withHardware");
    surfaces.forEach(deck=>deck.frame(true));
    refresh.forEach(fn => fn());
    yield* Effect.never;
  }).pipe(Effect.scoped);
  const fiber = Effect.runFork(start);
  window.addEventListener("pagehide", event => {
    if (!event.persisted) Effect.runFork(Fiber.interrupt(fiber));
  });
  return { traceDial:()=>traceDial(),syncTake:()=>takeRack?.sync(),openSessionFile:(file:File)=>takeRack?.openFile(file),
    syncMeter:()=>performanceRack?.sync(),syncPanel:()=>panel?.sync(), flush:()=>panel?.flush(),
    clock:(value:Clock)=>panel?.clock(value),
    sync: () => refresh.forEach(fn => fn()), balance: () => balance(),
    frame: (reduced:boolean) => {
      surfaces.forEach(deck=>deck.frame(reduced));
      performanceRack?.frame(reduced);
      takeRack?.frame();
    },
    resetDeck: (i:number) => {
      surfaces[i]?.reset();
      performanceRack?.reset(i);
    } };
}
