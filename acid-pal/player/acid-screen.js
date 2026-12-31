import { expression } from './acid-expression.mjs'
import { Effect } from 'effect'
import { openSurface } from '../../packages/webgpu/src/surface.ts'
import { openCathodeRay } from '../../packages/webgpu/src/cathode-ray.ts'

// Render the compiler's arithmetic on the GPU, then use Mleko's own tube pass.
function webgpu(canvas) {
  return Effect.gen(function* () {
    const gpu = yield* openSurface(canvas)
    const tube = yield* openCathodeRay(gpu)
    const { device, context, format } = gpu
    const module = device.createShaderModule({ code: `
      @group(0) @binding(0) var<uniform> inputs: array<vec4f,22>;
      @group(0) @binding(1) var previous: texture_2d<f32>;
      @group(0) @binding(2) var filtering: sampler;
      @vertex fn vertex(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
        return vec4f(f32((i << 1u) & 2u)*2.-1., f32(i & 2u)*2.-1., 0., 1.);
      }
      fn milkShader(uv:vec2f) -> vec3f {
        ${__ACID_WGSL__}
      }
      @fragment fn fragment(@builtin(position) p:vec4f) -> @location(0) vec4f {
        return vec4f(milkShader(p.xy/inputs[19].yz), 1.);
      }` })
    const pipeline = yield* Effect.tryPromise(() => device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module, entryPoint:'vertex' },
      fragment: { module, entryPoint:'fragment', targets:[{format}] },
    }))
    const buffer = device.createBuffer({size:352, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST})
    // Alternate the tube's own offscreen targets. Only the unbent image
    // feeds the next draw, so scanlines and CRT noise never accumulate.
    const empty = device.createTexture({ size:[1,1], format, usage:GPUTextureUsage.TEXTURE_BINDING })
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      empty.destroy()
      buffer.destroy()
    }))
    const sampler = device.createSampler({minFilter:'linear', magFilter:'linear'})
    const groups = new WeakMap()
    function inputs(view) {
      if (!groups.has(view)) {
        groups.set(view, device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            {binding:0, resource:{buffer}},
            {binding:1, resource:view},
            {binding:2, resource:sampler},
          ],
        }))
      }
      return groups.get(view)
    }
    let previous = empty.createView(), alternate = false
    return {
      failure: gpu.failure,
      draw(data, settings) {
        device.queue.writeBuffer(buffer, 0, data)
        tube.paint(alternate ? 'acid-man-b' : 'acid-man-a', context.getCurrentTexture().createView(), canvas.width, canvas.height, view => {
          const encoder = device.createCommandEncoder()
          const pass = encoder.beginRenderPass({colorAttachments:[
            {view, loadOp:'clear', storeOp:'store', clearValue:[0,0,0,1]},
          ]})
          pass.setPipeline(pipeline)
          pass.setBindGroup(0, inputs(previous))
          pass.draw(3)
          pass.end()
          device.queue.submit([encoder.finish()])
          previous = view
          alternate = !alternate
        }, settings)
      },
    }
  })
}

// Some embedded browsers have WebGL 2 but no WebGPU. Use the exact compiled
// Milk composite with a lighter glass treatment there.
function webgl(canvas) {
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false})
  if (!gl) throw Error('WebGL 2 unavailable')
  function programFor(fragment) {
    const program = gl.createProgram()
    function attach(type, body) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, '#version 300 es\nprecision highp float;\n' + body)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    attach(gl.VERTEX_SHADER, `void main(){
      gl_Position=vec4(float((gl_VertexID<<1)&2)*2.-1.,float(gl_VertexID&2)*2.-1.,0.,1.);
    }`)
    attach(gl.FRAGMENT_SHADER, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    return program
  }
  const score = programFor(__ACID_GLSL__ + `
    out vec4 color;
    void main(){
      vec2 uv=gl_FragCoord.xy/vec2(milkInputs[77],milkInputs[78]);
      color=vec4(milkShader(uv,uv),1.);
    }`)
  const tube = programFor(`
    uniform highp sampler2D picture;
    out vec4 color;
    void main(){
      vec2 uv=gl_FragCoord.xy/vec2(textureSize(picture,0));
      vec2 c=vec2(uv.x,1.-uv.y)*2.-1.;
      vec2 bent=c*(1.+c.yx*c.yx*vec2(.13,.18))*.5+.5;
      float scan=.88+.12*cos(2.0944*gl_FragCoord.y);
      color=vec4(texture(picture,bent).rgb*scan*(1.-.25*dot(c,c)),1.);
    }`)
  const inputs = gl.getUniformLocation(score,'milkInputs[0]')
  const target = gl.createFramebuffer()
  let previous = gl.createTexture(), current = gl.createTexture()
  let width = 0, height = 0
  return {
    failure: Effect.never,
    draw(data) {
      if (width !== canvas.width || height !== canvas.height) {
        width = canvas.width
        height = canvas.height
        gl.viewport(0,0,width,height)
        for (const texture of [previous, current]) {
          gl.bindTexture(gl.TEXTURE_2D,texture)
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,target)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,current,0)
      gl.bindTexture(gl.TEXTURE_2D,previous)
      gl.useProgram(score)
      gl.uniform1fv(inputs,data,0,85)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      gl.bindTexture(gl.TEXTURE_2D,current)
      gl.useProgram(tube)
      gl.drawArrays(gl.TRIANGLES,0,3)
      const old = previous
      previous = current
      current = old
    },
    dispose() {
      gl.deleteTexture(previous)
      gl.deleteTexture(current)
      gl.deleteFramebuffer(target)
      gl.deleteProgram(score)
      gl.deleteProgram(tube)
    },
  }
}

// Move one surface between the instrument and a clean projection view.
// Keep the viewport overlay when an embedded viewer denies fullscreen.
function projection(host, canvas, refresh) {
  const stage = document.createElement('button')
  stage.className = 'acidStage'
  stage.type = 'button'
  stage.setAttribute('aria-label', 'Exit Acid Man full screen')
  const app = document.getElementById('app')
  const close = () => {
    if (!stage.isConnected) return
    if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {})
    document.body.classList.remove('acidProjecting')
    app.inert = false
    host.append(canvas)
    stage.remove()
    host.focus({preventScroll:true})
    refresh()
  }
  const open = () => {
    if (stage.isConnected) return
    document.body.append(stage)
    stage.append(canvas)
    app.inert = true
    document.body.classList.add('acidProjecting')
    stage.focus({preventScroll:true})
    stage.requestFullscreen?.().catch(() => {})
    refresh()
  }
  const changed = () => { if (!document.fullscreenElement) close() }
  const escape = event => {
    if (event.key === 'Escape' && stage.isConnected) {
      event.preventDefault()
      close()
    }
  }
  host.addEventListener('click',open)
  stage.addEventListener('click',close)
  document.addEventListener('fullscreenchange',changed)
  document.addEventListener('keydown',escape)
  return () => {
    close()
    host.removeEventListener('click',open)
    document.removeEventListener('fullscreenchange',changed)
    document.removeEventListener('keydown',escape)
  }
}

export function screen() {
  const data = new Float32Array(88)
  let state, refresh = () => {}
  function show(host, useGpu) {
    return Effect.gen(function* () {
      const canvas = document.createElement('canvas')
      const renderer = useGpu ? yield* webgpu(canvas) : yield* Effect.try(() => webgl(canvas))
      host.replaceChildren(canvas)
      host.dataset.renderer = useGpu ? 'mleko-crt' : 'webgl2'
      const reduced = matchMedia('(prefers-reduced-motion: reduce)')
      let last = -Infinity, pending = 0, active = false, previousTime
      function draw(now) {
        pending = 0
        if (!state || document.hidden) return
        const playing = !!state.mode && !reduced.matches
        if (active && playing && now-last < (state.eco ? 100 : 33)) { refresh(); return }
        active = playing
        last = now
        const surface = canvas.parentElement
        if (!surface) return
        // Bound CRT fill cost on Retina and external displays.
        const scale = Math.min(2, devicePixelRatio, 1920 / Math.max(surface.clientWidth, surface.clientHeight))
        const w = Math.round(surface.clientWidth*scale), h = Math.round(surface.clientHeight*scale)
        if (!w || !h) return
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
          previousTime = undefined
        }
        const elapsed = playing && previousTime !== undefined ? state.time - previousTime : 0
        previousTime = playing ? state.time : undefined
        data[0] = playing ? state.time : 0
        data[9] = playing ? Math.min(1,state.peak) : 0
        data[10] = playing ? Math.log(Math.max(40,state.values[0])/40)/Math.log(150) : 0
        data[11] = playing ? state.values[1] : 0
        data[12] = playing ? state.values[4] : 0
        data[13] = playing && state.replies?.midi?.key ? 1 : 0
        const face = expression(state)
        if (host.dataset.expression !== face) {
          host.dataset.expression = face
          host.setAttribute('aria-label', 'Show Acid Man full screen, ' + face)
        }
        data[14] = Number(face === 'listening')
        data[15] = Number(face === 'answering')
        data[16] = Number(face === 'building')
        data[17] = Number(face === 'breakdown')
        data[18] = playing ? state.time * state.bpm / 60 : 0
        data[19] = elapsed > 0 && elapsed <= 0.25 ? elapsed : 0
        data[77] = w
        data[78] = h
        renderer.draw(data,{time:data[0],warm:1,still:!playing})
      }
      refresh = () => { if (!pending) pending = requestAnimationFrame(draw) }
      const observer = new ResizeObserver(refresh)
      observer.observe(canvas)
      const detach = projection(host, canvas, refresh)
      reduced.addEventListener('change',refresh)
      document.addEventListener('visibilitychange',refresh)
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        detach()
        observer.disconnect()
        cancelAnimationFrame(pending)
        reduced.removeEventListener('change',refresh)
        document.removeEventListener('visibilitychange',refresh)
        refresh = () => {}
        renderer.dispose?.()
        canvas.remove()
      }))
      refresh()
      yield* renderer.failure
    }).pipe(Effect.scoped)
  }
  return {
    update(next) { state = next; refresh() },
    run(host) {
      return show(host,true).pipe(
        Effect.catchCause(() => show(host,false)),
        Effect.catchCause(() => Effect.sync(() => { host.textContent = '☻' })),
        Effect.andThen(Effect.never),
      )
    },
  }
}
