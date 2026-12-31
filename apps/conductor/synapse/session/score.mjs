import {parameters,ranges} from '../precision/curves.mjs';

// The coordinate is an absolute frame in the take's own sample clock.
// Preserve source order, including all moves delivered in one audio block.
export function score({rate,frames,base,events}){
  const header=parameters.map(key=>key+' '+base[key]).join(' ');
  const body=events.map(({key,value,frame})=>'  at '+frame+' '+key+' '+value);
  return ['session {','  rate '+rate+' frames '+frames,'  base { '+header+' }',...body,'}'].join('\n');
}

// End a page between tokens. Prefer complete lines to avoid splitting a
// comment; long single-line scripts can use a space or tab as a boundary.
const page=32768;
function boundary(text,start){
  if(start+page>=text.length)return text.length;
  const chunk=text.slice(start,start+page);
  const eol=Math.max(chunk.lastIndexOf('\n'),chunk.lastIndexOf('\r'));
  if(eol>=0)return start+eol+1;
  const split=Math.max(chunk.lastIndexOf(' '),chunk.lastIndexOf('\t'));
  if(split<0||chunk.includes('#'))throw Error('Session token or comment exceeds 32 KiB');
  return start+split+1;
}

export async function sessionCompiler(binary){
  const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
  w.__wasm_call_ctors?.();
  const alloc=n=>w.blood_alloc(n,16)>>>0;
  // Up to three UTF-8 bytes per JS code unit. The shortest event occupies
  // at least eight code units, with room for one event begun on a prior page.
  const words=12+3*(page/8+1);
  const src=alloc(page*3),out=alloc(4*words),msg=alloc(256);
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  const view=()=>new Uint32Array(w.memory.buffer,out,words);
  return function parse(text,limits){
    if(typeof text!=='string'||!text.length)throw Error('Missing session');
    const bounds=ranges(limits);
    const decode=(key,n)=>{
      const value=(n-10000)/100,[lo,hi]=bounds[key];
      if(!(value>=lo&&value<=hi))throw Error(key+' outside score limits');
      return value;
    };
    view().fill(0,0,12);
    const events=[];
    for(let start=0;start<text.length;){
      const end=boundary(text,start);
      const {written}=encoder.encodeInto(text.slice(start,end),new Uint8Array(w.memory.buffer,src,page*3));
      const rc=w.mleko_session_compile(src,written,out,words,msg,256,end===text.length);
      if(rc){
        const bytes=new Uint8Array(w.memory.buffer,msg,256);
        const line=text.slice(0,start).split('\n').length+decoder.decode(new Uint8Array(w.memory.buffer,src,rc-1)).split('\n').length-1;
        throw Error('Line '+line+' · '+decoder.decode(bytes.subarray(0,bytes.indexOf(0))));
      }
      const data=view();
      for(let i=0;i<data[11];i++){
        const at=12+3*i,key=parameters[data[at+1]];
        events.push({frame:data[at],key,value:decode(key,data[at+2])});
      }
      start=end;
    }
    const data=view();
    const base=Object.fromEntries(parameters.map((k,i)=>[k,decode(k,data[3+i])]));
    return {rate:data[1],frames:data[2],base,events};
  };
}
