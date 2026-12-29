declare const __WASM__: string
declare const __SCALAR__: string
declare const __PROCESSOR__: string

// No separate network request or feature probe. Old engines reject SIMD
// during validation. Only then decode and compile the scalar fallback.
export async function compileSynth() {
  const decode = (bytes: string) => Uint8Array.from(atob(bytes), c => c.charCodeAt(0))
  try {
    return { module: await WebAssembly.compile(decode(__WASM__)), simd: true }
  } catch (error) {
    if (!(error instanceof WebAssembly.CompileError)) throw error
    return { module: await WebAssembly.compile(decode(__SCALAR__)), simd: false }
  }
}

export async function prepareAudio(audio: AudioContext, fitted = false) {
  if (!audio.audioWorklet) throw new Error("AudioWorklet requires a secure context")
  const url = URL.createObjectURL(new Blob([__PROCESSOR__], { type: "text/javascript" }))
  try {
    const [{ module, simd }] = await Promise.all([
      compileSynth(),
      audio.resume(), audio.audioWorklet.addModule(url),
    ])
    const node = new AudioWorkletNode(audio, "acid-pal-pressure", {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { module, fitted },
    })
    return { module, node, simd }
  } finally {
    URL.revokeObjectURL(url)
  }
}
