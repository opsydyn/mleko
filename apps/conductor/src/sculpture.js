// Each object has the same number of faces. A shard keeps its identity,
// velocity and spin while the surface changes shape in midair.
function makeSculpture(canvas, bytes) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return null;
  const vertices = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const count = vertices.length / (8 * 3);
  const vert = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 p0;
    layout(location=1) in vec3 n0;
    layout(location=2) in vec2 uv0;
    layout(location=3) in vec3 c0;
    layout(location=4) in vec3 p1;
    layout(location=5) in vec3 n1;
    layout(location=6) in vec2 uv1;
    layout(location=7) in vec3 c1;
    layout(location=8) in vec4 spin;
    uniform vec4 stage;
    uniform vec4 event;
    uniform vec2 kind;
    out vec3 norm;
    out vec3 world;
    out vec3 local;
    out vec2 atlas;
    flat out float seed;
    out float scatter;
    flat out float material;
    mat3 rotate(vec3 u,float a){
      float c=cos(a),s=sin(a),v=1.-c;
      return mat3(c+u.x*u.x*v,u.y*u.x*v+u.z*s,u.z*u.x*v-u.y*s,
                  u.x*u.y*v-u.z*s,c+u.y*u.y*v,u.z*u.y*v+u.x*s,
                  u.x*u.z*v+u.y*s,u.y*u.z*v-u.x*s,c+u.z*u.z*v);
    }
    mat3 pose(float mode,float t){
      float a=mode==1. ? t*.48+.2 : -.23+.45*sin(t*.71);
      float b=mode==1. ? -.20 : -.04+.095*sin(t*.98);
      return rotate(vec3(0,0,1),.064*cos(t*.81))*rotate(vec3(1,0,0),b)*rotate(vec3(0,1,0),a);
    }
    void main(){
      float t=event.x;
      seed=spin.w;
      float f=clamp(event.y*1.10-.1*seed,0.,1.);
      float blend=smoothstep(.32,.68,f);
      float blast=pow(max(0.,4.*f*(1.-f)),1.6);
      float flight=1.-pow(1.-blast,1.56);
      mat3 a=pose(kind.x,t), b=pose(kind.y,t);
      vec3 center=mix(a*c0,b*c1,blend);
      vec3 delta=mix(a*(p0-c0),b*(p1-c1),blend);
      vec3 axis=normalize(spin.xyz);
      mat3 tumble=rotate(axis, (2.+seed*10.)*flight);
      vec3 vel=normalize(vec3(center.xy,center.z*.45)+spin.xyz*.61);
      vel.xy *= vec2(1.50, .92);
      float speed=.20+1.57*seed*seed;
      vec3 r=center + tumble*delta*(1.+.54*flight);
      r+=vel*speed*flight;
      r.y+=.58*flight*(.64-f)-.23*flight*flight;
      r=rotate(vec3(0,0,1),flight*(.22+seed*.68))*r;
      r*=1.+.036*event.z+.04*event.w;
      vec3 normal=mix(a*n0,b*n1,blend);
      norm=tumble*normal;
      local=mix(p0,p1,blend);
      world=r;
      material=blend<.5?kind.x:kind.y;
      atlas=mix(uv0,uv1,blend);
      scatter=flight;
      float perspective=1./max(.60,1.-r.z*.123);
      gl_Position=vec4(stage.xy+r.xy*stage.zw*perspective, -.23*r.z,1.);
    }`;
  const frag = `#version 300 es
    precision highp float;
    in vec3 norm;
    in vec3 world;
    in vec3 local;
    in vec2 atlas;
    flat in float seed;
    in float scatter;
    flat in float material;
    uniform vec3 ink;
    uniform vec4 event;
    out vec4 paint;
    float box(vec2 uv,vec2 size,float blur){
      vec2 d=abs(uv)-size;
      return 1.-smoothstep(-blur,blur,max(d.x,d.y));
    }
    // Analytic reflections of softboxes, cold strips and the warm horizon.
    vec3 studio(vec3 r) {
      float t=event.x;
      float x=atan(r.x,r.z)+.38*sin(t*.51);
      float y=r.y;
      vec3 c=mix(vec3(.026,.015,.022),vec3(.23,.18,.15),max(0.,y));
      c+=vec3(.53,.73,1.)*pow(max(0.,1.-abs(y-.29)),12.)*.66;
      c+=vec3(1.,.92,.76)*box(vec2(x+.94,y-.52),vec2(.73,.18),.09)*1.84;
      c+=vec3(.90,.90,1.)*box(vec2(x+.36,y-.91),vec2(2.6,.063),.056)*1.52;
      c+=vec3(.88,.9,1.)*box(vec2(x-1.42,y-.27),vec2(.18,.70),.069)*1.44;
      c+=vec3(.36,.61,.90)*box(vec2(x-2.22,y-.30),vec2(.33,.56),.05);
      c+=ink*box(vec2(x+2.32,y+.13),vec2(.28,.70),.036)*1.65;
      c+=ink*vec3(1.8,1.35,1.4)*box(vec2(x-.13,y+.69),vec2(2.41,.125),.063);
      c+=vec3(.94,.83,.68)*box(vec2(x-1.39,y+.37),vec2(1.27,.022),.013);
      c+=vec3(1.,.68,.52)*pow(max(0.,1.-abs(y+.98)),9.)*.58;
      return c;
    }
    void main(){
      vec3 v=normalize(vec3(0,0,8.)-world);
      vec3 n=normalize(norm);
      if(dot(n,v)<0.) n=-n;
      float fres=pow(max(0.,1.-dot(n,v)),2.35);
      float key=max(0.,dot(n,normalize(vec3(-.6,.97,.55))));
      float bounce=max(0.,dot(n,normalize(vec3(.54,-.84,.12))));
      vec3 r=reflect(-v,n);
      vec3 reflection=studio(r);
      vec3 bright=vec3(1.,.91,.73);
      vec3 c;
      if(material==0.){
        float ao=clamp(atlas.x,0.,1.);
        vec3 base=vec3(.82,.74,.62)*(.11+key*.72)+ink*bounce*.21;
        c=(base+reflection*vec3(.53,.48,.42)+fres*vec3(.6,.65,.76))*pow(ao,1.56);
        c+=ink*pow(max(0.,-n.x),5.)*.46*ao;
        // Dark recesses in the nose and behind the teeth.
        float nose=(1.-smoothstep(.085,.15,abs(local.x)))*(1.-smoothstep(.07,.17,abs(local.y+.14)));
        c*=1.-nose*(1.-smoothstep(.5,.71,local.z))*.94;
      } else if(material==1.){
        vec2 st=min(atlas,1.-atlas);
        float edge=min(st.x,st.y);
        float tile=smoothstep(.012,.065,edge);
        float glint=pow(max(0.,dot(r,normalize(vec3(-.42,.51,1.)))),95.);
        vec3 silver=vec3(.065,.077,.11)+reflection*vec3(.84,.89,1.)+fres*.33;
        silver+=vec3(.26,.39,.61)*max(0.,r.y);
        silver+=vec3(1.,.91,.70)*glint*3.;
        silver+=vec3(.5,.68,.94)*.62*box(vec2(r.x+.14,r.y+.21),vec2(.051,.55),.038);
        c=mix(vec3(.018,.021,.028),silver,tile);
        c+=bright*max(0.,1.-abs(edge-.062)*28.)*max(.13,key)*.42;
      } else {
        vec3 ruby=mix(vec3(.96,.025,.067),ink,.25);
        float caustic=.45+.55*sin(30.*r.y+7.*r.x+3.*event.x);
        c=ruby*(.24+key*.47+.37*caustic)+reflection*(.12+ruby*.61)+fres*bright*.68;
        c+=pow(key,16.)*vec3(.95,.50,.32);
      }
      c+=scatter*(.09+seed*seed*.5)*mix(ink,bright,step(.70,seed));
      c+=max(0.,event.w)*.19*ink*(.18+fres);
      paint=vec4(pow(max(vec3(.0),c),vec3(.84)),1.);
    }`;
  const program = gl.createProgram();
  function attach(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program, sh);
    gl.deleteShader(sh);
  }
  attach(gl.VERTEX_SHADER, vert);
  attach(gl.FRAGMENT_SHADER, frag);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc = (name) => gl.getUniformLocation(program, name);
  const box = loc('stage'),
    event = loc('event'),
    kind = loc('kind'),
    ink = loc('ink');
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  function buffer(data) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }
  let seed = 341217;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const axes = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 3) {
    const spin = [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1, rand()];
    for (let j = 0; j < 3; j++) axes.set(spin, (i + j) * 4);
  }
  buffer(axes);
  gl.enableVertexAttribArray(8);
  gl.vertexAttribPointer(8, 4, gl.FLOAT, false, 0, 0);
  const models = [];
  for (let m = 0; m < 3; m++) {
    const data = new Float32Array(count * 11);
    for (let i = 0; i < count; i += 3) {
      const offset = (m * count + i) * 8;
      for (let j = 0; j < 3; j++) {
        const ptr = (i + j) * 11;
        for (let l = 0; l < 8; l++) data[ptr + l] = vertices[offset + j * 8 + l] / 26000;
        for (let l = 0; l < 3; l++)
          data[ptr + 8 + l] =
            (vertices[offset + l] + vertices[offset + 8 + l] + vertices[offset + 16 + l]) / 78000;
      }
    }
    models.push(buffer(data));
  }
  function bind(model, index) {
    gl.bindBuffer(gl.ARRAY_BUFFER, models[model]);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(index + i);
      gl.vertexAttribPointer(index + i, i === 2 ? 2 : 3, gl.FLOAT, false, 44, [0, 12, 24, 32][i]);
    }
  }
  return function render(a, b, phase, t, x, y, r, w, h, bass, energy, color) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    bind(a, 0);
    bind(b, 4);
    gl.uniform4f(box, (x * 2) / w - 1, 1 - (y * 2) / h, (r * 2) / w, (r * 2) / h);
    gl.uniform4f(event, t, phase, bass, energy);
    gl.uniform2f(kind, a, b);
    const rgb = parseInt(color.slice(1), 16);
    gl.uniform3f(ink, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  };
}
