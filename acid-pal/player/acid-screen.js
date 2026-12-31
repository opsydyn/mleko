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
    const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[{binding:0, resource:{buffer}}]})
    return {
      failure: gpu.failure,
      draw(data, settings) {
        device.queue.writeBuffer(buffer, 0, data)
        tube.paint('acid-man', context.getCurrentTexture().createView(), canvas.width, canvas.height, view => {
          const encoder = device.createCommandEncoder()
          const pass = encoder.beginRenderPass({colorAttachments:[
            {view, loadOp:'clear', storeOp:'store', clearValue:[0,0,0,1]},
          ]})
          pass.setPipeline(pipeline)
          pass.setBindGroup(0, group)
          pass.draw(3)
          pass.end()
          device.queue.submit([encoder.finish()])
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
  attach(gl.FRAGMENT_SHADER, __ACID_GLSL__ + `
    out vec4 color;
    void main(){
      vec2 uv=gl_FragCoord.xy/vec2(milkInputs[77],milkInputs[78]);
      vec2 c=vec2(uv.x,1.-uv.y)*2.-1.;
      vec2 bent=c*(1.+c.yx*c.yx*vec2(.13,.18))*.5+.5;
      vec3 face=milkShader(bent,bent);
      float scan=.88+.12*cos(2.0944*gl_FragCoord.y);
      color=vec4(face*scan*(1.-.25*dot(c,c)),1.);
    }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const inputs = gl.getUniformLocation(program,'milkInputs[0]')
  return { failure:Effect.never, draw(data) {
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.uniform1fv(inputs,data,0,85)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }}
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
      let last = -Infinity, pending = 0, active = false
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
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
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
