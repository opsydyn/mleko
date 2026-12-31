import { nextStep } from '@opsydyn/effect-knobs'
import { Effect } from 'effect'
import { Mount } from 'effect/ui'

// Keep the Effect Knobs keys, their musical names and their activation handlers.
// The focus cursor is local to the mounted rail, independent of the playhead.
export const RailFocus = Mount.make('ChainRailFocus', {}, (row: HTMLElement) =>
  Effect.callback<never>((_, signal) => {
    let cursor: HTMLButtonElement | undefined
    function sync() {
      const buttons = [...row.querySelectorAll('button')]
      const enabled = buttons.filter(button => !button.disabled)
      cursor = enabled.find(button => button === document.activeElement)
        ?? enabled.find(button => button === cursor)
        ?? enabled.find(button => button.getAttribute('aria-pressed') === 'true')
        ?? enabled[0]
      for (const button of buttons) {
        const index = button === cursor ? '0' : '-1'
        if (button.getAttribute('tabindex') !== index) button.setAttribute('tabindex', index)
      }
    }

    row.addEventListener('focusin', sync, { signal })
    row.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
      if (!(event.target instanceof HTMLButtonElement)) return
      if (!event.key.startsWith('Arrow') && event.key !== 'Home' && event.key !== 'End') return
      // Each bank has a contiguous set of enabled keys, then empty slots.
      const keys = [...row.querySelectorAll<HTMLButtonElement>('button:enabled')]
      const from = keys.indexOf(event.target)
      if (from < 0) return
      const top = keys[0].getBoundingClientRect().top
      const columns = keys.filter(key => Math.abs(key.getBoundingClientRect().top - top) < 1).length
      const to = nextStep(event.key, from, keys.length, columns)
      if (to === undefined) return
      event.preventDefault()
      if (to !== from) keys[to].focus()
    }, { signal })

    // Page changes can replace keys. Playback can disable a whole rail.
    // Ignore meter, playhead and selection updates, and never move focus here.
    const observer = new MutationObserver(sync)
    observer.observe(row, { childList: true, subtree: true, attributeFilter: ['disabled'] })
    sync()
    return Effect.sync(() => observer.disconnect())
  }),
)
