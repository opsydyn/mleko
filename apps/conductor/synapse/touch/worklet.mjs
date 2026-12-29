import {stereoProcessor} from '../correction/dsp.mjs';
import {reader} from '../precision/curves.mjs';

class Touch extends AudioWorkletProcessor {
  constructor({processorOptions:{patch,clip,fade,events=[]}}){
    super();
    this.read=reader({clips:[{...clip,at:0}],fade},sampleRate);
    this.fx=stereoProcessor(sampleRate,patch,true);
    this.held={};
    this.events=events;this.cursor=0;
    this.direct={};
    this.port.onmessage=({data})=>{
      if(data.start!==undefined)this.start=data.start;
      else this.held[data.key]=data.value;
    };
  }
  process([input],[output]){
    if(!input.length||this.start===undefined)return true;
    for(let i=0;i<input[0].length;i++){
      const t=currentFrame+i-this.start;
      if(t<0)continue;
      while(this.cursor<this.events.length&&this.events[this.cursor].frame<=t){
        const {key,value}=this.events[this.cursor++];
        this.held[key]=value;
      }
      const weights=this.read(t);
      // Latch each touched parameter until the end of this pass.
      const d=weights.direct??this.direct;
      for(const key in this.held)d[key]=this.held[key];
      weights.direct=d;
      const y=this.fx(input[0][i],input[1][i],weights);
      output[0][i]=y[0];output[1][i]=y[1];
    }
    return true;
  }
}
registerProcessor('synapse-touch',Touch);
