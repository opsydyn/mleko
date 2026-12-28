import {Command,jobs} from './command.mjs';
const $=id=>document.getElementById(id);
const set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};

export function consolePanel(source,engine,title,save,say){
  const pool=new Command(source,engine);
  pool.assign('Builder','flow');
  pool.pause('Builder',true);
  pool.assign('Verifier','review','Builder');
  pool.assign('Scribe','review','Verifier');
  let selected='Builder',routing=false,last=performance.now(),revision=-1,dirty=true;
  let stopped=false;
  const buttons=new Map();
  const status=w=>w.paused?'Paused':!w.task?'Idle':w.task.after?'Waiting':
    Math.floor(100*w.task.cursor/Math.max(1,w.task.total))+'%';
  function select(id){
    if(!id)return;
    if(routing&&id!==selected){
      pool.redirect(selected,id);
      routing=false;
    }
    selected=id;
  }
  function act(fn){
    try{fn()}catch(e){say(e.message)}
    dirty=true;
    refresh();
  }
  $('pool').replaceChildren();
  for(const w of pool.workers.values()){
    const b=document.createElement('button');
    b.append(w.name,document.createElement('small'));
    b.onclick=()=>act(()=>select(w.name));
    buttons.set(w.name,b);$('pool').append(b);
  }
  set('sourceTrace',title+' · '+source.rows.length+' events');
  $('job').replaceChildren(...Array.from(jobs,([id,label])=>new Option(label,id)));
  $('job').onchange=refresh;
  $('assign').onclick=()=>act(()=>pool.assign(selected,$('job').value,$('after').value));
  $('suspend').onclick=()=>act(()=>pool.pause(selected,!pool.worker(selected).paused));
  $('redirect').onclick=()=>act(()=>{routing=!routing});
  $('resolve').onclick=()=>act(()=>{routing=false;selected=pool.resolve()});
  $('audit').onclick=()=>save(pool.log.serialize(),'Command.jsonl');
  $('reports').onclick=()=>save(JSON.stringify(pool.reports,null,2),'Reports.json');
  function refresh(){
    const w=pool.worker(selected),t=w.task;
    if(!t)routing=false;
    const busy=[];
    for(const a of pool.workers.values()){
      const b=buttons.get(a.name);
      b.setAttribute('aria-pressed',String(a===w));
      b.lastChild.textContent=status(a)+(a.task?' · #'+a.task.id:'');
      b.disabled=routing&&a!==w&&!!(a.paused||a.task);
      if(a.task)busy.push(a.name);
    }
    const root=pool.analyse().bottleneck;
    $('resolve').hidden=!root;
    if(root){
      const worker=pool.worker(root.agent);
      const boosted=worker.task.boost&&!worker.paused;
      $('resolve').disabled=boosted;
      set('resolve',(boosted?'Prioritising ':worker.paused?'Resume & prioritise ':'Prioritise ')+root.agent+' · '+root.impact+' waiting');
    }
    set('operator',selected);
    set('suspend',w.paused?'Resume agent':'Pause agent');
    set('assignment',t?'#'+t.id+' · '+jobs.get(t.kind)+' · '+status(w):w.paused?'Paused · no assignment':'Ready for work');
    $('progress').value=t?t.cursor/Math.max(1,t.total):0;
    $('newJob').hidden=!!t;
    $('redirect').hidden=!t;
    set('redirect',routing?'Cancel redirect':'Redirect task');
    const review=$('job').value==='review';
    $('after').hidden=$('afterLabel').hidden=!review;
    if($('after').dataset.ids!==busy.join()){
      const prev=$('after').value;
      $('after').replaceChildren(...busy.map(name=>new Option(name,name)));
      if(busy.includes(prev))$('after').value=prev;
      $('after').dataset.ids=busy.join();
    }
    $('assign').disabled=w.paused||review&&!busy.length;
    set('hint',routing?'Select an idle agent on the network to move this task.':
      t?.after?'Waiting for report #'+t.after.id+'.':
      t?'Redirect preserves progress. Pausing stays with the agent.':
      review&&!busy.length?'Start a report on another agent first.':'Select a node or choose an agent above.');
    $('reports').disabled=!pool.reports.length;
    set('outputs',pool.reports.slice(-5).reverse().map(r=>'#'+r.id+' '+r.worker+' · '+jobs.get(r.kind)+'\n'+
      (r.entries.length?r.entries[0].join(' · ')+' '+r.units:'No matches')).join('\n\n')||'Completed reports will appear here.');
    const row=pool.log.rows.at(-1);
    set('latest',row.agent+' / '+row.summary);
  }
  for(const id of ['pool','station','resolve'])$(id).inert=false;
  refresh();
  return {
    source,
    pick:id=>!stopped&&act(()=>select(id)),
    cancel:()=>act(()=>{routing=false}),
    resume(){last=performance.now();dirty=true},
    invalidate(){dirty=true},
    frame(now,draw,plan,motion,still,cue){
      if(!stopped&&now-last>=250){
        try{pool.tick(Math.round(now-last))}
        catch(e){
          stopped=true;
          for(const id of ['pool','station','resolve'])$(id).inert=true;
          say(e.message);
        }
        last=now;
        if(!still||[...pool.workers.values()].some(w=>w.task&&!w.paused&&!w.task.after))dirty=true;
      }
      const changed=revision!==pool.log.rows.length;
      if(changed&&revision>=0)cue(pool.log.rows.at(-1));
      revision=pool.log.rows.length;
      if(dirty||changed)refresh();
      if(still&&!dirty&&!changed)return;
      dirty=false;
      const nodes=pool.log.snapshot(pool.at);
      engine.analyse(nodes);
      for(const node of nodes){
        const w=pool.worker(node.agent);
        node.status=status(w);
        node.progress=w.task?w.task.cursor/Math.max(1,w.task.total):0;
      }
      draw(nodes,plan,pool.at+Math.max(0,now-last),motion,selected,still);
    }
  };
}
