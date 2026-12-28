// Fixed positions by spawn order keep branches stable on seeks. Each strand
// is a projected 3D curve. All oscillators use the same timeline position.
const tau=2*Math.PI, {sin,cos,min,max}=Math;
const base=[[.5,.51],[.207,.32],[.745,.207],[.859,.596],[.604,.828],[.174,.731]];
function point(i){
  if(i<6)return base[i];
  const a=(i-6)*2.39996, r=.25+.18*((i*17)%11)/10;
  return [.5+r*cos(a),.51+r*sin(a)];
}
export function stage(canvas,engine,choose){
  const c=canvas.getContext('2d',{alpha:false});
  let points=[],w,h,unit;
  function fit(){
    const d=min(devicePixelRatio,2);
    w=canvas.clientWidth;h=canvas.clientHeight;
    if(canvas.width!==Math.floor(w*d)||canvas.height!==Math.floor(h*d)){
      canvas.width=w*d;canvas.height=h*d;c.setTransform(d,0,0,d,0,0);
    }
    unit=min(w/1000,h/640);
  }
  function dot(x,y,r,color,a=1){
    c.globalAlpha=a;c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }
  function haze(x,y,r,color,a){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color+'00');
    c.globalAlpha=a;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function line(color,alpha,width=1){
    c.strokeStyle=color;c.lineWidth=width;c.globalAlpha=alpha;c.stroke();
  }
  function link(a,b,t,drive){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len;
    const gradient=c.createLinearGradient(a.x,a.y,b.x,b.y);
    gradient.addColorStop(0,a.color);gradient.addColorStop(1,b.color);
    const spread=unit*(28+24*drive+9*b.energy);
    const at=(s,k)=>{
      const f=sin(s*Math.PI);
      const shift=spread*f*(.65*sin(6*s+t*.45+b.index)+k*.65*cos(5*s-t*.45+b.index)+.22*sin(8*s+k*3+t));
      return [a.x+s*dx+shift*nx,a.y+s*dy+shift*ny];
    };
    for(let i=0;i<27;i++){
      const k=i/13-1;
      c.beginPath();
      for(let j=0;j<=46;j++)c.lineTo(...at(j/46,k));
      line(gradient,(.13+.16*(1-Math.abs(k)))*(b.type==='complete'?.48:1),.68);
    }
    for(let i=0;i<47;i++){
      const s=(i*.618+t*.064)%1;
      dot(...at(s,sin(i*42)),.55+(.6+.4*sin(i)),b.color,.4+.4*cos(11*s+i));
    }
    if(b.energy>.001){
      const [x,y]=at(b.flow,0);
      haze(x,y,21,b.color,b.energy*.8);dot(x,y,2.7,'#fff6df',min(1,b.energy*3));
    }
  }
  function orb(p,t,drive){
    const {x,y,r,color,energy,bend,index}=p, hero=index===0;
    const alt=hero?'#c298ff':color;
    c.save();c.translate(x,y);
    haze(0,0,r*2.15,color,.105+.06*energy);
    c.rotate(.28*sin(t*.31+index)+index*1.3-.46);
    // A ribbed latitude mesh on a twisting, breathing ellipsoid.
    const count=Math.floor((hero?72:31)*p.density);
    for(let i=0;i<count;i++){
      const u=i/count*tau,phase=t*.49+index;
      const tilt=.75+.98*sin(u+phase*.31);
      const ct=cos(tilt),st=sin(tilt);
      c.beginPath();
      for(let j=0;j<=90;j++){
        const v=j*tau/90;
        const f=r*(.85+.11*sin(u*3+phase)+(.11+.045*bend)*sin(3*v+u*2+phase)*drive+.055*cos(5*v-u+phase));
        const X=f*cos(v),Y=f*sin(v)*ct,Z=f*sin(v)*st;
        const rot=u*.5+.28*sin(u*2+phase);
        const k=1+Z/(r*5);
        c.lineTo((X*cos(rot)-Y*sin(rot))*k,(X*sin(rot)+Y*cos(rot))*k);
      }
      line(i<count*.52?color:alt,hero?.24:.33,hero?.82:.7);
    }
    for(let i=0;i<(hero?460:110);i++){
      const a=i*2.399+t*.12,d=r*(1.17+.13*sin(i*31.7+t)+.095*cos(i*15+a*4));
      dot(cos(a)*d,sin(a)*d,i%19?.7:1.55,i%7?color:'#fff4df',.27+.2*sin(i+t));
    }
    if(hero||p.chosen){
      c.setLineDash([1,5]);c.beginPath();c.arc(0,0,r*1.37,0,tau);line(color,.4);c.setLineDash([]);
      c.beginPath();c.arc(0,0,r*1.37,-1.7,-1.7+tau*p.load);line(color,.72,1.3);
    }
    if(hero&&energy>0&&[2,3,6].includes(p.mode)){
      // The root has no parent link. Show outgoing and returning wavefronts here.
      c.beginPath();c.arc(0,0,r*(.25+1.6*p.flow),0,tau);
      line(color,Math.sqrt(energy)*.9,1.8);
    }
    c.restore();
    // Luminous kernel and fine concentric rings.
    haze(x,y,r*.58,color,.45);
    const q=r*(.135+.04*energy);
    for(let i=1;i<=3;i++){c.beginPath();c.arc(x,y,q*(1+i*.36),0,tau);line(i===3?alt:color,.72/i)}
    dot(x,y,q,color);dot(x,y,q*.67,'#fff8e6',.82);
    if(p.mode===5)for(let i=0;i<21;i++){
      const a=i*2.4,d=r*(1.2+energy*sin(i)*.45);
      c.beginPath();c.moveTo(x+d*cos(a),y+d*sin(a));c.lineTo(x+d*1.35*cos(a+.05),y+d*1.35*sin(a+.05));line(color,energy);
    }
  }
  function arrow(a,b,color,phase,wait){
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d<a.r+b.r)return;
    const bend=min(d*.25,unit*92);
    const pos=s=>[a.x+dx*s-dy/d*bend*4*s*(1-s),a.y+dy*s+dx/d*bend*4*s*(1-s)];
    c.save();
    if(wait)c.setLineDash([4,6]);
    c.beginPath();
    for(let i=0;i<=60;i++)c.lineTo(...pos(i/60));
    line(color,.73,1.5);
    c.setLineDash([]);
    const [x,y]=pos(.5),[u,v]=pos(.51);
    c.translate(x,y);c.rotate(Math.atan2(v-y,u-x));
    c.beginPath();c.moveTo(-6,-5);c.lineTo(1,0);c.lineTo(-6,5);line(color,1,2);
    c.restore();
    const [px,py]=pos(phase);
    haze(px,py,15,color,.75);dot(px,py,2.5,color);
  }
  function draw(nodes,plan,at,drive,focus,still){
    fit(); if(!w||!h)return;
    const t=still?0:at*.001;
    c.globalCompositeOperation='source-over';c.globalAlpha=1;c.fillStyle='#060c1a';c.fillRect(0,0,w,h);
    c.globalCompositeOperation='lighter';
    haze(w*.46,h*.48,w*.52,'#143057',.36);
    for(let i=0;i<740;i++){
      const x=(i*.61803398%1)*w,y=(i*.75487766%1)*h;
      dot(x,y,i%17?.55:1,'#93c4e6',.16+.13*sin(i+t*.48));
    }
    points=nodes.map(n=>{
      // Adaptive graphs grow around the first planner without moving earlier nodes.
      const angle=(n.index-1)*Math.PI/4;
      const [a,b]=n.radial&&n.index?[.5+.37*cos(angle),.5+.33*sin(angle)]:point(n.index);
      const route=n.waiting?plan.wait:n.type==='wait'?plan.handoff:plan[n.type];
      const pose=engine.pose(route,still||(!n.waiting&&n.type==='wait')?route.ms:n.waiting?n.waitMs:n.age,n.load);
      const r=unit*(n.index===0?102:37+6*sin(13*n.index))*pose.scale*(nodes.length>9?.72:1);
      return {...n,...pose,mode:route.mode,color:route.color,chosen:n.agent===focus,r,
        x:w*a+unit*7*sin(.39*t+n.index),y:h*b+unit*8*cos(.51*t+n.index*2)};
    });
    const map=new Map(points.map(n=>[n.agent,n]));
    for(const n of points)if(n.parent)link(map.get(n.parent),n,t,drive);
    for(const n of points)for(const id of n.inputs??[]){
      const a=map.get(id),pending=n.pending.includes(id);
      link(a,n,t,drive);
      arrow(a,n,pending?plan.wait.color:plan.handoff.color,still?.5:(t*.35)%1,pending);
    }
    for(const n of points){
      if(n.waiting)arrow(n,map.get(n.waiting),plan.wait.color,still?.5:(n.waitMs/plan.wait.ms)%1,true);
      if(n.transfer&&at-n.transfer.at<plan.handoff.ms){
        const pose=engine.pose(plan.handoff,at-n.transfer.at,n.load);
        arrow(n,map.get(n.transfer.target),plan.handoff.color,still?.5:pose.flow,false);
      }
    }
    for(const n of points){
      orb(n,t,drive);
      if(n.status){
        c.beginPath();c.arc(n.x,n.y,n.r*1.35,-tau/4,-tau/4+tau*n.progress);
        line('#87f1d8',1,3);
      }
      if(n.impact&&!n.waiting){
        c.beginPath();c.arc(n.x,n.y,n.r*1.52,0,tau);line('#ff937c',.85,1.5);
      }
    }
    c.globalCompositeOperation='source-over';
    for(const n of points){
      if(nodes.length>9&&!n.chosen)continue;
      c.font=(w<570?'11':'13')+'px system-ui';c.textBaseline='middle';
      const label=n.caption??n.agent;
      const text=(label.length>17?label.slice(0,15)+'…':label)+(n.status?' · '+n.status:'');
      const len=c.measureText(text).width+29;
      const x=max(6,min(w-len-6,n.x-len/2)),y=min(h-17,n.y+n.r*1.35+15);
      n.box=[x,y,len];
      c.globalAlpha=.88;c.fillStyle='#080e1f';c.beginPath();c.roundRect(x,y-12,len,24,7);c.fill();
      if(n.chosen)line(n.color,.8);
      dot(x+10,y,3,n.color);c.fillStyle='#fff4e3';c.fillText(text,x+19,y);
    }
    c.globalAlpha=1;
  }
  const hit=e=>points.slice().reverse().find(p=>Math.hypot(e.offsetX-p.x,e.offsetY-p.y)<max(p.r*1.3,17)||
    (p.box&&Math.abs(e.offsetY-p.box[1])<14&&e.offsetX>=p.box[0]&&e.offsetX<p.box[0]+p.box[2]));
  canvas.onclick=e=>choose(hit(e)?.agent);
  canvas.onpointermove=e=>canvas.style.cursor=hit(e)?'pointer':'default';
  return draw;
}
