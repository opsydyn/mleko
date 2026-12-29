// DOM-free arrangement presentation. The native session bridge still has
// its own smaller protocol. This entry point has no device or file access.
import { Schema } from 'effect'
import { PushButton } from '@opsydyn/effect-knobs'
import { controlFields, chainKeys, mixButtons, mixFrozen } from '../chain-model.ts'
import { button } from '../instrument.ts'
import { defaultMix } from '../chain-engine.ts'
import {
  evolutionPress, evolutionWindow, initialRoute, liveEvolveKey, personalities,
  personalityPress, personalityWindow, stages,
} from '../personality.ts'
import { historyName } from '../history-model.ts'
import { chainGesture, chainPress } from '../chain-commands.ts'

const style = Schema.Literals(personalities.map(p => p.value))
const decode = Schema.decodeUnknownSync(
  Schema.Struct({
    state: Schema.Struct({
      ...controlFields,
      mix: Schema.optionalKey(Schema.Array(Schema.Number)),
      mixOpen: Schema.optionalKey(Schema.Boolean),
      route: Schema.optionalKey(Schema.Struct({ from: style, via: style, to: style })),
    }),
    press: Schema.optionalKey(Schema.String),
    name: Schema.optionalKey(Schema.String),
    gesture: Schema.optionalKey(
      Schema.Union([
        Schema.Struct({ _tag: Schema.Literal('Turn'), index: Schema.Number, value: Schema.Number }),
        Schema.Struct({ _tag: Schema.Literal('Hold'), index: Schema.Number }),
      ]),
    ),
  }),
)

export function arrangement(json: string): string {
  const { state: initial, press, gesture, name } = decode(JSON.parse(json))
  const state = name === undefined ? initial : { ...initial, ...historyName(initial, name) }
  const { keys, slots } = chainKeys(state)
  const controls: typeof slots = { ...keys, ...slots }
  const route = state.route ?? initialRoute
  const draft = button(personalityWindow(state).disabled)
  for (const { id } of personalities) controls[id] = draft
  for (const stage of stages) controls['arc-' + stage] = draft
  controls.arcDraft = button(evolutionWindow(state).disabled)
  controls.liveEvolve = liveEvolveKey(state)
  controls.useRoute = button(!evolutionPress(state, route, 'useRoute'))
  const mix = state.mix ?? defaultMix
  controls.duetMix = button(false, !!state.mixOpen)
  controls.mixReset = button(mixFrozen(state))
  for (const [id, index] of Object.entries(mixButtons))
    controls[id] = button(mixFrozen(state), !!mix[index])
  let command
  if (press && Object.hasOwn(controls, press)) {
    const { on, disabled } = controls[press]
    const event = PushButton.update(
      false,
      { _tag: 'Down' },
      { label: press, legend: press, lit: on, disabled, ring: '#c1f959' },
    )
    if (event.events[0]?._tag === 'Pressed') {
      if (press === 'duetMix') command = { kind: 'set', values: { mixOpen: !state.mixOpen } }
      else if (press === 'mixReset') command = { kind: 'key', id: press }
      else if (Object.hasOwn(mixButtons, press)) {
        const index = mixButtons[press as keyof typeof mixButtons]
        command = { kind: 'mix', index, value: mix[index] ? 0 : 1 }
      } else command = evolutionPress(state, route, press) ?? personalityPress(state, press) ?? chainPress(state, press)
    }
  } else if (!press && gesture) command = chainGesture(state, gesture)
  return JSON.stringify({ keys: controls, command, journal: state.journal })
}
