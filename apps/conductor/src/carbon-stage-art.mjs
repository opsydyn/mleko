// An offline CPU projector for the same Blood geometry and entity definitions
// as the visual studio. It borrows the performance clock, never its audio or
// compiler slots. All phases and particle positions can be rebuilt on seek.
export async function createCarbonStageArt(canvas, binary) {
  const visual = await makeEngine(binary, {events:[], kicks:[]});
  const filename = 'Moire.mleko';
  const score = visual.compile(stageVisualScores[filename],
    {filename, files:stageVisualScores, archiveOnly:true});
  if (!score.ok) throw Error('Visual score · ' + score.message);
  const weave = createWeave(visual.wasm);
  const {forms, timeline} = score.swarm;
  const {min,max,cos,sin,abs,sqrt,PI,floor} = Math, tau=2*PI;
  const sat = n => min(1,max(0,n));
  const mix = (a,b,t) => a+(b-a)*t;
  const rgb = hex => [1,3,5].map(i => (parseInt(hex.slice(i,i+2),16)/255)**2.1);
  const samples = 3072;
  const actors = forms.map(form => {
    if (!form.model) return null; // The built-in prism is the flock member.
    const mesh = makeEntityMesh(form.model), ink = rgb(form.ink);
    const surface = sampleSurface(mesh, mesh.pose({}, ink), form.actor, samples);
    return {surface, ink, pose:mesh.pose};
  });
  const names = forms.map(form => form.model?.name ?? 'prism');
  const cloth = new Float64Array(291), membrane = new Float64Array(24);
  const offline=typeof OffscreenCanvas!=='undefined'&&canvas instanceof OffscreenCanvas;
  const layerCanvas=()=>offline?new OffscreenCanvas(1,1):document.createElement('canvas');
  const c = canvas.getContext('2d', {alpha:false,willReadFrequently:offline});
  const info = Object.freeze({title:score.title, imports:score.imports.map(item=>item.path),
    threads:score.weave.threads, lines:score.rows, forms:names,
    targets:score.routes.targets, samples, bytes:visual.wasm.memory.buffer.byteLength});
  let w=0,h=0,x=0,y=0,r=0,line=1, last=null;
  let surface;
  // Axis-aligned additive sprites. Integrate each pixel's covered area, including
  // the fractional edge pixels, instead of scheduling individual Canvas draws.
  function sparkle(dst,px,py,size,alpha,red,green,blue){
    const left=max(0,floor(px)),right=min(w,Math.ceil(px+size));
    const top=max(0,floor(py)),bottom=min(h,Math.ceil(py+size));
    if(right<=left||bottom<=top)return;

    for(let sy=top;sy<bottom;sy++){
      const v=alpha*(min(py+size,sy+1)-max(sy,py));
      for(let sx=left;sx<right;sx++){
        const frac=v*(min(px+size,sx+1)-max(sx,px));
        const offset=(sy*w+sx)*4;
        dst[offset]+=frac*red;dst[offset+1]+=frac*green;dst[offset+2]+=frac*blue;
      }
    }
  }
  let haze, light, satin, silver, ripple;
  const tracks = new WeakMap();
  const still = arrangeSections(timeline,null);
  // Measure the original scene cues in local beats. Quantised and authored
  // sections already have beat positions. Detected ones use the drift map.
  function trackFor(grid) {
    if (!grid) return still;
    if (!tracks.has(grid)) {
      const duration = max(0,grid.beatAt(grid.duration));
      const points = grid.performance ?? grid.sections ?? [];
      const events = points.map((event,i) => {
        const time = max(0,event.beat ?? grid.beatAt(event.time));
        const end = event.end ?? points[i+1]?.time ?? grid.duration;
        return {...event,time,bpm:60,end:max(time+0.001,grid.beatAt(end))};
      }).filter((event,i,list) => event.time<duration && event.time< (list[i+1]?.time ?? Infinity));
      tracks.set(grid,arrangeSections(timeline,{events,duration}));
    }
    return tracks.get(grid);
  }

  let seed = 758741;
  function rnd() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const specks = Float32Array.from({length:samples*4},rnd);
  function gradient(g,stops) {
    const step=1/(stops.length-1);
    for(let i=0;i<stops.length;i++)g.addColorStop(i*step,stops[i]);
    return g;
  }
  function disc(ctx,cx,cy,size,ink) {
    ctx.beginPath();ctx.arc(cx,cy,size,0,tau);ctx.fillStyle=ink;ctx.fill();
  }
  function circle(ctx,rad,ink,thick) {
    ctx.beginPath();ctx.arc(0,0,rad,0,tau);
    ctx.strokeStyle=ink;ctx.lineWidth=thick;ctx.stroke();
  }
  function stamp(side) {
    const layer=layerCanvas();
    layer.width=layer.height=side;
    const g=layer.getContext('2d');
    g.translate(side/2,side/2);
    return [layer,g];
  }

  // The Midway eye. Prepaint the intricate ringwork once at optical scale.
  // The aperture, gaze and the two counter-rotating rims move independently.
  const [orb,g] = stamp(640);
  disc(g,0,0,313,gradient(g.createRadialGradient(-76,-90,22,0,0,314),
    ['#1b2447','#0c0d27','#11091c','#241433','#030618']));
  for(let k=0;k<1560;k++){
    const a=rnd()*tau, d=138+rnd()*159, len=2+rnd()**4*49;
    g.strokeStyle=['#ff84b7','#8470fb','#fff5cc','#5fa8f8'][k%4];
    g.globalAlpha=rnd()**3*.42;g.lineWidth=1+rnd()*2.3;g.beginPath();
    g.moveTo(d*cos(a),d*sin(a));g.lineTo((d+len)*cos(a+.02),(d+len)*sin(a+.02));g.stroke();
  }
  g.globalAlpha=1;
  for (const [d,tint,stroke] of [[305,'#ff703e',8],[301,'#fff7d6',3],[288,'#ff8d70',3],
    [274,'#f9947b',1.8],[237,'#ff757755',3],[212,'#b0689444',2]])circle(g,d,tint,stroke);
  for(let j=0;j<160;j++){
    g.rotate(tau/160);
    disc(g,0,283,j%4===0?3.6:1.7,'#fff1cc');
    if(j%8===0) {
      g.beginPath();g.moveTo(0,246);g.lineTo(7,256);g.lineTo(0,268);g.lineTo(-7,256);
      g.fillStyle='#ffb972';g.fill();
    }
  }
  const [iris,p]=stamp(320);
  disc(p,0,0,159,gradient(p.createRadialGradient(0,0,10,0,0,158),
    ['#021021','#061325','#ffb64d','#87ffd8','#19c2b3','#075d89','#07182d']));
  for(let j=0;j<1100;j++){
    const d=53+rnd()*62,a=rnd()*tau,b=a+(rnd()-.5)*.08,l=d+10+rnd()*27;
    p.lineWidth=.7+2.6*rnd();p.globalAlpha=rnd()**2;
    p.strokeStyle=['#c2ffff','#00e9e4','#041425','#f8de7e'][j%4];
    p.beginPath();p.moveTo(cos(a)*d,sin(a)*d);p.lineTo(cos(b)*l,sin(b)*l);p.stroke();
  }
  p.globalAlpha=1;
  circle(p,148,'#21d7db',3);circle(p,132,'#66ffda',1);
  disc(p,0,0,69,'#010717');disc(p,-37,-59,22,'#f9ffff');disc(p,-73,-34,8,'#edfff4');

  // Direct additive raster for the 92 + 64 luminous filaments. One upload,
  // no readback and no full-canvas blend for each path. The three palettes
  // are sampled once per resize. The inner loop steps along the longer axis
  // and splits each subpixel sample between its two closest neighbours.
  let bed, pixels, background, ratio, raster;
  const dark = new Uint32Array(Uint8Array.of(7,12,24,255).buffer)[0];
  function palette(stops) {
    const cols=canvas.width;
    const page=layerCanvas();
    page.width=cols;page.height=1;
    const brush=page.getContext('2d');
    brush.fillStyle=gradient(brush.createLinearGradient(0,0,cols,0),stops);
    brush.fillRect(0,0,cols,1);
    const row=brush.getImageData(0,0,cols,1).data;
    const ramp=new Float32Array(row.length);
    for(let i=0;i<cols;i++) {
      const z=4*i;
      const radial=abs(i-cols*.5)/(r*ratio);
      const alpha=(row[z+3]/255)*(.12+.70*sat(radial-.32));
      for(let k=0;k<3;k++)ramp[z+k]=row[z+k]*alpha;
    }
    return ramp;
  }
  function trace(x0,y0,x1,y1,ink,strength) {
    if(raster){raster.line(x0,y0,x1,y1,ink===satin?0:ink===silver?1:2,strength);return;}
    const dx=x1-x0,dy=y1-y0;
    const W=bed.width,H=bed.height;
    const xs=abs(dx)>=abs(dy);
    if((x0<0&&x1<0)||(x0>=W&&x1>=W)||(y0<0&&y1<0)||(y0>=H&&y1>=H))return;
    const sign=(xs?dx:dy)<0;
    const a0=xs?x0:y0,a1=xs?x1:y1;
    const first=max(0,Math.ceil(sign?a1:a0)),end=min(xs?W:H,Math.ceil(sign?a0:a1));
    if(end<=first)return;
    const slope=xs?dy/dx:dx/dy;
    let b=(xs?y0:x0)+(first-a0)*slope;
    const limit=xs?H-1:W-1,step=xs?4*W:4;
    const alpha=strength*sqrt(1+slope*slope);
    for(let a=first;a<end;a++,b+=slope) {
      if(b<0||b>=limit)continue;
      const offset=b|0,column=(xs?a:offset)*4;
      const i=(xs?offset:a)*W*4+column,j=i+step;
      const f=(b-offset)*alpha,g=alpha-f;
      const red=ink[column],green=ink[column+1],blue=ink[column+2];
      pixels[i]+=g*red;pixels[i+1]+=g*green;pixels[i+2]+=g*blue;
      pixels[j]+=f*red;pixels[j+1]+=f*green;pixels[j+2]+=f*blue;
    }
  }

  function resize(fixed){
    const width=fixed?.width??canvas.clientWidth,height=fixed?.height??canvas.clientHeight;
    if (!width || !height) {w=h=0;return;}
    const d=fixed?.width?1:min(2,devicePixelRatio||1, sqrt(3840*2160/(width*height)));
    if(w===width && h===height && ratio===d)return;
    w=width;h=height;canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    c.setTransform(d,0,0,d,0,0);
    x=w*.5;y=h*.515;r=min(w*.30,h*.427);
    line=max(.65,min(2,sqrt(r/125)));
    ratio=d;
    raster=offline&&typeof createLiveRaster==='function'?createLiveRaster(rasterBytes,canvas.width,canvas.height):null;
    bed=raster?new ImageData(raster.data,canvas.width,canvas.height):c.createImageData(canvas.width,canvas.height);
    pixels=bed.data;background=new Uint32Array(pixels.buffer,pixels.byteOffset,pixels.length/4);
    satin=palette(['#5a63fa00','#2188ff','#5fdcff','#9afffc','#7fa9ff','#f9fbff',
      '#e986e4','#ff92bc','#ffb978','#ff7346','#ff835800']);
    silver=palette(['#32c1ea00','#99fafa','#65ceff','#f2d7ff','#ab8ffa',
      '#ffe0f2','#ffaf92','#ffe897','#ffa8df00']);
    ripple=palette(['#7c79ff00','#9060ef','#4a83ff','#ffeaff','#ff4385','#dc5866','#ff4c5700']);
    if(raster)[satin,silver,ripple].forEach((row,n)=>raster.setPalette(n,row));
    haze=gradient(c.createRadialGradient(0,0,0,0,0,1),
      ['#8354db88','#5041bc48','#2a50bd27','#412cc010','#5f2f8800']);
    light=gradient(c.createRadialGradient(0,0,0,0,0,1),
      ['#fffddd','#ffbf7cc9','#fe763344','#ff558215','#c3318300']);
    if(raster){
      // Store RGB lighting premultiplied so the per-frame kernel can
      // scale and add four full-resolution samples in a single operation.
      function paint(width,height,cx,cy,rx,ry,ink){
        const layer=layerCanvas();layer.width=width;layer.height=height;
        const brush=layer.getContext('2d',{alpha:false});
        brush.translate(cx,cy);brush.scale(rx,ry);brush.fillStyle=ink;
        brush.fillRect(-1,-1,2,2);
        return brush.getImageData(0,0,width,height).data;
      }
      raster.setTextures(g.getImageData(0,0,640,640).data,p.getImageData(0,0,320,320).data);
      raster.setLights(paint(w,h,x,y,max(r*2.4,w*.46),r*1.53,haze),
        paint(1024,1,0,.5,1024,1,light));
    }
  }
  function glow(px,py,rx,ry,ink,alpha){
    c.save();c.translate(px,py);c.scale(rx,ry);c.globalAlpha=alpha;
    c.fillStyle=ink;c.fillRect(-1,-1,2,2);c.restore();
  }

  function sky(beat,glint,flight){
    if(!raster)c.putImageData(bed,0,0);
    c.globalCompositeOperation='lighter';
    if(!raster)glow(x,y,max(r*2.4,w*.46),r*1.53,haze,.66+.28*glint);
    const amount=min(1650,350+floor(w*h/700));
    const depth=1+.68*flight;
    for(let i=0;i<amount;i++){
      const j=i*4, a=specks[j]*tau, d=specks[j+1], z=specks[j+2], shine=specks[j+3];
      const turn=a+beat*(.023+.07*z);
      const dx=cos(turn)*(.14+d)*max(w*.58,1.75*r)*depth;
      const dy=sin(turn)*d*r*1.85*depth;
      const radius=(.37+z*z*1.35)*line;
      const pulse=.52+.48*cos(beat*1.31+a*15);
      const alpha=(.08+.53*shine*pulse)*(.45+.55*glint);
      if(raster){
        sparkle(pixels,x+dx,y+dy,radius,alpha,i%3===0?255:i%3===1?118:204,
          i%3===0?151:i%3===1?228:170,i%3===0?103:255);
        continue;
      }
      c.globalAlpha=alpha;
      c.fillStyle=i%3===0?'#ff9767':i%3===1?'#76e4ff':'#ccaaff';
      c.fillRect(x+dx,y+dy,radius,radius);
    }
  }

  // Two pressure fields. The Taffeta warp samples the pair's measured
  // envelopes around its 96-slice input, the weft uses the side vertices.
  function fabric(beat,fold,width,opacity,a,b,hit){
    if(!opacity)return;
    for(let i=0;i<96;i++){
      const t=tau*i/96;
      const f=.53+.27*cos(3*t+beat*.34)+.20*sin(5*t-beat*.12);
      const v=.50+.26*cos(2*t+beat*.12)+.24*sin(4*t-beat*.43);
      const e=mix(a,b,.5+.5*cos(t));
      cloth[3*i]=sat(.13+.65*fold+f*(.17+.42*fold));
      cloth[3*i+1]=sat(.19+width*(.42+.52*v));
      cloth[3*i+2]=sat(.17+.54*e+.23*hit*f);
    }
    cloth[288]=.09+.76*width;
    const n=score.weave.threads,N=weave.columns;
    const xy=weave.draw(cloth,n,(beat%16)/16,true);
    const rx=w*(.425+.052*width), ry=min(h*.34,r*.98)*(.84+.29*fold);
    const wave=sin(beat*.25)*.084;
    for(let j=0;j<n;j++){
      const u=j/(n-1), side=(j%2)*2, edge=j>=n-2;
      const alpha=.28+.72*(.5+.5*sin(19*u-beat*.48+side));
      const ink=edge?silver:side?ripple:satin;
      const strength=(edge?.84:(.21+.47*u)*alpha)*opacity*(edge?1:.75)*sqrt(line*ratio);
      const start=j*N*4+side;
      let ax,ay;
      for(let k=start+N*4-4;k<=start+2*N*4-4;k+=4){
        const i=k<start+N*4?k:k-N*4;
        const dx=xy[i],dy=xy[i+1];
        const bx=(x+rx*dx)*ratio,by=(y+ry*(dy*(.33+abs(dx)*.94)+dx*wave))*ratio;
        if(ax!==undefined)trace(ax,ay,bx,by,ink,strength);
        ax=bx;ay=by;
      }
    }
  }
  function ice(beat,mod,bass,air,hit){
    if(!mod.opacity)return;
    membrane[18]=bass;membrane[20]=beat*.205;
    membrane[21]=.23;membrane[22]=air;membrane[23]=hit;
    const N=144,M=score.rows;
    const xy=visual.mesh(N,mod,membrane);
    const rx=w*.54, ry=min(h*.81,r*2);
    for(let j=0;j<=M;j++) {
      const u=j/M,start=j*2*(N+1);
      const ink=j%13===0?silver:satin;
      const strength=mod.opacity*(.20+.41*u)*(.7+.3*cos(25*u+beat*.45))*(j%13===0?1.06:.73)*sqrt(line*ratio);
      let ax,ay;
      for(let k=start;k<=start+2*N;k+=2){
        const dx=xy[k],dy=xy[k+1];
        const bx=(x+rx*dx)*ratio,by=(y+ry*dy*(.14+.86*abs(dx)))*ratio;
        if(ax!==undefined)trace(ax,ay,bx,by,ink,strength);
        ax=bx;ay=by;
      }
    }
  }

  // The sixteen perspective-scaled lamps are additive like the filaments.
  // Evaluate the inverse lens at pixel centres before the single bed upload.
  function lamps(beat,flight,veil,glint){
    const distance=.95*r*(.86+.13*flight),extent=r*.093;
    const scale=1-.18*veil,U=cos(-beat*.045),V=sin(-beat*.045);
    const amount=.52+.34*glint,dst=pixels;
    for(let k=0;k<48;k+=3){
      const spin=tau*(k+1)/48,cs=cos(spin),sn=sin(spin);
      const px=x-distance*(U*scale*sn+V*cs);
      const py=y+distance*(U*cs-V*scale*sn);
      raster.flare(px,py,extent,amount,U,V,scale);
    }
  }

  // Render Midway's brass and enamel wheel behind the dancing actors.
  // Optical layers remain legible on the shallow deck display.
  function wheel(beat,flight,ethereal,glint,twist){
    if(raster){
      lamps(beat,flight,ethereal,glint);
      raster.wheel(beat,flight,ethereal,glint,twist);
      return;
    }
    c.save();c.translate(x,y);c.rotate(-beat*.045);
    const radius=r*(.86+.13*flight);
    c.scale(1-.18*ethereal,1);
    c.globalAlpha=.74-.49*ethereal;
    for(const [ratio,color,thick] of [[1,'#6c56ae',.82],[.97,'#f57362',.85],
      [.93,'#fab88d',.72],[.91,'#993481',.72],[.62,'#4a54a5',.7],[.58,'#734283',.74]])
      circle(c,radius*ratio,color,thick*line);
    const tilt=(.043+.12*twist)*sin(beat*.23+1);
    for(let k=0;k<48;k++){
      const wide=k%3===0;
      c.rotate(tau/48);
      c.globalAlpha=(.60-.37*ethereal)*(wide?1:.55);
      c.strokeStyle=wide?'#ffa569':k%2?'#96477c':'#3f70b1';
      c.lineWidth=line*(wide?1:.7);
      c.beginPath();c.moveTo(0,.35*r);c.lineTo(tilt*r,radius*.615);
      c.lineTo(0,.97*radius);c.lineTo(-radius*.061,radius*.922);
      c.stroke();
      const px=.95*radius;
      if(wide){
        glow(0,px,r*.093,r*.093,light,.52+.34*glint);
        c.globalAlpha=.84;
        disc(c,0,px,r*.017,'#ffb758');
      }
      disc(c,0,px,r*(wide?.010:.007),wide?'#fff8d6':'#ffa997');
    }
    c.restore();
  }

  function eye(beat,bass,glint,ethereal,flight,mixValue) {
    const size=r*(.406+.022*bass+.021*glint);
    if(raster){
      raster.flare(x,y,size*1.69,.87-.47*ethereal,1,0,1);
      raster.eye(beat,bass,glint,ethereal,flight,mixValue);
      return;
    }
    glow(x,y,size*1.69,size*1.69,light,.87-.47*ethereal);
    c.save();c.translate(x,y);c.scale(size/320,size/320);
    c.globalCompositeOperation='source-over';c.globalAlpha=1-.81*ethereal;
    c.save();c.rotate(beat*.105);
    c.drawImage(orb,-320,-320);c.restore();
    const lid=116+19*bass+21*flight;
    c.beginPath();c.moveTo(-264,0);
    c.bezierCurveTo(-97,-lid*1.47,106,-lid*1.47,264,0);
    c.bezierCurveTo(97,lid*1.47,-106,lid*1.47,-264,0);
    const enamel=gradient(c.createLinearGradient(0,-lid,0,lid),
      ['#bb4747','#ffb855','#fff8d0','#ffb657','#d75e47']);
    c.fillStyle=enamel;c.fill();c.strokeStyle='#fff8c9';c.lineWidth=4;c.stroke();
    c.save();c.clip();
    const gaze=sin(beat*.26)*27+85*(mixValue-.5);
    c.translate(gaze,0);c.rotate(.15*sin(beat*.39));
    c.drawImage(iris,-132,-132,264,264);
    c.restore();c.restore();
  }

  // Project the same area-weighted ranks through both animated skeletons.
  // The third coordinate controls lens depth even mid-morph or in a flock.
  const resolved=Array.from({length:3},()=>new Float32Array(samples*3));
  function poseActor(actor,state,out) {
    const pose=actor.pose(state,actor.ink), cloud=actor.surface;
    for(let k=0,j=0;k<samples*4;k+=4,j+=3) {
      const part=16*cloud[k+3],u=cloud[k],v=cloud[k+1],d=cloud[k+2];
      out[j]   =pose[part]*u+pose[part+4]*v+pose[part+8]*d+pose[part+3];
      out[j+1] =pose[part+1]*u+pose[part+5]*v+pose[part+9]*d+pose[part+7];
      out[j+2] =pose[part+2]*u+pose[part+6]*v+pose[part+10]*d+pose[part+11];
    }
  }
  function figures(state,scene,opacity,override){
    if(!opacity)return;
    const {beat}=state;
    const {phase,flight,cue}=scene;
    const from=actors[scene.index],to=actors[scene.next] ?? from;
    if(!from)return;
    const [start,end,third]=resolved;
    poseActor(from,state,start);
    if(phase)poseActor(to,state,end);
    // Keep the section transition alive when Moiré asks for a third actor.
    // Blending the same surface addresses avoids snapping to either endpoint.
    if(override)poseActor(actors[score.routes.morphTarget],state,third);
    const angle=cue.twist*cue.arc,veil=cue.abstract;
    const camera=sin(beat*.23)*.25+.18*veil,cosine=cos(camera),sine=sin(camera);
    const scale=r*(1+.11*veil);
    const spread=flight*cue.spread;
    const size=clampSize(r/117);
    const warmth=mix(mix(scene.index===2?1:0,scene.next===2?1:0,phase),1,override);
    const colours=[0,1].map(j=>{
      const cool=j?[117,245,255]:[116,173,255], warm=j?[255,99,134]:[255,157,128];
      const rgb=cool.map((v,k)=>Math.round(mix(v,warm[k],warmth)));
      return raster?rgb:'rgb('+rgb.join(',')+')';
    });
    const cream=[255,249,216];
    for(let i=0;i<samples;i++){
      const j=i*3,k=i*4;
      let a=phase?mix(start[j],end[j],phase):start[j];
      let b=phase?mix(start[j+1],end[j+1],phase):start[j+1];
      let z=phase?mix(start[j+2],end[j+2],phase):start[j+2];
      if(override){
        a=mix(a,third[j],override);b=mix(b,third[j+1],override);z=mix(z,third[j+2],override);
      }
      const depth=cosine*z+sine*a;
      const turns=angle*(.5+specks[k+1])+veil*sin(beat*.3+b*4+depth)*.49;
      const cs=cos(turns),sn=sin(turns);
      const phi=specks[k]*tau+beat*(.07+specks[k+3]*.11);
      const scatter=spread*(.18+specks[k+1]*1.42)+veil*specks[k+3]*.26;
      const u=(a*cosine-z*sine)*cs-b*sn+scatter*cos(phi);
      const v=a*sn+b*cs+scatter*sin(phi)*.76;
      const mag=scale/(1.05-.33*depth);
      const dot=size*(.46+1.32*specks[k+2]**3+.47*veil);
      const shade=sin(k*.61+beat*.4);
      const alpha=sat(opacity*(.43+.15*shade+.22*depth+.39*flight));
      if(raster){
        const rgb=i%5===0?cream:colours[i%2];
        sparkle(pixels,x+u*mag,y-v*mag,dot,alpha,rgb[0],rgb[1],rgb[2]);
        continue;
      }
      c.globalAlpha=alpha;
      c.fillStyle=i%5===0?'#fff9d8':colours[i%2];
      c.fillRect(x+u*mag,y-v*mag,dot,dot);
    }
    if(flight && cue.member && cue.count) {
      if(raster){
        c.putImageData(bed,0,0);
        surface=null;
      }
      const radius=flight*cue.spread;
      for(let i=0;i<cue.count;i++){
        const k=i*4, theta=i*2.39996323+beat*(.108+specks[k]*.18);
        const outward=radius*(.32+specks[k+1]*1.32);
        const z=specks[k+2],wobble=beat*.3+tau*z;
        const mag=r/(1.12-.32*z);
        const px=x+cos(theta)*(.47+outward*1.75)*mag;
        const py=y+sin(theta)*(.48+.57*outward)*mag;
        const s=(.018+z*.054)*flight*mag;
        c.save();c.translate(px,py);c.rotate(theta+wobble);
        c.globalAlpha=sat(opacity*flight*(.24+z));
        c.beginPath();c.moveTo(0,-s);c.lineTo(s*.52,0);c.lineTo(0,s);c.lineTo(-s*.52,0);
        c.fillStyle=cue.member.ink;c.fill();
        c.beginPath();c.moveTo(0,-s);c.lineTo(.45*s*cos(wobble),0);c.lineTo(-.52*s,0);
        c.fillStyle='#fffdee';c.fill();
        c.beginPath();c.moveTo(0,s);c.lineTo(.45*s*cos(wobble),0);c.lineTo(.52*s,0);
        c.fillStyle='#ff6950';c.fill();c.restore();
      }
    }
  }
  function clampSize(value) {return max(.65,min(2,value));}

  const quiet={energy:0,air:0,bass:0,hit:0};
  function draw(frame, projections={}, reduced=false, {grid,leader=0}={}) {
    if(!w || !h)return;
    const lead=leader?frame.b:frame.a;
    const a=reduced||!frame.a.playing?quiet:frame.a;
    const b=reduced||!frame.b.playing?quiet:frame.b;
    const beat=reduced?0:max(0,lead.beat);
    const clock=beat/2;
    const weight=reduced?.5:frame.mix;
    const level=mix(a.energy,b.energy,weight);
    const bass=mix(a.bass,b.bass,weight);
    const air=mix(a.air,b.air,weight);
    const hit=max(a.hit,b.hit);
    // Feed Moiré a pair of deck envelopes, not a claim about M/S metering.
    const side=abs(a.energy-b.energy)*.48;
    const field={midEnergy:level,sideEnergy:side,level,correlation:1-2*side};
    const mod=visual.modulate(clock,field);
    const targets=reduced?{}:projections;
    for(const key of ['bend','twist','ripple','opacity','abstract','morph','scatter'])
      mod[key]=targets['ring.'+key] ?? mod[key];
    const fold=targets['silk.fold']??field[score.weave.fold];
    const width=targets['silk.width']??field[score.weave.width];
    const silk=targets['silk.opacity']??1;
    const glint=targets['backdrop.q13']??sat(mod.milk.q13);
    const scene=visual.previewCue(score,reduced?still:trackFor(grid),beat,
      {time:beat,kick:hit,bass,air,modulation:mod});
    const {cue,flight}=scene;
    const state={time:clock,beat,kick:hit,bass,air,flight,energy:level,
      tension:cue.controls.tension,strength:cue.controls.strength};
    surface=raster?.data;
    if(raster)raster.backdrop(.66+.28*glint);
    else background.fill(dark);
    fabric(beat,fold,width,silk,a.energy,b.energy,hit);
    ice(beat,mod,bass,air,hit);
    sky(beat,glint,flight);
    wheel(beat,flight,cue.abstract,glint,mod.twist);
    eye(beat,bass,glint,cue.abstract,flight,weight);
    const override=cue.kind==='morph' && scene.next!==score.routes.morphTarget ? mod.morph : 0;
    figures(state,scene,mod.opacity,override);
    c.globalCompositeOperation='source-over';c.globalAlpha=1;
    last={beat,leader,section:cue.section?.kind??'flow',kind:cue.kind,
      from:names[scene.index],to:names[scene.next],morph:scene.phase,override,flight,
      abstract:cue.abstract, count:cue.count, reduced,
      params:{'silk.fold':fold,'silk.width':width,'silk.opacity':silk,
        'ring.bend':mod.bend,'ring.twist':mod.twist,'ring.ripple':mod.ripple,
        'ring.opacity':mod.opacity,'ring.morph':mod.morph,'ring.scatter':mod.scatter,
        'ring.abstract':mod.abstract,'backdrop.q13':glint}};
  }
  return Object.freeze({resize,draw,info,get surface(){return surface;},get last(){return last;}});
}
