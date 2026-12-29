import {stereoProcessor} from '../correction/dsp.mjs';
import {sessionReader} from './timeline.mjs';

class Session extends AudioWorkletProcessor {
  constructor({processorOptions:patch}){
    super();
    this.read=sessionReader(patch.session);
    this.processStereo=stereoProcessor(sampleRate,patch);
    this.port.onmessage=({data})=>{
      if(data.start!==undefined)this.start=data.start;
      else if(data.stop)this.done=true;
      else this.read(data.frame).direct[data.key]=data.value;
    };
  }
  process([input],[output]){
    if(this.done)return false;
    if(!input.length||this.start===undefined)return true;
    const [left,right]=input;
    for(let i=0;i<left.length;i++){
      const frame=currentFrame+i-this.start;
      if(frame<0)continue;
      const v=this.processStereo(left[i],right[i],this.read(frame));
      output[0][i]=v[0];output[1][i]=v[1];
    }
    return true;
  }
}
registerProcessor('synapse-session',Session);
