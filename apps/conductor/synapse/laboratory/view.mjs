import {parse,restriction,example,report} from './stereo.mjs';
const $=id=>document.getElementById(id);
function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
export function template(){
  $('recipe').hidden=$('kind').value!=='experiment'||!!$('bodyNote').value;
  $('recipe').onclick=()=>{
    $('bodyNote').value=example;
    if(!$('heading').value)$('heading').value='Mono compatibility';
    $('bodyNote').oninput();
  };
}
export function bench(plan,notes,{policy,lab,state,revision},change,inspect){
  const host=$('bench');
  host.replaceChildren();
  host.hidden=plan.kind!=='experiment';
  if(host.hidden)return;
  const button=(id,label,action)=>{
    const b=element('button',label);
    b.id=id;b.onclick=action;host.append(b);
  };
  const recipe=parse(plan.body);
  const send=(action,args={})=>change({action,id:plan.id,revision,...args});
  const root=notes.find(n=>n.id===plan.target);
  const {used,result}=lab;
  const {frames,runs}=policy.laboratory;
  host.append(element('b','STEREO V1  ·  '+used+' / '+runs+' RUNS'));
  if(['Paused','Running'].includes(state)){host.append('Wait for the team to finish.');return}
  if(result&&result.id!==plan.id){
    button('goResult','Review pending measurement',()=>inspect(result.id));return;
  }
  if(!result){
    const issue=restriction(recipe,policy,used);
    if(issue){host.append(issue);return}
    const detail=recipe.hz+' Hz · 0–'+recipe.degrees+'° · '+recipe.steps+' steps · '+recipe.frames+' / '+frames+' frames. Minimum mono RMS retention '+recipe.minimum+'%.';
    host.append(element('div',detail));
    button('runTest','Review test',()=>{
      $('parameters').textContent=detail+' This uses run '+(used+1)+' of '+runs+'.';
      $('abortTest').onclick=()=>$('authorize').close();
      $('allowTest').onclick=()=>{
        $('authorize').close();
        send('execute',{confirm:true,recipe:plan.body});
      };
      $('authorize').showModal();
    });
    return;
  }
  host.append(element('b',(result.passed?'PASS':'FAIL')+' · '+result.worst+'% minimum mono RMS'));
  const meter=element('div','');
  meter.className='meter';meter.style.setProperty('--floor',recipe.minimum+'%');
  for(const p of result.points){
    const bar=element('i','');
    bar.style.height=p.percent+'%';
    bar.style.background=p.percent>=recipe.minimum?'#71e3cd':'#fe987f';
    bar.title=p.angle+'° · '+p.percent+'%';meter.append(bar);
  }
  const details=element('details','');
  details.append(element('summary','0–'+recipe.degrees+'° · '+recipe.minimum+'% threshold · All readings'),element('pre',report(plan.body,result)));
  host.append(meter,details);
  if(root){
    host.append(element('p','How does this affect “'+root.title+'”?'));
    button('supportResult','Save support',()=>send('publish',{kind:'support'}));
    if(policy.reasoning.challenges)button('challengeResult','Save challenge',()=>send('publish',{kind:'challenge'}));
  }else host.append(element('p','Standalone test. Link a plan to a conclusion to save evidence.'));
  button('discardResult','Discard',()=>send('discard'));
}
