import { nativeMidi, portsBridge, type Source } from './chain-ports.ts'

// One input per performance. The Effect Knobs MidiPort mount listens to all
// attached ports. Here only the device explicitly selected by the player opens.
type InputMode = 'off' | 'asking' | 'select' | 'opening' | 'port' | 'keys' | 'error'
type Routing = { direct: boolean; space: boolean; memory: boolean; develop: boolean }
export type InputView = Routing & { mode: InputMode; label: string; count: number }
export const inputOff: InputView = {
  mode: 'off', label: 'CALL + RESPONSE', count: 0, direct: true, space: false, memory: false, develop: false,
}
export const canRoute = (mode: InputMode) => mode !== 'opening' && mode !== 'port' && mode !== 'keys'
type Receiver = {
  midiMode: (mode: number) => void
  midi: (status: number, pitch: number, velocity: number, timeStamp: number) => void
}
const keys = new Map(['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'].map((k, i) =>
  ['Key' + k, [36, 38, 39, 41, 43, 44, 46, 48][i]] as const))

export function midiInput(receiver: Receiver, display: (view: InputView) => void,
  browser: Pick<Navigator, 'requestMIDIAccess'> = navigator, bridge = portsBridge()) {
  let view = inputOff
  let generation = 0
  let access: MIDIAccess | undefined
  let native: ReturnType<typeof nativeMidi> | undefined
  let ports: (MIDIInput | Source)[] = []
  let index = 0
  let port: MIDIInput | undefined
  const held = new Set<number>()
  // Direct, literal memory and developing memory each have a Space variant.
  const route = () => {
    if (!view.direct) return 1
    const base = !view.memory ? 3 : view.develop ? 7 : 5
    return base + Number(view.space)
  }
  const show = (mode: InputMode, label: string, routing?: Partial<Routing>) => {
    view = { ...view, ...routing, mode, label, count: ports.length }
    display(view)
  }
  const release = (timeStamp: number) => {
    for (const pitch of held) receiver.midi(0x80, pitch, 0, timeStamp)
    held.clear()
  }
  const hear = (event: MIDIMessageEvent) => {
    if (view.mode !== 'port' || port !== event.currentTarget) return
    const d = event.data
    if (d?.length !== 3 || d[0] < 0x80 || d[0] >= 0xa0 || d[1] > 127 || d[2] > 127) return
    receiver.midi(d[0], d[1], d[2], event.timeStamp)
  }
  const close = (message = '') => {
    if (view.mode === 'off' && !message) return
    generation++
    native?.close()
    native = undefined
    access?.removeEventListener('statechange', changed)
    access = undefined
    if (port) {
      port.removeEventListener('midimessage', hear)
      void port.close().catch(() => {})
      port = undefined
    }
    if (view.mode === 'keys' || view.mode === 'port') receiver.midiMode(0)
    held.clear()
    ports = []
    index = 0
    if (message) show('error', message)
    else show('off', inputOff.label)
  }
  const choice = () => {
    const label = ports[index]?.name?.trim() || 'Input'
    show('select', ports.length ? (index + 1) + '/' + ports.length + ' · ' + label : 'Connect a MIDI input or use Keys')
  }
  function changed() {
    if (!access) return
    const previous = ports[index]
    ports = Array.from(access.inputs.values()).filter(input => input.state === 'connected')
    if (port) {
      if (!ports.includes(port)) close('MIDI disconnected')
      return
    }
    index = Math.max(0, ports.indexOf(previous))
    choice()
  }
  async function discover() {
    if (bridge) {
      show('asking', 'Looking for MIDI inputs')
      native = nativeMidi(bridge, {
        list(sources) {
          const previous = ports[index]?.id
          ports = sources
          index = Math.max(0, ports.findIndex(p => p.id === previous))
          choice()
        },
        ready(input) {
          receiver.midiMode(route())
          show('port', input.name.trim() || 'MIDI input')
        },
        note: (...args) => receiver.midi(...args),
        failed: close,
      })
      return native.discover()
    }
    if (!browser.requestMIDIAccess) return show('error', 'No Web MIDI · use Keys')
    const token = ++generation
    show('asking', 'Allow MIDI access or use Keys')
    try {
      const result = await browser.requestMIDIAccess({ sysex: false })
      if (token !== generation) return
      access = result
      access.addEventListener('statechange', changed)
      changed()
    } catch {
      if (token === generation) close('MIDI unavailable · use Keys')
    }
  }
  async function arm() {
    const token = generation
    const input = ports[index]
    show('opening', 'Opening input…')
    if (!('open' in input)) return native?.arm(input)
    port = input
    try {
      await input.open()
      if (token !== generation) {
        if (port !== input) await input.close()
        return
      }
      if (input.state !== 'connected') return close('MIDI disconnected')
      receiver.midiMode(route())
      show('port', input.name?.trim() || 'MIDI input')
      input.addEventListener('midimessage', hear)
    } catch {
      if (token === generation) close('Cannot open input · use Keys')
    }
  }
  return {
    close,
    release,
    press(id: string) {
      const { mode } = view
      // Discovery may still be in flight. Freeze the selected route once
      // opening starts so the enabled input always agrees with the panel.
      if (id === 'midiDirect' || id === 'midiExchange') {
        if (canRoute(mode)) show(mode, view.label, { direct: id === 'midiDirect' })
      } else if (id === 'midiSpace') {
        if (canRoute(mode) && view.direct) show(mode, view.label, { space: !view.space })
      } else if (id === 'midiMemory') {
        if (canRoute(mode) && view.direct) show(mode, view.label, { memory: !view.memory, develop: false })
      } else if (id === 'midiDevelop') {
        if (canRoute(mode) && view.direct && view.memory) show(mode, view.label, { develop: !view.develop })
      } else if (id === 'midiOff') close()
      else if (id === 'midiInput' && (mode === 'off' || mode === 'error')) void discover()
      else if (id === 'midiNext' && mode === 'select' && ports.length > 1) {
        index = (index + 1) % ports.length
        choice()
      } else if (id === 'midiArm' && mode === 'select' && ports.length) void arm()
      else if (id === 'midiKeys' && mode !== 'keys') {
        close()
        receiver.midiMode(route())
        show('keys', 'A S D F G H J K · Shift accents')
      } else if (id === 'midiReset' && (mode === 'keys' || mode === 'port')) {
        held.clear()
        native?.forget()
        receiver.midiMode(2)
      }
    },
    keyboard(event: KeyboardEvent) {
      const pitch = keys.get(event.code)
      if (view.mode !== 'keys' || pitch === undefined) return false
      if (event.type === 'keyup') {
        if (!held.delete(pitch)) return false
        receiver.midi(0x80, pitch, 0, event.timeStamp)
      } else {
        if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false
        if (!event.repeat && !held.has(pitch)) {
          held.add(pitch)
          receiver.midi(0x90, pitch, event.shiftKey ? 116 : 78, event.timeStamp)
        }
      }
      return true
    },
  }
}
