// Draw a bundle of filaments sweeping around the empty centre. Each
// strand has its own angular phase, radial bend and depth. The opening
// responds to Blood's anticipation/gap/ripple envelopes in musical time.
export function createRestArt(canvas, heart) {
  const ctx = canvas.getContext('2d',{alpha:false});
  const {cos,sin,PI,exp,hypot,min,max,pow} = Math;
  const tau=2*PI;
  let w,h,r,cx,cy,scale;
  const seed=(i)=>{const n=sin(i*37.719+78.23)*43758.54;return n-Math.floor(n)};
  const mote = Array.from({length:2300},(_,i)=>[seed(i),seed(i+2000),seed(i+7000),seed(i+10000)]);
  function resize(){
    w=canvas.clientWidth; h=canvas.clientHeight;
    scale=min(2,devicePixelRatio || 1);
    canvas.width=Math.round(w*scale); canvas.height=Math.round(h*scale);
    cx=w/2;
    const mobile = matchMedia('(max-width:690px)').matches;
    cy=h*(mobile?.47:.5);
    r=mobile ? min(w*.138, (h-170)*.202) : min(w*.087,h*.158);
    r=max(40,r);
    heart.style.setProperty('--size', (r*1.59)+'px');
  }
  function bloom(x,y,rx,ry,colour){
    ctx.save();
    ctx.translate(x,y);ctx.scale(rx,ry);
    const grad=ctx.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,colour);grad.addColorStop(1,'#0000');
    ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function orbit(x,y,rad,fill){
    ctx.beginPath();ctx.arc(x,y,rad,0,tau);ctx.fillStyle=fill;ctx.fill();
  }
  function draw({beat,band,anticipation:pull,gap,ripple,low,air,body,hit,armed,phase}){
    if(!w || !h)return;
    const t = beat*0.24;
    const heat = min(1,body*4);
    const flux = min(1,air*15);
    const size = 1 + min(.08,low*.4) + pull*.085 + ripple*.12;
    const bend = band==='kick' ? .45 : band==='accent' ? 1.78 : .98;
    const palette = armed?'#89f8e5':'#ffa173';
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.fillStyle='#080e1b';ctx.fillRect(0,0,w,h);
    ctx.translate(cx,cy);
    ctx.globalCompositeOperation='lighter';
    bloom(0,0,r*5,r*3.25,'#13234791');
    bloom(-r*2,-r*.7,r*3.5,r*2,'#0537584d');
    bloom(r*1.45,r*.44,r*3,r*2.6,'#42143247');
    // Fine grains over a quiet, calibrated field.
    ctx.fillStyle='#9ebed5';
    for(let i=0;i<550;i++){
      const [a,b,c,d]=mote[i];
      const x=w*(a-.5),y=h*(b-.5)*.84;
      ctx.globalAlpha=(.07+.45*d*d)*Math.max(0,1-Math.abs(y/h)*2.7);
      ctx.fillRect(x,y,.4+1.1*c,.4+1.1*c);
    }
    ctx.globalAlpha=1;
    const wing=ctx.createLinearGradient(-w*.53,0,w*.53,0);
    for (const [s,col] of [[0,'#1f567007'],[.09,'#5ab8d9'],[.24,'#80e5e4'],[.43,'#4593b3'],[.55,'#7e547d'],[.69,'#faa791'],[.86,'#ffa16f'],[1,'#ff8c7008']])wing.addColorStop(s,col);
    ctx.strokeStyle=wing;
    // Waves enter from both edges and separate around the aperture.
    const lines=w>800?88:64;
    for(let line=0;line<lines;line++){
      const z=line/(lines-1),v=(z-.5)*2;
      const offset=sin(5*z+.7*t);
      ctx.beginPath();
      for(let p=-125;p<=125;p++){
        const x=p/248*w, u=x/r;
        const distance=Math.abs(u);
        const y= (.58*v+ .39*sin(1.6*u+2.85*z+.32*t)+.22*cos(2.55*u-4.1*z+t*.21)+
          .07*sin(u*5.3+2*t+8*z)*flux + .30*sin(u*.84+t*.6+z*6.5)+.12*offset);
        const spread=exp(-u*u*.23);
        const f=(1+.18*heat+ripple*.4)*min(1,1.9*exp(-u*u*.032));
        const arc=v>0?1:-1;
        const yy = y*f*(1-.45*spread) + spread*(v*1.45+arc*(1.22+.22*pull)) +
          .2*offset*sin(t*.5+u*1.6) + ripple*.9*sin(distance*3-phase*9)*exp(-distance*.25);
        ctx.lineTo(x,r*yy);
      }
      ctx.globalAlpha=(.08+.12*pow(sin(z*10+.24*t),4)+.1*heat)*(.42+.58*sin(z*PI));
      ctx.lineWidth=.65+z*.38;
      ctx.stroke();
    }
    ctx.globalAlpha=1;
    const hole = r*(.87+.14*gap-.11*ripple);
    // The near edge is warm, the reverse is icy. A small rotation
    // changes the ridges with the chosen band and the measured phrase.
    ctx.save();
    ctx.rotate(-.19+.09*sin(t*.37)+.15*(bend-1));
    const tint=ctx.createLinearGradient(-r*2,-r*1.6,r*2,r*1.6);
    tint.addColorStop(0,'#69cee7');tint.addColorStop(.24,'#91f9ef');tint.addColorStop(.44,'#8874a0');
    tint.addColorStop(.64,'#ed7982');tint.addColorStop(.84,'#ffb073');tint.addColorStop(1,'#ffd8a6');
    ctx.strokeStyle=tint;
    const count=w>700?178:112;
    const flow = .4*t+.7*bend;
    for(let k=0;k<count;k++){
      const q=k/count;
      const z=q*tau;
      const density=.5+.5*sin(z*3+1+t*.2);
      const front=cos(z-flow*.25);
      const radius = (.86-.65*cos(z))*(.88+.11*size);
      const a = .2*sin(z+flow)*size;
      ctx.beginPath();
      const N=192;
      for(let j=0;j<=N;j++){
        const u=tau*j/N;
        const lobe = .34*sin(3*u+z+flow)+.17*sin(5*u-2*z+flow*.65)+
          (.08+.06*flux)*cos(8*u+z*2-t*.42);
        const depth= (radius*(.86+lobe*.8)+a*.42)*size;
        const rad = hole + r*(depth+.08*sin(2*u+z*4+t*.43)+.1*ripple*cos(6*u+z*2));
        const turn = u+.21*sin(2*u+z-t*.3)+.39*sin(z)*cos(u+flow*.5);
        const fold= .32*sin(z+2*u+t*.24);
        const x=cos(turn)*(rad+r*radius*(.29+fold));
        const y=sin(turn)*rad*(1+radius*.025)+r*.16*sin(z+u*3+.4*t);
        ctx.lineTo(x,y);
      }
      ctx.closePath();
      ctx.lineWidth=.5+.45*density;
      ctx.globalAlpha=(.09+.16*density*density+.07*heat)*(.65+.35*front*front);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha=1;
    // A stream of point lights breaks up the regular lines.
    for(let i=0;i<mote.length;i++){
      const [a,b,c,d]=mote[i];
      const u=a*tau+.18*t*(.6+b);
      const spread=(.24+b*b*2.1)*(.85+.33*sin(u*3+flow)+.18*cos(u*7-t*.27));
      const rad=hole+r*(spread+.2*c+.2*ripple);
      const x=(rad+.25*spread*r)*cos(u);
      const y=rad*sin(u)*.92;
      ctx.globalAlpha=(.09+.68*d*d)*(1-.52*b);
      ctx.fillStyle=(Math.sin(u+.8)>0?'#ffa472':'#99eeff');
      const step=(.45+1.25*c*c*c)*min(1,r/68);
      ctx.fillRect(x,y,step,step);
      if(d>.979)orbit(x,y,step*1.9,'#ffd9ba44');
    }
    ctx.globalAlpha=1;
    if(ripple>0){
      for(let i=0;i<3;i++){
        ctx.strokeStyle=palette;
        ctx.globalAlpha=ripple*(.65-.16*i);
        ctx.beginPath();ctx.arc(0,0,r*(.85+phase*3.9+.25*i),0,tau);ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation='source-over';
    // The innermost contour holds the place of the absent hit.
    const radius=hole*.975;
    const shadow=ctx.createRadialGradient(0,0,radius*.68,0,0,radius*1.35);
    shadow.addColorStop(0,'#070c18');shadow.addColorStop(.46,'#080d19ee');shadow.addColorStop(1,'#080d1900');
    orbit(0,0,radius*1.35,shadow);
    if(hit)bloom(0,0,radius*1.65,radius*1.65,armed?'#79ffe531':'#ff784333');
    ctx.strokeStyle=palette;
    ctx.globalAlpha=.7;
    ctx.lineWidth=1.3;
    ctx.setLineDash([1,4.2]);
    ctx.beginPath();ctx.arc(0,0,radius,0,tau);ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();ctx.lineWidth=1.5;
    ctx.arc(0,0,radius,-PI*.5,-PI*.5+tau*(armed?1:pull*.94+.04));ctx.stroke();
    ctx.globalAlpha=1;
    ctx.strokeStyle=palette+'55';ctx.lineWidth=.75;
    ctx.beginPath();ctx.arc(0,0,radius*.91,0,tau);ctx.stroke();
    const n=-PI*.5+tau*(armed?1:pull*.94+.04);
    orbit(radius*cos(n),radius*sin(n),2.5,palette);
  }
  return {draw,resize};
}
