// The two fields use local musical time. Their shared ribbon is sampled
// between the two moving centres. Every vertex can be reconstructed on seek.
export function createCarbonArt(canvas,keyName) {
  const c=canvas.getContext('2d',{alpha:false});
  const {min,max,sin,cos,abs,PI,pow,exp}=Math, tau=2*PI;
  const rnd=n=>{const q=sin(n*73.419+1.183)*8311.754;return q-Math.floor(q)};
  const dust=Array.from({length:2600},(_,i)=>[rnd(i),rnd(i+2800),rnd(i+5900),rnd(i+9100)]);
  const angles=Array.from({length:161},(_,i)=> {
    const t=tau*i/160;
    return [t,cos(t),sin(t),cos(2*t),sin(2*t),cos(3*t),sin(3*t),cos(5*t),sin(5*t)];
  });
  let w=0,h=0,r=0,x,y,scale,compact;
  function resize(){
    w=canvas.clientWidth; h=canvas.clientHeight;
    compact=w<=700;
    scale=min(2,devicePixelRatio||1);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    x=w*.5; y=h*(compact ? .535 : .53);
    r=min(w*(compact ? .154 : .131),h*(compact ? .25 : .311));
  }
  function gradient(x0,y0,x1,y1,stops){
    const g=c.createLinearGradient(x0,y0,x1,y1);
    for(const [u,v] of stops)g.addColorStop(u,v);
    return g;
  }
  function bloom(px,py,rx,ry,col,opacity) {
    c.save();c.translate(px,py);c.scale(rx,ry);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,col);g.addColorStop(1,col+'00');
    c.globalAlpha=opacity;c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  function orb(x,y,r,col,alpha=1){
    c.globalAlpha=alpha;c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=col;c.fill();
  }
  function ring(r,col,alpha,width,start=0,end=tau){
    c.globalAlpha=alpha;c.beginPath();c.arc(0,0,r,start,end);c.strokeStyle=col;c.lineWidth=width;c.stroke();
  }
  // Each layer is a deterministic function of the local beat and the
  // current post-strip light level. Scrubbing never replays stale particles.
  function drawPart(motion,ink,value,mag,beat,role){
    if(value<.004 || motion==='none')return;
    // A gentle power curve keeps quieter layers legible without
    // creating a visible floor during silence.
    value=pow(value,.68);
    const p=beat*.43+role*1.7;
    c.save();
    c.strokeStyle=ink;c.fillStyle=ink;
    if(motion==='veil'){
      // Fine folded silk, hanging from the upper vocal contour.
      c.rotate(.5*sin(p*.26));
      const lines=compact?13:26;
      for(let j=0;j<lines;j++){
        const q=j/lines-.5;
        c.globalAlpha=value*(.23+.18*cos(q*7));
        c.lineWidth=.7;
        c.beginPath();
        for(let h=0;h<=80;h++){
          const u=h/40-1;
          const curl=sin(4.5*u+p+.9*q);
          const z=cos(4.5*u+p+q);
          const len=1.3-.28*u*u+q*.36;
          const t=u*1.59+q*.3+curl*.15;
          c.lineTo(mag*len*sin(t),-mag*(len*.68+value*.42*z)*cos(t)+mag*.24*q);
        }
        c.stroke();
      }
    }else if(motion==='sparks'){
      // Trails radiate with percussion and contract between attacks.
      c.rotate(p*.14);
      const count=compact?46:128;
      for(let j=0;j<count;j++){
        const [a,b,d,k]=dust[j+role*173];
        const age=(b+beat*(.35+.42*k))%1;
        const t=tau*a+.4*age;
        const len=mag*(.55+age*(.55+value*.85));
        const tip=len+mag*value*(.048+.28*d*d)*(1-age);
        const dx=cos(t),dy=.81*sin(t);
        c.lineWidth=.6+1.4*k*value;
        c.globalAlpha=min(1,2.1*value*(1-age)*(.6+.48*d));
        c.beginPath();c.moveTo(len*dx,len*dy);c.lineTo(tip*dx,tip*dy);c.stroke();
        c.fillRect(tip*dx-1,tip*dy-1,1+1.9*k,1+1.9*k);
      }
    }else if(motion==='rings'){
      c.rotate(.3*sin(p*.65));
      c.scale(1,.84+.08*cos(p));
      for(let j=0;j<7;j++){
        const q=j/7;
        const radius=mag*(.55+value*.29+q*(.38+.33*value));
        const theta=p*(.25+q*.3)+q*3;
        ring(radius,ink,value*(.87-.64*q),j===1?2.15:.92,theta,theta+5.1-q*1.2);
        ring(radius,ink,value*(.54-.26*q),1,theta-.75,theta-.66);
      }
    }else if(motion==='threads'){
      // A sheaf of crossing elliptical orbits viewed at an angle.
      for(let j=0;j<14;j++){
        const q=j/13;
        c.globalAlpha=value*(.15+.33*q);
        c.lineWidth=q>.9?1.3:.6;
        c.beginPath();
        c.ellipse(0,0,mag*(1.04+.38*value+.13*q),mag*(.22+.47*q),
                  .5*sin(p*.39)+q*(.5+value*.48),0,tau);
        c.stroke();
      }
    }
    c.restore();
  }
  // A strand travels from each contributing record into a shared knot.
  // Its position follows the source weights while brightness follows the
  // post-strip signal, including mute, solo, ducking and visual depth.
  function weave(frame,inks,palette,ax,bx,drift){
    const {scene,lights}=frame.stems, mid=(ax+bx)*.5;
    const t=(frame.a.beat+frame.b.beat)*.35;
    c.save();
    for(let role=0;role<4;role++){
      const energy=[lights[role]*frame.gainA,lights[role+4]*frame.gainB];
      const value=pow(min(1,Math.hypot(...energy)),.49);
      if(value<.01)continue;
      const ink=palette[role], angle=t*.79+role*PI*.5;
      const bias=scene.weights[role+4]-scene.weights[role];
      const cx=mid+r*(.22*cos(angle)+bias*.21);
      const cy=y+r*(.21*sin(angle*1.17)+.22*(role-1.5));
      for(let i=0;i<2;i++){
        if(energy[i]<.0001)continue;
        const level=pow(energy[i],.52);
        const ox=i?bx:ax,oy=y+(i?drift:-drift);
        const g=gradient(ox,oy,cx,cy,[[0,inks[i]+'00'],[.34,inks[i]],[.84,ink],[1,'#fff2e5']]);
        const lift=r*(.42+.34*level)*(role%2?-1:1);
        const p=angle+.54*(i?frame.b.beat:frame.a.beat);
        const curve=(u,q)=>{
          const arc=sin(PI*u);
          const wave=arc*(.75*sin(5.5*u+p)+.44*cos(2*u-p*.43)+q*.47*sin(u*9-p));
          return [ox+(cx-ox)*u,oy+(cy-oy)*u+lift*wave];
        };
        const n=compact?6:12;
        c.strokeStyle=g;
        for(let j=-n;j<=n;j++){
          const q=j/n;
          c.globalAlpha=level*(j===0?.89:.09+.16*(1-q*q));
          c.lineWidth=j===0?1.25:.64;
          c.beginPath();
          for(let a=0;a<=56;a++)c.lineTo(...curve(a/56,q));
          c.stroke();
        }
        // Pulse along the curve from the playing source, once per beat.
        const beat=i?frame.b.beat:frame.a.beat;
        const pulse=beat-Math.floor(beat);
        for(let j=0;j<13;j++){
          const u=pulse-j*.011;
          if(u>0)orb(...curve(u,0),(.35+level*1.55)*(1-j/16),ink,level*(1-j/13));
        }
      }
      const size=max(1.4,r*(.022+.033*value));
      bloom(cx,cy,size*6,size*6,ink,value*.58);
      c.save();c.translate(cx,cy);
      ring(size*1.9,ink,value*.9,1,angle,angle+4.55);
      orb(0,0,size,ink,value);
      orb(0,0,size*.52,'#fffbe8',value);
      c.restore();
    }
    c.restore();
  }
  function draw(frame,inks,settings,palette){
    if(!r)return;
    const {a,b,mix,scatter,pull,flash}=frame;
    const time=(a.beat+b.beat)*.15;
    const shift=(mix-.5)*r*.3;
    const merge=frame.merge??0;
    const d=w*((compact ? .25 : .227)-.054*pull+.017*scatter)*(1-.64*merge);
    const radius=[r*(1.05-.17*mix),r*(.88+.17*mix)];
    const ax=x-d-shift, bx=x+d-shift;
    const drift=r*.12*sin(time*.83+.3)*(1-pull);
    const colA=inks[0],colB=inks[1];
    c.setTransform(scale,0,0,scale,0,0);
    c.globalCompositeOperation='source-over';c.globalAlpha=1;
    c.fillStyle='#070c18';c.fillRect(0,0,w,h);
    c.globalCompositeOperation='lighter';
    bloom(ax,y,r*1.92,r*1.54,colA,.108+.045*flash);
    bloom(bx,y,r*1.92,r*1.54,colB,.10+.045*flash);
    bloom(x,y,d,r*.7,'#9162d3',.045+pull*.1);
    for(let i=0;i<530;i++){
      const [u,v,z,k]=dust[i],dy=(v-.5)*r*3;
      const size=.4+z*1.12;
      c.globalAlpha=(.05+.36*k*k)*max(0,1-abs(dy)/(r*1.56));
      c.fillStyle=u<.5?colA:colB;
      c.fillRect(u*w,y+dy,size,size);
    }
    // Two opposing currents, each twisting across the other's centre.
    const ribbon=gradient(0,0,w,0,[[0,colA+'06'],[.1,colA],[.36,colA],[.5,'#d5b3ff'],[.64,colB],[.9,colB],[1,colB+'06']]);
    c.strokeStyle=ribbon;
    const lines=compact?58:92;
    const impact=(a.hit+b.hit)*.5;
    for(let j=0;j<lines;j++){
      const z=j/(lines-1),q=z*2-1, k=sin(z*4.7+time*.31);
      c.lineWidth=.62+.25*k*k;
      c.globalAlpha=(.075+.087*pull+.035*impact)*(.80+.42*k*k);
      c.beginPath();
      for(let p=0;p<=186;p++){
        const xx=p*w/186, u=(xx-ax)/(2*d), v=(u-.5)*2;
        const out=max(0,abs(v)-.7);
        const taper=exp(-out*out*1.72);
        const driftA=sin(a.beat*.42+u*10+q*1.5);
        const driftB=sin(b.beat*.39-u*8+q*1.25+1.2);
        const wave= .47*sin(v*5.4+time*.51+q*1.21)+.27*sin(v*8.8-q*2.7+time*.58)+
          .20*sin(v*2.92-time*.6+z*4.5)+.115*(driftA+driftB)*impact;
        const twist=q*(.22+.24*cos(v*5-time*.71))+.16*k*sin(v*4.3+z*5.22+time);
        const amp=(.4+.41*pull+.17*scatter+.18*impact);
        const py=y+r*(taper*(wave*amp+twist*.73)+.07*sin(14*u-4*z+time));
        c.lineTo(xx,py);
      }
      c.stroke();
    }
    function deck(i,px,py,s,other,ink){
      const dir=i?-1:1;
      const strength=i?mix:1-mix, duck=i?frame.duckB:frame.duckA;
      const beat=s.beat, t=beat*.34+1.82*i;
      const air=s.air, pulse=s.hit, bass=s.bass;
      const mag=radius[i]*(1+.066*bass+.04*pulse-.12*duck);
      const layers=settings && frame.stems && s.playing;
      const bright=(.78+strength*.48)*(.92+.24*s.energy)*(layers ? .68 : 1);
      const orbit=1+scatter*.14+other.hit*pull*.055;
      const bend=.19+.135*pull*other.bass+.12*scatter;
      c.save();c.translate(px,py);c.scale(dir,1);c.rotate(-.32+.135*sin(t*.55));
      const sheen=gradient(-mag,-mag,mag,mag,[[0,ink+'42'],[.25,ink],[.39,'#e8faff'],[.52,ink],[.74,ink+'da'],[.91,ink],[1,ink+'07']]);
      c.strokeStyle=sheen;
      // Parametric annulus with a folded, rippling cross-section. The
      // projection keeps the far edge translucent through the near one.
      const count=compact?78:layers?90:128;
      for(let k=0;k<count;k++){
        const f=k/count, z=f*tau, cz=cos(z), sz=sin(z);
        const width=.735+.295*cz+.045*sin(t+.71*z)*s.energy;
        const depth=.39*sz;
        const q=sin(z+t*.65), v=cos(z+t*.65);
        const u=sin(z*2-t*.63),l=cos(z*2-t*.63);
        const p=sin(z*3+t*.92),o=cos(z*3+t*.92);
        const ripple=(.053+air*.066+scatter*.091)*cos(z+t);
        const side=.13*sz+.11*sin(t*.8+z*2);
        c.globalAlpha=bright*(.087+.115*pow(.5+.5*sz,2)+.039*air);
        c.lineWidth=.57+.28*(.5+.5*cz);
        c.beginPath();
        for(let j=0;j<angles.length;j++){
          const [,cx,sy,c2,s2,c3,s3,c5,s5]=angles[j];
          const fold=.112*(s2*v+c2*q)+bend*.64*(s3*l+c3*u)+ripple*(s5*o+c5*p);
          const rr=mag*(width*(orbit+fold)+.042*(c3*v-s3*q));
          const xx=rr*(cx+side*sy)+mag*(depth*.4*s2+.08*cz*c3);
          const yy=rr*(sy*.88+side*.41*cx)+mag*(depth*(.78+.24*c2)+.13*sz*s3);
          c.lineTo(xx,yy);
        }
        c.closePath();c.stroke();
      }
      // Fragments disperse under a scatter cue, then settle on the record.
      c.fillStyle=ink;
      const sparks=compact?510:1060;
      for(let j=0;j<sparks;j++){
        const [u,v,k,m]=dust[j+1020*i];
        const angle=u*tau+t*(.2+k*.14)+.28*sin(v*2+t);
        const len=mag*(.46+v*.82+k*k*(.24+.82*scatter)+.11*sin(3*angle+v*5+t));
        const xx=len*cos(angle),yy=len*sin(angle)*.85+.12*mag*cos(3*angle);
        const size=(.47+1.3*m*m*m)*min(1,r/80);
        c.globalAlpha=(.08+.72*k*k)*bright*(.8+.22*flash);
        c.fillRect(xx,yy,size,size);
      }
      if(layers){
        for(let k=0;k<4;k++){
          const index=4*i+k;
          drawPart(settings[index].motion,palette[k],frame.stems.lights[index],mag,beat,k);
        }
      }
      c.rotate(.32-.135*sin(t*.55));
      // The record label and orbital marker read the local fractional beat.
      const keys=frame.harmony;
      const record=mag*((keys ? .37 : .312)+.035*bass);
      c.globalCompositeOperation='source-over';
      bloom(0,0,record*1.9,record*1.9,'#080f1a',1);
      orb(0,0,record*1.09,'#060e1c',.94);
      ring(record*1.07,ink,.56,1);
      for(let j=0;j<9;j++)ring(record*(.59+.048*j),ink,.085+.16*pow(cos(j*.83+t),2),.85);
      const label=record*(keys ? .61 : .53);
      orb(0,0,label,ink,.96);
      if(keys&&(i?keys.outputB:keys.outputA)>=0){
        // Read both discs clockwise. Relative keys occupy the same fifths slot.
        const key=i?keys.outputB:keys.outputA;
        const slot=key<0?-1:((key+(key>=12?3:0))*7)%12;
        c.save();c.scale(dir,1);
        for(let j=0;j<12;j++){
          const theta=tau*(j/12-.25);
          const selected=j===slot;
          ring(record*.87,selected?'#ffe2a3':ink,selected?1:.51,
            max(1,record*(selected ? .077 : .028)),theta-.15,theta+.15);
        }
        const name=keyName(key);
        c.textAlign='center';c.textBaseline='middle';c.fillStyle='#060f20';c.globalAlpha=1;
        c.font='bold '+max(9,label*(name.length>2 ? .78 : .94))+'px Arial';
        c.fillText(name,0,label*.07,label*1.56);
        c.restore();
      }else{
        ring(label*.76,'#0b1121',.56,1,.8+t,t+3.97);
        ring(label*.63,'#0b1121',.79,1.24,-2+t,t+.7);
        orb(0,0,label*.31,'#071021');orb(0,0,max(1,label*.092),'#fff4e0');
      }
      const turn=beat*tau/4-PI*.54;
      ring(record*1.18,ink,.48,1,turn-.91,turn);
      const mx=record*1.18*cos(turn),my=record*1.18*sin(turn);
      bloom(mx,my,9,9,ink,.56);orb(mx,my,max(2,mag*.018),ink);
      c.restore();
    }
    // The two fields close around a common centre on the arrival beat.
    // Keep the labels separate even when their surrounding contours merge.
    if(merge>0){
      bloom(x-shift,y,r*1.4,r*1.08,'#fff1cb',merge*.32);
      c.save();c.translate(x-shift,y);
      for(let k=0;k<11;k++)ring(r*(.58+.048*k+1.6*(1-merge)),'#ffe5c1',merge*(.26-.021*k),1.2);
      c.restore();
    }
    if(frame.stems?.scene && palette)weave(frame,inks,palette,ax,bx,drift);
    deck(0,ax,y-drift,a,b,colA);
    deck(1,bx,y+drift,b,a,colB);
    c.globalCompositeOperation='source-over';c.globalAlpha=1;
  }
  return {draw,resize};
}
