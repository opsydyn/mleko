const el=(tag,value='')=>{const node=document.createElement(tag);node.textContent=value;return node};
export function phraseMap(host,pair,clock,select){
  host.replaceChildren();
  const {alignment:a,mode,fallback,profiles}=pair;
  const title=el('strong',mode);
  host.append(title);
  if(fallback){
    host.append(el('div','Timing only. No confident phrase pairing.'));return;
  }
  const label=el('div','Estimated roles · '+a.missing[0]+' mix and '+a.missing[1]+' reference passages unpaired');
  const canvas=el('canvas');
  canvas.width=1200;canvas.height=124;
  canvas.setAttribute('aria-label','Phrase connections from mix to reference in recording order');
  const list=el('div');list.className='phraseRows';
  host.append(label,canvas,list);
  const c=canvas.getContext('2d');
  function paint(active){
    c.clearRect(0,0,1200,124);
    for(const [i,rows] of profiles.entries()){
      c.fillStyle='#324059';
      rows.forEach((_,j)=>c.fillRect(j*1200/rows.length,i*108,Math.max(1,1200/rows.length-3),16));
    }
    const draw=p=>{
      const x=1200/profiles[0].length,y=1200/profiles[1].length;
      const left=x*(p.i+.5),right=y*(p.j+.5);
      c.fillStyle=p===active?'#ffe8ac':'#70e3cb';c.fillRect(x*p.i,0,Math.max(1,x-3),16);
      c.fillStyle=p===active?'#ffe8ac':'#f58caf';c.fillRect(y*p.j,108,Math.max(1,y-3),16);
      c.beginPath();c.moveTo(left,16);c.bezierCurveTo(left,75,right,49,right,108);
      c.strokeStyle=p===active?'#ffe8ac':'#8a9eccaa';c.lineWidth=p===active?5:2;c.stroke();
    };
    for(const p of a.pairs)if(p!==active)draw(p);
    if(active)draw(active);
  }
  function play(p){
    select({slot:7,id:'phrase-'+p.i,name:'Phrase loudness',unit:'LUFS',mix:p.mix,ref:p.ref,
      x:p.mix.level,y:p.ref.level,match:p.a+' / '+p.b+' · '+p.score+'%'},true);
  }
  canvas.onclick=e=>{
    const side=e.offsetY<canvas.clientHeight/2?0:1;
    const pos=Math.floor(e.offsetX/canvas.clientWidth*profiles[side].length);
    const p=a.pairs.find(p=>(side?p.j:p.i)===pos);
    if(p)play(p);
  };
  for(const p of a.pairs){
    const button=el('button');
    for(const [name,row] of [[p.a,p.mix],[p.b,p.ref]])button.append(el('span',clock(row.at).slice(0,5)+'  '+name));
    button.append(el('small',p.score+'%'));button.onclick=()=>play(p);list.append(button);
  }
  return row=>{
    const active=a.pairs.find(p=>p.mix.at===row.mix.at&&p.ref.at===row.ref.at);
    paint(active);
    Array.from(list.children).forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(a.pairs[i]===active));
      if(active===a.pairs[i]&&(b.offsetTop<list.scrollTop||b.offsetTop+b.offsetHeight>list.scrollTop+list.clientHeight))
        list.scrollTop=b.offsetTop;
    });
  };
}
