import {renderMaster,encodeWav} from './render.mjs';
const $=id=>document.getElementById(id);
const format=x=>x===null?'—':x.toFixed(2);
const transport=['rawMix','masterRef','playMaster'];
export function desk({scope,stop,audition}){
  let stages=[],result,version=0,busy=false;
  const enabled=()=>stages.filter(s=>s.on);
  function controls(){
    const p=scope().policy;
    $('masterDesk').hidden=!stages.length;
    $('masterResults').hidden=!result;
    $('abortMaster').hidden=!busy;
    $('bounce').disabled=busy||!p||!enabled().length||enabled().length>p.stages;
    $('exportMaster').disabled=busy||!p?.wav;
    if(p)$('masterInfo').textContent=enabled().length+' / '+p.stages+' stages · ceiling −'+p.headroom+' dBTP · '+(p.wav?'24-bit stereo':'WAV disabled by score');
  }
  function invalidate(message='Render to compare enabled stages across the entire mix.'){
    version++;busy=false;
    if(result)stop();
    result=null;
    $('masterReadings').replaceChildren();
    $('masterStatus').textContent=message;
    controls();
  }
  function layout(){
    $('masterChain').replaceChildren(...stages.map((s,i)=>{
      const row=document.createElement('div'),label=document.createElement('label'),toggle=document.createElement('input');
      toggle.type='checkbox';toggle.checked=s.on;
      toggle.onchange=()=>{s.on=toggle.checked;invalidate()};
      const {patch:p,author,row:f}=s.item;
      const summary=[p.gain&&p.hz+' Hz '+p.gain+' dB',p.ratio>1&&p.threshold+' dBFS '+p.ratio+':1',p.width!==100&&p.width+'% width'].filter(Boolean);
      if(p.session)summary.push(p.session.take.events.length+" moves");
      if(p.precision)summary.push(p.precision.clips.map(c=>'P'+c.phrase).join(', '));
      if(p.automation)summary.push(Object.entries(p.automation.levels).filter(([role,v])=>role!=='fade'&&v).map(([role,v])=>role+' '+v+'%').join(', '));
      label.append(toggle,' '+(i+1)+' · '+f.name+' · '+author+' · '+summary.join(' / '));
      row.append(label);
      for(const d of [-1,1]){
        const b=document.createElement('button');
        b.textContent=d===-1?'↑':'↓';
        b.setAttribute('aria-label','Move stage '+(i+1)+(d===-1?' up':' down'));
        b.disabled=!stages[i+d];
        b.onclick=()=>{stages.splice(i,1);stages.splice(i+d,0,s);invalidate();layout()};
        row.append(b);
      }
      return row;
    }));
    controls();
  }
  function readings(){
    const {original,master,reference,trim,song}=result;
    $('masterReadings').replaceChildren(...[['Mix',original],['Master',master],['Reference',reference]].map(([name,r])=>{
      const row=document.createElement('tr');
      const delta=r.lufs===null||reference.lufs===null?null:r.lufs-reference.lufs;
      for(const value of [name,format(r.lufs),format(r.peak),format(delta)]){
        const td=document.createElement('td');td.textContent=value;row.append(td);
      }
      return row;
    }));
    $('masterStatus').textContent=(song.left.length/song.rate).toFixed(2)+' s · '+song.rate+' Hz · '+format(trim)+' dB trim · audition selected cue';
  }
  async function run(exporting){
    const {songs,policy}=scope();
    const chain=enabled().map(s=>s.item.patch);
    if(!policy||!songs||busy||!chain.length||chain.length>policy.stages||exporting&&(!policy.wav||!result))return;
    if(!exporting){invalidate();stop()}
    const ticket=++version,cancelled=()=>version!==ticket;
    const progress=t=>{if(!cancelled())$('masterStatus').textContent=t+'…'};
    busy=true;controls();
    try{
      if(exporting){
        progress('Packing full WAV');
        const file=await encodeWav(result.song,cancelled);
        if(cancelled())return;
        const link=document.createElement('a');
        link.download='Synapse-Master.wav';link.href=URL.createObjectURL(file);link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }else{
        const rendered=await renderMaster(songs,chain,policy,cancelled,progress);
        if(cancelled())return;
        stop();result=rendered;
      }
      readings();
    }catch(e){
      if(!cancelled())$('masterStatus').textContent=e.message;
    }finally{
      if(!cancelled()){busy=false;controls()}
    }
  }
  $('bounce').onclick=()=>run(false);
  $('exportMaster').onclick=()=>run(true);
  $('abortMaster').onclick=()=>invalidate('Cancelled · render again to export.');
  transport.forEach((id,i)=>$(id).onclick=()=>{if(result)audition(i)});
  return {
    get song(){return result?.song},
    get busy(){return busy},
    playing(i){transport.forEach((id,j)=>$(id).setAttribute('aria-pressed',String(i===j)))},
    update(items){
      const keys=new Set(items.map(item=>item.key));
      stages=stages.filter(s=>keys.has(s.item.key));
      for(const item of items)if(!stages.some(s=>s.item.key===item.key))
        stages.push({item,on:enabled().length<scope().policy.stages});
      invalidate();layout();
    }
  };
}
