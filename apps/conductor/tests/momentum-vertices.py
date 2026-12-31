"""Measure motion in the packaged WebGL preview, before rasterization.

Transform feedback captures each vertex's clip position and outgoing light.
A fixed clock isolates the morph, and a second run advances the whole preview.
The reset control differs only in the redirected key's momentum setting.
"""
import json
from pathlib import Path
import shutil
import sys

entry = sys.argv[1] if len(sys.argv)>1 else "Momentum"
assert entry in ("Momentum","Dynamics")

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
probe = r"""
(() => {
  const gl2 = WebGL2RenderingContext.prototype;
  const {linkProgram, drawArrays, drawElements} = gl2;
  const programs = new WeakMap();
  let grab, reference;
  gl2.linkProgram = function(program) {
    if (this.canvas.id === 'scenePreview') {
      for (const shader of this.getAttachedShaders(program)) {
        const source = this.getShaderSource(shader);
        const pass = source.match(/#define FLOW_PASS ([03])\b/);
        if (!pass || this.getShaderParameter(shader, this.SHADER_TYPE) !== this.VERTEX_SHADER)
          continue;
        this.transformFeedbackVaryings(program, ['gl_Position', 'light'], this.INTERLEAVED_ATTRIBS);
        programs.set(program, {pass:+pass[1], steps:+source.match(/#define TRAIL_STEPS (\d+)/)[1]});
      }
    }
    linkProgram.call(this,program);
  };

  function capture(gl,name,count) {
    // Replay the unmodified vertex stage with the original atlas, rig and
    // uniforms. POINTS visits every vertex ID once, including each trail tip.
    const buf = gl.createBuffer();
    const data = new Float32Array(count*8);
    const target = gl.TRANSFORM_FEEDBACK_BUFFER;
    gl.bindBuffer(target,buf);
    gl.bufferData(target,data.byteLength,gl.STREAM_READ);
    gl.bindBufferBase(target,0,buf);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    drawArrays.call(gl,gl.POINTS,0,count);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.getBufferSubData(target,0,data);
    gl.bindBufferBase(target,0,null);
    gl.deleteBuffer(buf);
    if (gl.getError() || gl.isContextLost()) throw Error('WebGL feedback failed for '+name);
    if (!data.every(Number.isFinite) || !(data[3]>0)) throw Error('Invalid capture for '+name);
    grab[name] = data;
  }
  gl2.drawArrays = function(mode,first,count) {
    if (grab && mode === this.POINTS && this.canvas.id === 'scenePreview') {
      const flow=programs.get(this.getParameter(this.CURRENT_PROGRAM));
      if (flow?.pass===0) capture(this,'particles',count);
    }
    drawArrays.call(this,mode,first,count);
  };
  gl2.drawElements = function(mode,count,type,offset) {
    if (grab && mode === this.LINES && this.canvas.id === 'scenePreview') {
      const flow=programs.get(this.getParameter(this.CURRENT_PROGRAM));
      if (flow?.pass===3) capture(this,'trails',count/(2*flow.steps)*(flow.steps+1));
    }
    drawElements.call(this,mode,count,type,offset);
  };

  // One-sided, second-order finite differences on matching particle IDs.
  // Position components x,y,w retain depth, as w is the camera distance.
  function compare([a,b,c,d,e], channels, dt) {
    let incoming=0, outgoing=0, cross=0, change=0;
    const directions=[];
    let speedChange=0;
    for(let i=0;i<c.length;i+=8) {
      let left=0, right=0, dot=0;
      for (const channel of channels) {
        const j=i+channel;
        const u=(3*c[j]-4*b[j]+a[j])/(2*dt);
        const v=(4*d[j]-3*c[j]-e[j])/(2*dt);
        left+=u*u;
        right+=v*v;
        dot+=u*v;
        change+=(u-v)*(u-v);
      }
      incoming+=left;
      outgoing+=right;
      cross+=dot;
      speedChange+=(Math.sqrt(left)-Math.sqrt(right))**2;
      if(left && right && channels[2]===3) {
        const cosine=Math.max(-1, Math.min(1,dot/Math.sqrt(left*right)));
        directions.push(Math.acos(cosine)*180/Math.PI);
      }
    }
    const count=c.length/8;
    if (!(incoming>0)) throw Error('Expected nonzero incoming motion');
    directions.sort((x,y)=>x-y);
    return {
      rmsBefore: Math.sqrt(incoming/count),
      rmsAfter: Math.sqrt(outgoing/count),
      speedRatio: Math.sqrt(outgoing/incoming),
      rmsSpeedChangeRelativeToIncoming: Math.sqrt(speedChange/incoming),
      p95AngleDegrees: directions[Math.floor(directions.length*.95)],
      directionCosine: outgoing ? cross/Math.sqrt(incoming*outgoing) : null,
      relativeVelocityJump: Math.sqrt(change/incoming),
    };
  }
  window.probeMotion = ({key,fixed,dt})=>{
    const engine=mleko.engine;
    const native=engine.motionAt;
    const t=engine.motionTimeline().entries[key].time;
    const slider=document.getElementById('sceneSeek');
    slider.step='any';
    const frames=[];
    for (let k=-2;k<=2;k++) {
      const seconds=t+k*dt;
      // During the isolation run only the morph clock varies. Freeze
      // independent audio, transforms, lighting clock and abstraction.
      if(fixed) {
        engine.motionAt=(time,score,signals)=>{
          const pose=native(seconds,score,signals);
          const frozen=native(t,score,signals);
          pose.cue.controls=frozen.cue.controls;
          pose.cue.abstract=frozen.cue.abstract;
          return pose;
        };
      }
      slider.value=fixed ? t : seconds;
      grab={};
      try {
        slider.dispatchEvent(new Event('input'));
        if(!grab.particles || !grab.trails)
          throw Error('Missing draw pass: '+document.getElementById('sceneGlError').textContent);
        frames.push(grab);
      } finally {
        grab=null;
        engine.motionAt=native;
      }
    }
    const result={key,time:t};
    if (fixed && key===2) {
      // Reset and carry must have exactly the same geometry and lighting
      // at the redirect, while having different outgoing derivatives.
      if (!reference) reference = frames[2];
      else result.sameOnset = ['particles','trails'].every(name =>
        frames[2][name].every((v,i)=>v===reference[name][i]));
    }
    for (const pass of ['particles','trails']) {
      const values=frames.map(f=>f[pass]);
      result[pass]={
        count: values[0].length/8,
        position: compare(values,[0,1,3],dt),
        rgb: compare(values,[4,5,6],dt),
      };
    }
    return result;
  };
})();
"""

errors, requests = [], []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which("chromium"),
    args=['--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
) as browser:
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=800),
                            reduced_motion='no-preference')
    page.set_default_timeout(120000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url[:120]) if r.url.startswith(('http:', 'https:')) else None)
    source = (root / ('dist/'+entry+'.html')).read_text()
    page.set_content(source.replace('</head>', '<script>'+probe+'</script></head>', 1))
    page.wait_for_function("() => !!document.getElementById('scenePreview')?.dataset.pose || !document.getElementById('sceneGlError').hidden")
    expect(page.locator('#sceneGlError')).to_be_hidden()
    page.locator('#scenePreview').evaluate("c=>Object.assign(c.style, {width:'450px',height:'260px'})")
    # Four milliseconds gives enough displacement to resolve the derivatives
    # in 32-bit shader outputs while keeping the five-sample window at 16 ms.
    dt = .004

    def sample(key, fixed):
        result = page.evaluate("opts=>window.probeMotion(opts)", dict(key=key, fixed=fixed, dt=dt))
        print('key',key,'held rigs' if fixed else 'animated',
              'particle speed ratio', result['particles']['position']['speedRatio'],
              'trail speed ratio',result['trails']['position']['speedRatio'],file=sys.stderr,flush=True)
        return result

    report = dict(browser=browser.version, backend='WebGL 2 transform feedback via SwiftShader',
                  sampleStepSeconds=dt, fixed=[sample(i, True) for i in [2, 7, 8]],
                  animated=[sample(i, False) for i in [2, 7, 8]])
    page.locator('#moKey').select_option('2')
    expect(page.locator('#moMomentum')).to_have_value('carry')
    page.locator('#moMomentum').select_option('reset')
    expect(page.locator('#moMomentum')).to_have_value('reset')
    report['resetControl'] = sample(2, True)
    assert not errors, errors
    assert not requests, requests
    for row in report['fixed'] + report['animated']:
        for name, count in [('particles', 49152), ('trails', 23296)]:
            assert row[name]['count'] == count
            position = row[name]['position']
            assert position['directionCosine'] > .9999, row
            assert position['relativeVelocityJump'] < .005, row
            assert position['p95AngleDegrees'] < .5, row
            assert row[name]['rgb']['relativeVelocityJump'] < .1, row
    assert report['resetControl']['sameOnset']
    control = report['resetControl']['particles']['position']
    assert control['relativeVelocityJump'] > .9 and control['speedRatio'] < .02, control
    report.update(browserErrors=errors, network=requests)
    output = json.dumps(report, indent=2, allow_nan=False)
    (root / ('evidence/'+entry.lower()+'-vertices.json')).write_text(output+'\n')
    print(output)
