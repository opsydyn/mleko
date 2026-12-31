import type { State } from './chain-view.ts'
import type { Effect } from 'effect'
export function screen(): {
  update(state: State): void
  run(host: HTMLElement): Effect.Effect<never>
}
