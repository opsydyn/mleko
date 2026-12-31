import {dials} from './dials.mjs';
import {peaks,spectrum} from './signal.mjs';
import {windows} from '../precision/advice.mjs';
import {stage} from '../stage.mjs';
const $=id=>document.getElementById(id);
const colors=['#79ead9','#ff80ab','#ffbf77'];
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function surface(canvas){
  const d=Math.min(2,devicePixelRatio),w=canvas.clientWidth,h=canvas.clientHeight;
  canvas.width=w*d;canvas.height=h*d;
  const c=canvas.getContext('2d');c.scale(d,d);c.font='11px monospace';
  return {c,w,h};
}
export function workstation(engine,choose){
  const draw=stage($('agentGraph'),engine,choose);
  const wave=$('studioWave'),plot=$('studioSpectrum');
  let pair,focus,levels,charts=[],choices=[],jump;
  function timeline(){
    if(!pair||!focus||!wave.clientWidth)return;
    const {c,w,h}=surface(wave),length=pair.lengths[0],x=t=>t*w/length;
    c.fillStyle='#8198b0';
    for(let i=0;i<10;i++)c.fillText(stamp(i*length/10),i*w/10+3,12);
    for(let j=0;j<2;j++){
      const y=18+j*(h-18)/2,mid=y+(h-18)/4;
      const cue=j?focus.ref:focus.mix;
      c.fillStyle=colors[j]+'25';c.fillRect(w*cue.at/pair.lengths[j],y,w*cue.duration/pair.lengths[j],(h-18)/2);
      c.fillStyle=colors[j];
      for(let i=0;i<w;i+=2){
        const v=Math.max(.5,Math.min(1,levels[j][Math.floor(i/w*levels[j].length)])*(h-24)/4);
        c.fillRect(i,mid-v,1.4,v*2);
      }
    }
    c.fillStyle='#d6f8ff55';
    for(const v of choices)c.fillRect(x(v.at),18,1,(h-18)/2);
    c.fillStyle='#ffe8b9';c.fillRect(x(focus.mix.at),16,x(focus.mix.duration),2);
  }
  function spectra(){
    const {c,w,h}=surface(plot);
    const x=f=>Math.log10(f/20)*w/3;
    c.fillStyle='#8ba3b8';
    for(const f of [50,200,1000,5000,15000]){
      c.fillRect(x(f),0,.4,h-18);c.fillText(f>=1000?f/1000+'k':f,x(f)-8,h-4);
    }
    for(let d=0;d<=80;d+=20)c.fillRect(0,d*(h-18)/80,w,.3);
    if(!charts.length)c.fillText('Play a cue to analyse',15,h/2);
    charts.forEach(({step,db},i)=>{
      c.strokeStyle=colors[i];c.lineWidth=1.6;c.beginPath();
      for(let j=1;j<db.length&&step*j<=20000;j++){
        c.lineTo(x(j*step),Math.max(0,Math.min(80,-db[j]))*(h-18)/80);
      }
      c.stroke();
    });
  }
  wave.onclick=e=>{
    if(!pair)return;
    const side=e.offsetY<18+(wave.clientHeight-18)/2?0:1;
    const at=e.offsetX/wave.clientWidth*pair.lengths[side];
    const v=choices.find(w=>{
      const p=side?w.row.ref:w.row.mix;
      return p.at<=at&&at<p.at+p.duration;
    });
    if(v)jump(v);
    else $('waveLabel').textContent='Unmatched passage · select a paired phrase';
  };
  new ResizeObserver(()=>{timeline();spectra()}).observe(wave);
  return {dials:dials(),draw,
    load(next,seek){
      pair=next;focus=null;charts=[];jump=seek;
      choices=pair?windows(pair):[];
      levels=pair?.songs.map(song=>peaks(song,4096));
      $('waveHead').hidden=true;
    },
    select(row){
      focus=row;charts=[];spectra();timeline();
      $('waveLabel').textContent='Mix '+stamp(row.mix.at)+' / '+stamp(pair.lengths[0])+'     Reference '+stamp(row.ref.at)+' / '+stamp(pair.lengths[1]);
    },
    buffers(list){
      charts=list.map(spectrum);spectra();
    },
    tick(t){
      const head=$('waveHead');
      head.hidden=t===null;
      if(!head.hidden)head.style.left=100*t/pair.lengths[0]+'%';
    },
    task(t){
      $('agentName').textContent=t? t.name+' · '+t.state:'Team idle';
      $('agentText').textContent=t?.output??t?.instruction??'';
      const src=$('citations');
      const key=[...src.children].map(b=>b.textContent).join('|');
      if($('agentLinks').dataset.key!==key){
        $('agentLinks').dataset.key=key;
        $('agentLinks').replaceChildren(...Array.from(src.children,(b,i)=>{
          const copy=document.createElement('button');copy.textContent=b.textContent;
          copy.onclick=()=>src.children[i]?.click();return copy;
        }));
      }
    }
  };
}
