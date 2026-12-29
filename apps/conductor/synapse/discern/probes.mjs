const axes=['tone','dynamics','width'];
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const maxFrames=192000*8;

export async function probeKernel(bytes){
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  if(!w.mleko_discern_probe||!w.mleko_discern_direction)throw Error('Rebuild the Discern engine.');

  // One bounded workspace, allocated once on the first test. The third
  // plane is used only by the compressor's offline lookahead envelope.
  let base;
  function render(clip,axis,rules){
    const {left,right,rate}=clip??{},n=left?.length;
    if(!integer(rate,8000,192000)||!(left instanceof Float32Array)||!(right instanceof Float32Array)||
       right.length!==n||n*5<2*rate||n>8*rate)
      throw Error('Choose 400 ms to 8 seconds of aligned stereo audio.');
    const {eq,ratio,width}=rules??{},index=axes.indexOf(axis);
    if(index<0||!integer(eq,1,6)||!integer(ratio,2,4)||!integer(width,1,50))
      throw Error('Check the Discern processor and amounts.');
    const amount=[eq,ratio,width][index];
    base??=w.blood_alloc(3*maxFrames*4,16)>>>0;
    const scratch=new Float32Array(w.memory.buffer,base,3*n);
    try{
      scratch.set(left);
      scratch.set(right,n);
      const status=w.mleko_discern_probe(base,n,base+4*n,n,base+8*n,n,rate,index,amount);
      if(status)throw Error('Check the Discern passage for invalid or excessive samples.');
      return {left:scratch.slice(0,n),right:scratch.slice(n,2*n),rate};
    }finally{
      scratch.fill(0);
    }
  }
  function direction(axis,tone,dynamics,width){
    const index=axes.indexOf(axis);
    if(index<0||![tone,dynamics,width].every(Number.isFinite))return 0;
    return w.mleko_discern_direction(index,tone,dynamics,width);
  }
  return {render,direction};
}
