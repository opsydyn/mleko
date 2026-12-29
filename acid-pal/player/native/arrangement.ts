// DOM-free arrangement presentation. The native session bridge still has
// its own smaller protocol. This entry point has no device or file access.
import { Schema } from 'effect'
import { PushButton } from '@opsydyn/effect-knobs'
import { ChainState, chainKeys } from '../chain-model.ts'
import { historyName } from '../history-model.ts'
import { chainGesture, chainPress } from '../chain-commands.ts'

const decode = Schema.decodeUnknownSync(
  Schema.Struct({
    state: ChainState,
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
  let command
  if (press && Object.hasOwn(controls, press)) {
    const { on, disabled } = controls[press]
    const event = PushButton.update(
      false,
      { _tag: 'Down' },
      { label: press, legend: press, lit: on, disabled, ring: '#c1f959' },
    )
    if (event.events[0]?._tag === 'Pressed') command = chainPress(state, press)
  } else if (!press && gesture) command = chainGesture(state, gesture)
  return JSON.stringify({ keys: controls, command, journal: state.journal })
}
