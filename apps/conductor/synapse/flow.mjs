// Render each agent's elapsed intervals against the same session clock.
// Rebuild on discrete state changes only, keeping the lane buttons stable.
export function lanes(host,select){
  const rows=new Map();
  return (timeline,nodes,plan,focus,at)=>{
    const seen=new Set(nodes.map(n=>n.agent));
    for(const [id,row] of rows)if(!seen.has(id)){row.remove();rows.delete(id)}
    for(const node of nodes){
      const id=node.agent;
      let button=rows.get(id);
      if(!button){
        button=document.createElement('button');
        button.append(document.createElement('b'),document.createElement('canvas'),document.createElement('span'));
        button.onclick=()=>select(id);
        rows.set(id,button);
      }
      const [name,canvas,state]=button.children;
      name.textContent=id;
      const done=node.type==='complete';
      state.textContent=node.waiting?'→ '+node.waiting:done?'Done':node.impact?'Holds '+node.impact:'Active';
      state.style.color=node.waiting?plan.wait.color:done?'#99a9c1':node.impact?'#ff8b76':'#87edd3';
      button.title=id+(node.waiting?' waits for '+node.waiting+' since '+(node.at-node.waitMs)/1000+'s':' · '+state.textContent);
      button.setAttribute('aria-pressed',String(id===focus));
      if(host.children[node.index]!==button)host.insertBefore(button,host.children[node.index]??null);
      const c=canvas.getContext('2d');
      canvas.width=360;canvas.height=28;
      const x=t=>Math.round(t/Math.max(at,1)*360);
      const history=timeline.agents.get(id).history;
      for(let i=0;i<node.count;i++){
        const r=history[i],start=x(r.at),end=x(Math.min(at,history[i+1]?.at??at));
        const stop=r.interval?Math.min(end,x(r.interval.end)):start;
        if(stop>start){
          c.fillStyle=plan.wait.color;c.fillRect(start,11,stop-start,6);
        }
        if(r.type!=='complete'){
          c.fillStyle=r.type==='wait'?plan.handoff.color:plan[r.type].color;
          c.globalAlpha=.72;c.fillRect(stop,7,end-stop,14);c.globalAlpha=1;
        }
        c.fillStyle=plan[r.type].color;c.fillRect(Math.min(start,357),2,3,24);
      }
    }
  };
}
