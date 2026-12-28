// One fixed-size SIMD surface per projector. The normal stage and the
// deferred exporter still use the portable canvas implementation.
export function createLiveRaster(bytes,width,height){
  if(!bytes||width!==1920||height!==1080||!WebAssembly.validate(bytes))return null;
  const module=new WebAssembly.Module(bytes);
  const wasm=new WebAssembly.Instance(module,{env:{sine:Math.sin,cosine:Math.cos}}).exports;
  const {memory,surface,ramp,line,haze,lens,backdrop,flare,wheel,orb,iris,eye}=wasm;
  const data=new Uint8ClampedArray(memory.buffer,surface(),width*height*4);
  return {data,line,backdrop,flare,wheel,eye,
    setTextures(globe,detail){
      if(globe.length!==640*640*4||detail.length!==320*320*4)throw Error('Invalid eye texture');
      new Uint8Array(memory.buffer,orb(),globe.length).set(globe);
      new Uint8Array(memory.buffer,iris(),detail.length).set(detail);
    },
    setLights(sky,lamp){
      if(sky.length!==data.length||lamp.length!==4096)throw Error('Invalid lighting map');
      new Uint8Array(memory.buffer,haze(),sky.length).set(sky);
      new Uint8Array(memory.buffer,lens(),lamp.length).set(lamp);
    },
    setPalette(n,row){
      if(!Number.isInteger(n)||n<0||n>2||row.length!==width*4)throw Error('Invalid filament ramp');
      new Float32Array(memory.buffer,ramp(n),width*4).set(row);
    }};
}
