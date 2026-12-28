import {analyse} from './analysis.mjs';
import {recipe,metrics,positions} from './summary.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
export function audioTemplate(){
  $('audioPlan').hidden=$('kind').value!=='experiment'||!!$('bodyNote').value;
  $('audioPlan').onclick=()=>{
    $('bodyNote').value=recipe;
    if(!$('heading').value)$('heading').value='Taffeta audio scan';
    $('bodyNote').oninput();
  };
}
export function audioBench(plan,notes,{lab,policy,state,revision},change,inspect,binary,request,sync,score){
  const host=$('bench'),{result,used}=lab,limits=policy.instruments;
  host.hidden=false;
  host.replaceChildren(el('b','TAFFETA  /  '+used+' OF '+policy.laboratory.runs+' RUNS'));
  const button=(id,label,action)=>{
    const node=el('button',label);node.id=id;node.onclick=action;host.append(node);return node;
  };
  const send=(action,args={})=>change({action,id:plan.id,revision,...args});
  if(['Paused','Running'].includes(state)){host.append('Wait for the team to finish.');return}
  if(result&&result.id!==plan.id){
    button('goResult','Review pending measurement',()=>inspect(result.id));return;
  }
  if(!result){
    if(!limits.taffeta||!policy.reasoning.experiments||used>=policy.laboratory.runs){
      host.append('Check Taffeta permissions and remaining runs.');return;
    }
    const pad=el('label','Drop audio here or choose a file');
    pad.id='dropAudio';
    const input=el('input');input.type='file';input.accept='audio/*,.aif,.aiff,.flac';input.id='audioFile';
    pad.append(input);
    const status=el('p',limits.megabytes+' MB maximum · '+limits.seconds+' seconds · audio stays in this browser');
    status.setAttribute('role','status');host.append(pad,status);
    let file;
    const run=button('reviewAudio','Review scan',()=>{
      const chosen=file;
      $('parameters').textContent=chosen.name+' · '+chosen.size+' bytes · one run';
      const prompt=$('parameters').nextElementSibling;
      const previous=prompt.textContent;
      const micro=$('authorize').querySelector('.micro');
      const oldLabel=micro.textContent;
      micro.textContent='TAFFETA · LOCAL AUDIO';
      const heading=$('authorize').querySelector('h2');
      const title=heading.textContent;
      $('authorize').addEventListener('close',()=>{heading.textContent=title;prompt.textContent=previous;micro.textContent=oldLabel},{once:true});
      prompt.textContent='Analyse locally with Taffeta. The local server receives readings and a file fingerprint. Audio and filename stay in this browser. A failed decode still uses one run.';
      $('abortTest').onclick=()=>$('authorize').close();
      $('allowTest').onclick=async()=>{
        $('authorize').close();
        $('libraryGrid').inert=true;
        const base={id:plan.id,score,revision:revision+1};
        let reserved=false;
        try{
          await request('/command',{...base,action:'beginAudio',revision,confirm:true,recipe,size:chosen.size});
          reserved=true;
          status.textContent='Decoding locally…';
          const summary=await analyse(await chosen.arrayBuffer(),binary,limits,p=>{
            status.textContent='Measuring · '+Math.round(p*100)+'%';
          });
          await request('/command',{...base,action:'finishAudio',summary});
          reserved=false;
          await sync();
          if($('library').open)inspect(plan.id);
        }catch(e){
          if(reserved)await request('/command',{...base,action:'discard'}).catch(()=>{});
          await sync();
          if($('library').open){inspect(plan.id);$('feedback').textContent=e.message}
        }finally{$('libraryGrid').inert=false}
      };
      $('authorize').querySelector('h2').textContent='Run this audio scan once?';
      $('authorize').showModal();
    });
    run.disabled=true;
    function choose(f){
      file=f;
      run.disabled=!f||f.size<12||f.size>limits.megabytes*1000000;
      status.textContent=run.disabled?'Choose an audio file up to '+limits.megabytes+' MB.':f.name+' · '+(f.size/1e6).toFixed(2)+' MB';
    }
    input.onchange=()=>choose(input.files[0]);
    pad.ondragover=e=>e.preventDefault();
    pad.ondrop=e=>{e.preventDefault();choose(e.dataTransfer.files[0])};
    return;
  }
  const s=result.summary;
  if(s){
    host.append(el('div',(s.frames/s.rate).toFixed(2)+' s · '+s.rate+' Hz · '+s.channels+' ch'));
    const env=el('div');env.className='audioEnvelope';
    const max=Math.max(...s.envelope)||1;
    for(const v of s.envelope){
      const bar=el('i');bar.style.height=(100*v/max)+'%';env.append(bar);
    }
    for(const at of s.hits){
      const dot=el('span');dot.style.left=(100*at/s.frames)+'%';dot.title=(at/s.rate).toFixed(3)+' s';env.append(dot);
    }
    const grid=el('div');grid.id='readings';
    for(const [name,value] of metrics(s)){
      const cell=el('div',name);cell.append(el('strong',value));grid.append(cell);
    }
    host.append(env,grid);
    s.bands.forEach((v,i)=>{
      const row=el('div',['Low','Mid','High'][i]);row.className='band';
      const bar=el('i');bar.style.width=(100*v)+'%';
      const track=el('span');track.append(bar);row.append(track,(100*v).toFixed(1)+'%');host.append(row);
    });
    host.append(el('p',s.count+' transient candidates'+(s.count?' · '+positions(s):'')));
    if(plan.target){
      host.append(el('div','Evidence for “'+notes.find(n=>n.id===plan.target)?.title+'”'));
      button('supportResult','Save support',()=>send('publish',{kind:'support'}));
      if(policy.reasoning.challenges)button('challengeResult','Save challenge',()=>send('publish',{kind:'challenge'}));
    }
    const share=el('input');share.type='checkbox';share.id='shareAudio';
    if(policy.approved){
      const label=el('label');label.append(share,' Allow attaching the summary to future runs without the fingerprint');host.append(label);
    }
    button('saveAudio','Save as conclusion',()=>send('publish',{kind:'conclusion',share:share.checked}));
  }else host.append('Scan reserved. Discard if interrupted.');
  button('discardResult','Discard',()=>send('discard'));
}
