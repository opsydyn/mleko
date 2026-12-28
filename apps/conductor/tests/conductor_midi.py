"""Synthetic input at the Web MIDI boundary for the packaged browser tests."""
emulate = """
const controller=Object.assign(new EventTarget(),{id:'virtual-pad',name:'Virtual MIDI',state:'connected',
  opens:0,closes:0,async open(){this.opens++;return this},async close(){this.closes++;return this}});
const access=Object.assign(new EventTarget(),{inputs:new Map([[controller.id,controller]])});
window.permissionsRequested=[];
Object.defineProperty(navigator,'requestMIDIAccess',{value:async opts=>{
  permissionsRequested.push(opts);
  return access;
}});
window.sendMidi=(bytes,stamp)=>{
  const e=Object.assign(new Event('midimessage'),{data:Uint8Array.from(bytes)});
  if(stamp!==undefined)Object.defineProperty(e,'timeStamp',{value:stamp});
  return controller.dispatchEvent(e);
};
window.unplug=()=>{
  controller.state='disconnected';
  access.dispatchEvent(new Event('statechange'));
  return controller.closes;
};
"""
