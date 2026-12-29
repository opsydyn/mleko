// Device geometry and digit segments are renderer details. Selection,
// availability, readouts and all commands come from the session projection.
import { PushButton, cells, litSegments, meterTravel } from '@opsydyn/effect-knobs'
import { panel, press, receive, two, type KeyId, type Reply, type Session } from '../studio-session.ts'

type Request = { reply?: Reply; press?: string; confirmed?: boolean }
type Key = {
  id: string
  text: string
  label: string
  rect: number[]
  disabled: boolean
  on: boolean
  pad?: { number: string; playing: boolean; selected: boolean; accent: boolean; slide: boolean; gate: number }
}
const lcd = (value: string, count: number) =>
  cells(value, count).map((c) => (c.kind === 'Digit' ? c.lit : ''))
let session: Session | undefined

export function deck({ reply, press: id, confirmed }: Request) {
  if (reply) session = receive(reply, session)
  if (!session) throw Error('Missing session snapshot')
  let view = panel(session)
  let result: ReturnType<typeof press> = {}
  if (id) {
    const pad = view.pads.find((p) => p.id === id)
    const key = pad ?? (Object.hasOwn(view.keys, id) ? view.keys[id as KeyId] : undefined)
    if (key) {
      const event = PushButton.update(
        false,
        { _tag: 'Down' },
        {
          label: pad?.label ?? id,
          legend: pad?.text ?? id,
          disabled: key.disabled,
          lit: key.on,
          ring: '#c1f959',
        },
      )
      if (event.events[0]?._tag === 'Pressed') result = press(view, id, confirmed)
    }
    if (result.selection) {
      session = result.selection
      view = panel(session)
    }
  }
  const r = session.reply
  const { bar, pattern } = r.position
  const keys: Key[] = []
  function key(id: KeyId, text: string, x: number, y: number, w: number, label = text) {
    keys.push({ id, text, label, rect: [x, y, w, 31], ...view.keys[id] })
  }
  key('play', 'PLAY', 28, 82, 68)
  key('stop', 'STOP', 101, 82, 66)
  key('reset', 'RESET', 172, 82, 65, 'Release all five holds')
  key('saw', 'SAW', 256, 82, 52)
  key('square', 'SQUARE', 313, 82, 68)
  key('large', '512', 400, 82, 50, 'Request 512 frames')
  key('small', '256', 455, 82, 50, 'Request 256 frames')
  key('open', 'OPEN', 524, 82, 63, 'Open score or take')
  key('demo', 'DEMO', 592, 82, 61, 'Load Pressure Evolution')
  key('score', 'SAVE SCORE', 658, 82, 114)
  view.pads.forEach(
    ({ id, text, label, disabled, on, number, playing, selected, accent, slide, gate }, i) => {
      keys.push({
        id,
        text,
        label,
        disabled,
        on,
        rect: [28 + 46 * i + 6 * Math.floor(i / 4), 148, 40, 53],
        pad: { number, playing, selected, accent, slide, gate },
      })
    },
  )
  key('previous', 'BAR −', 28, 211, 57)
  key('next', 'BAR +', 90, 211, 57)
  key('lower', 'PITCH −', 161, 211, 65)
  key('raise', 'PITCH +', 231, 211, 65)
  key('shorter', 'GATE −', 301, 211, 61)
  key('longer', 'GATE +', 367, 211, 61)
  key('accent', 'ACCENT', 442, 211, 68)
  key('slide', 'SLIDE', 515, 211, 56)
  key('tie', 'TIE', 576, 211, 49)
  key('rest', view.isNote ? 'REST' : 'NOTE', 630, 211, 58)
  key('undo', 'UNDO', 702, 211, 70)
  key('record', 'RECORD', 271, 534, 96)
  key('replay', 'REPLAY', 373, 534, 94)
  key('save', 'SAVE TAKE', 473, 534, 109)
  key('wav', 'WAV', 588, 534, 81)
  key('discard', 'CLEAR', 675, 534, 97)
  const time = two(Math.floor(view.seconds / 60)) + two(view.seconds % 60)
  return {
    keys,
    command: result.command,
    confirm: !!result.confirm,
    status: view.status,
    take: view.takeLabel,
    info: view.takeInfo,
    message: view.message,
    warning: view.fault,
    timing: view.timing,
    health: r.meter.callbacks
      ? r.meter.max_frames + ' FR   /   ' + r.xruns + ' XRUN'
      : r.period + ' FR   /   REQUEST',
    title: r.name,
    sequence:
      'BAR ' +
      two(bar) +
      '/' +
      r.bars +
      '     PAT ' +
      two(pattern) +
      '     STEP ' +
      two(view.selected + 1) +
      '     ' +
      view.pads[view.selected].detail,
    level: litSegments(meterTravel(view.peak), 22),
    clock: [lcd(time, 4), lcd(String(bar), 3), lcd(String(r.bpm), 3), lcd(String(r.swing), 2)],
  }
}
