import { RailFocus } from './chain-rail-focus.ts'
import { workspace, takeAction } from './workspace.ts'
import { Html } from 'effect/ui/html'
import { UiSchema } from 'effect/ui'
import { Schema } from 'effect'
import { Entry, Knob, Lcd, Meter, Panel, Screw, screwTurns } from '@opsydyn/effect-knobs'
import { Brand } from './brand.ts'
import { voiceButton, voiceControls } from './voice-controls.ts'
import { automation, chainPanel, controlFields, midiStats, mixButtons, mixFrozen, mode, rails, sectionFields, sections } from './chain-model.ts'
import { dialProps, displayNumber } from './voice-scale.ts'
import type { Button } from './instrument.ts'
import { canStage, ready, joins } from './scene-merge.ts'
import { button } from './instrument.ts'
import { JournalView, confirmation, historyKeys } from './history-model.ts'
import { channels } from './channels.ts'
import { canRoute } from './midi-input.ts'
import { evolutionWindow, liveDirection, liveEvolveKey, personalities, personalityWindow, stages } from './personality.ts'

export const two = (n: number) => String(n).padStart(2, '0')
const green = '#c1f959',
  amber = '#ffac52',
  red = '#ff795e'
export const Action = UiSchema.TaggedEnum({
  Key: { id: Schema.String },
  Name: { value: Schema.String, submit: Schema.Boolean },
  Turn: { index: Schema.Number, value: Schema.Number },
  Mix: { index: Schema.Number, value: Schema.Number },
  Hold: { index: Schema.Number },
})
export type Action = typeof Action.Type
const number = Schema.Number,
  bool = Schema.Boolean,
  str = Schema.String
const style = Schema.Literals(personalities.map((p) => p.value))
const inputView = Schema.Struct({
  direct: bool,
  space: bool,
  memory: bool,
  develop: bool,
  mode: Schema.Literals(['off', 'asking', 'select', 'opening', 'port', 'keys', 'error']),
  label: str,
  count: number,
})
const momentView = Schema.Struct({
  visible: bool, canMark: bool, canSave: bool, queued: number, count: number,
  a: str, b: str, canCycleA: bool, canCycle: bool, canListen: bool, playing: bool, sideB: bool, detail: str,
  choice: str, borrowed: bool, canPrefer: bool, canUnpick: bool, memoryLabel: str, canRecall: bool, recall: bool,
  slots: Schema.Array(str), fullSet: bool, canSet: bool,
})
const State = Schema.Struct({
  desk: Schema.Literals(['perform', 'edit', 'review']),
  input: inputView,
  moments: momentView,
  mixOpen: bool,
  mix: Schema.Array(number),
  route: Schema.Struct({ from: style, via: style, to: style }),
  ...controlFields,
  name: str,
  message: str,
  warning: bool,
  points: Schema.Array(Schema.Array(number)),
  time: number,
  peak: number,
  rate: number,
  size: number,
  misses: Schema.NullOr(number),
  auto: str,
  chart: str,
  labels: Schema.Array(str),
  info: Schema.Array(str),
  moves: number,
  takeSeconds: number,
})
export type State = typeof State.Type
const row = Array.from({ length: 16 }, (_, i) => i)
const bolts = screwTurns('Pressure', 4)

// Keep the LCD, sequencer and voice controls independent. Effect UI skips
// a child's view when its inputs are unchanged between meter readings.
const messaging = { model: Schema.Null, message: Action, events: Action }
const forward = (action: Action) => action
function buttons(h: Html.H<Action>) {
  const button = voiceButton(h)
  const icons = { play: 'play', stop: 'stop', record: 'record', replay: 'return' } as const
  const shortcuts: Record<string, string> = { stop: 'Escape', record: 'R', jamKeys: 'Shift+R', replay: 'T', punch: 'P' }
  return (id: string, text: string, flags: Button, title = text, color = green) => {
    const icon = icons[id as keyof typeof icons]
    const shortcut = shortcuts[id]
    const panel = id === 'history' ? 'journalPanel' : id === 'duetMix' ? 'voicePanel' : ''
    const command = !!icon || ['jamKeys', 'save', 'clear', 'cancelClear', 'buffer', 'momentMark'].includes(id)
    return button(id, text, Action.Key({ id }), flags.on, flags.disabled, icon, title, color, {
      command,
      ...(command || panel ? { label: text } : {}),
      ...(shortcut ? { shortcut } : {}),
      ...(panel ? { discloses: { panel, open: flags.on } } : {}),
    })
  }
}
// Indicate the confirmed input path, never a pending request to arm it.
function readyInput(input: typeof inputView.Type, stats?: typeof midiStats.Type) {
  const direct = input.direct
  return (input.mode === 'keys' || input.mode === 'port') && !!stats?.armed &&
    direct === stats.direct && (direct && input.space) === stats.space &&
    (direct && input.memory) === stats.memory && (direct && input.memory && input.develop) === stats.develop
}

const Clock = Html.component({
  name: 'ChainClock',
  props: Schema.Struct({
    time: number, bar: number, bpm: number, swing: number,
    recording: bool, keys: bool, midi: bool, held: bool, reply: bool,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const div = (cls: string) => h.div.attr('class', cls)
    const clock = Math.floor(m.time / 60) + ':' + two(Math.floor(m.time % 60))
    return div('screen').children(
      Lcd(h, {
        label: 'Transport',
        fit: 320,
        annunciators: {
          label: [m.recording && 'Recording', m.keys && 'Keys ready', m.midi && 'MIDI ready',
            m.held && 'Manual hold', m.reply && 'Astra replying'].filter(Boolean).join(', ') || 'Standby',
          items: [
            { text: 'REC', lit: m.recording }, { text: 'KEYS', lit: m.keys },
            { text: 'MIDI', lit: m.midi }, { text: 'HOLD', lit: m.held }, { text: 'REPLY', lit: m.reply },
          ],
        },
        ink: green,
        readouts: [
          { caption: 'TIME', value: clock, digits: 5 },
          { caption: 'BAR', value: two(m.bar), digits: 3 },
          { caption: 'BPM', value: String(m.bpm), digits: 3 },
          { caption: 'SWING %', value: String(m.swing), digits: 2 },
        ],
      }),
    )
  },
})
const Rails = Html.component({
  name: 'ChainRails',
  props: Schema.Struct({
    pending: number,
    latched: number,
    bar: number,
    first: number,
    last: number,
    pattern: number,
    order: Schema.Array(number),
    bankPage: number,
    chainPage: number,
    patterns: number,
    latch: bool,
    evolving: bool,
    mode,
    loading: bool,
    locked: bool,
    take: bool,
    exporting: bool,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const div = (cls: string) => h.div.attr('class', cls)
    const span = (cls: string, text: string) => h.span.attr('class', cls).children(text)
    const label = (text: string) => span('label', text)

    const key = buttons(h)
    const rail = rails(m)
    const { active, pending, keys } = rail
    const page = m.chainPage * 16
    const queued = pending === -1 ? 'CHAIN' : (m.pending > 64 ? 'LATCH ' : 'FILL ') + two(pending)
    const launch = active
      ? m.pending
        ? queued + '  →  BAR ' + two(m.bar + 1)
        : m.latched
          ? 'LATCHED  ' + two(m.latched)
          : m.mode === 'loop'
            ? 'LOOP'
            : m.mode === 'punch'
              ? 'PUNCH'
              : m.mode === 'replay' || m.mode === 'buffer'
                ? 'TAKE'
                : 'ON CHAIN'
      : m.patterns + ' PATTERNS'

    return div('rails').children(
      div('railTitle').children(
        label('Pattern bank'),
        span('signal' + (m.pending ? ' hot' : ''), launch),
        div('pages').children(
          ['A', 'B', 'C', 'D'].map((s, i) => key('page' + i, s, rail.page(i), 'Bank ' + s)),
        ),
        div('cues').children(
          key('fill', 'FILL', keys.fill, m.evolving
            ? 'Play one pad as a one-bar call. Astra listens for a motif to answer.'
            : 'One bar, then return'),
          key('latch', 'LATCH', keys.latch, m.evolving ? 'Latch a pad to end evolution and repeat it' : 'Repeat until Chain', amber),
          key('return', 'CHAIN', keys.return, 'Return at the next downbeat'),
          key('cancel', 'CANCEL', keys.cancel, 'Cancel the queued launch'),
        ),
      ),
      div('padRail').attr('role', 'group').attr('aria-label', 'Pattern pads').onMount(RailFocus()).children(
        row.map((i) => {
          const n = 16 * m.bankPage + i + 1,
            waiting = n === pending,
            on = m.pattern === n
          return div('pad' + (waiting ? ' pending' : '') + (on ? ' current' : ''))
            .key('p' + i)
            .children(
              key(
                'pad' + n,
                n <= m.patterns ? two(n) : '·',
                rail.pad(n),
                (active ? 'Queue pattern ' : 'Select pattern ') + n,
                waiting ? amber : green,
              ),
            )
        }),
      ),
      div('railTitle second').children(
        label('Bar chain'),
        span('signal', 'BAR ' + two(m.bar) + ' / ' + m.order.length),
        div('pages').children(
          key('back', '−16', keys.back, 'Previous 16 bars'),
          key('forward', '+16', keys.forward, 'Next 16 bars'),
        ),
        div('arrange').children(
          key('assign', 'ASSIGN', keys.assign),
          key('insert', 'INSERT', keys.insert),
          key('remove', 'DELETE', keys.remove),
          key('solo', 'ONE BAR', keys.solo),
          key('double', '×2', keys.double, 'Double the chain'),
        ),
      ),
      div('barRail').attr('role', 'group').attr('aria-label', 'Bar chain').onMount(RailFocus()).children(
        row.map((i) => {
          const n = page + i + 1,
            live = active && n === m.bar
          const p = live ? m.pattern : m.order[n - 1]
          const override = live && p !== m.order[n - 1]
          const marked = (m.first > 1 || m.last < m.order.length) && n >= m.first && n <= m.last
          return div('bar' + (m.bar === n ? ' current' : '') + (marked ? ' marked' : ''))
            .key('b' + i)
            .children(
              span('index', two(n)),
              key(
                'bar' + n,
                p ? two(p) : '·',
                rail.bar(n),
                'Bar ' + n + (p ? ', pattern ' + p : ''),
                override ? amber : green,
              ),
            )
        }),
      ),
    )
  },
})
// The plot reads the stored downbeats, never the temporary live overrides.
// Each lane uses the same physical travel as its Effect Knobs dial.
const Automation = Html.component({
  name: 'ChainAutomation',
  props: Schema.Struct({
    first: number,
    last: number,
    bar: number,
    lane: number,
    points: Schema.Array(Schema.Array(number)),
    fixed: bool,
    writable: bool,
    listening: bool,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const key = buttons(h)
    const keys = automation(m)
    const channel = channels[m.lane]
    const div = (cls: string) => h.div.attr('class', cls)
    const width = 400 / m.points.length
    const points = m.points.map((point, i) => {
      const { min, max, taper } = channel
      const t =
        taper === 'Log'
          ? Math.log(point[m.lane] / min) / Math.log(max / min)
          : (point[m.lane] - min) / (max - min)
      return (i * width).toFixed(2) + ',' + (34 - 30 * t).toFixed(2)
    })
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 38" preserveAspectRatio="none">
      <rect x="${(m.first - 1) * width}" width="${(m.last - m.first + 1) * width}" height="38" fill="#c1f959" opacity=".10"/>
      <path d="M0 19H400" stroke="#859479" opacity=".3" stroke-dasharray="3 5"/>
      <polyline fill="none" stroke="#c1f959" stroke-width="1.5" vector-effect="non-scaling-stroke" points="${points.join(' ')} 400,${points[0].split(',')[1]}"/>
      <path d="M${(m.bar - 1) * width + 1} 0v38" stroke="#ffac52" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg>`
    return div('rangeTools').children(
      div('lanePlot').children(
        key('lane', channel.label.toUpperCase(), keys.lane, 'Show the next automation lane'),
        h.img.attrs({
          src: 'data:image/svg+xml,' + encodeURIComponent(svg),
          alt: channel.label + ' downbeat automation, bars ' + m.first + ' through ' + m.last,
          draggable: 'false',
        }),
      ),
      div('rangeKeys').children(
        key('inPoint', 'IN ' + two(m.first), keys.inPoint, 'Set first bar to the selection (I)'),
        key('outPoint', 'OUT ' + two(m.last), keys.outPoint, 'Set last bar to the selection (O)'),
        key('all', 'ALL', keys.all, 'Select the whole chain'),
      ),
      div('writeKeys').children(
        key('write', 'WRITE', keys.write, 'Write held knobs at this downbeat', amber),
        key('ramp', 'RAMP', keys.ramp, 'Ramp held knobs from In to Out', amber),
      ),
      div('loopKeys').children(
        key('listen', 'LISTEN', keys.listen, 'Play or stop the rendered loop (L)', amber),
        key('loopZip', 'LOOP ZIP', keys.loopZip, 'Export the selected bars with MIDI and source'),
      ),
    )
  },
})

const Sections = Html.component({
  name: 'ChainSections',
  props: Schema.Struct({
    ...sectionFields,
    first: number,
    last: number,
    bars: number,
    lane: number,
    fixed: bool,
    blocked: bool,
    captureBlocked: bool,
    confirming: bool,
    agentConfirm: bool,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const key = buttons(h)
    const div = (cls: string) => h.div.attr('class', cls)
    const { keys, marked } = sections(m)
    const knob = channels[m.lane].label
    const span = (text: string) => h.span.attr('class', 'stripTitle').children(text)
    return div('structure').children(
      div('sectionRow').children(
        key(
          'sections',
          m.expanded ? 'SECTIONS −' : 'SECTIONS +',
          keys.sections,
          'Show section and phrase controls',
        ),
        div('sectionMap').children(
          ...(m.sections.length
            ? m.sections.map((s) =>
                key(
                  'span' + s.first,
                  two(s.first) + ' ' + s.name.slice(0, 9).toUpperCase(),
                  { disabled: m.fixed, on: s.first === m.first && s.last === m.last },
                  s.name + ', bars ' + s.first + ' through ' + s.last,
                  amber,
                ),
              )
            : [
                span(
                  m.expanded
                    ? 'Set In and Out, then choose a name and mark the range.'
                    : 'Mark sections or try Pressure Sections with Song 01.',
                ),
              ]),
        ),
        key('song', m.confirming ? 'SURE?' : 'SONG 01', keys.song, 'Load Pressure Sections'),
        key(
          'stems',
          'STEMS ZIP',
          keys.stems,
          m.sections.length
            ? 'Export a master and aligned section stems'
            : 'Export a master and aligned four-bar stems',
        ),
      ),
      ...(m.expanded
        ? [
            div('sectionEdit').children(
              div('moveKeys').children(
                span('MOVE'),
                key('earlier', '← EARLIER', keys.earlier, 'Swap with preceding section'),
                key('later', 'LATER →', keys.later, 'Swap with following section'),
                span('RAMP'),
                key('curve', m.curve.replace('_', ' ').toUpperCase() + ' ›', keys.curve, 'Cycle ramp shape'),
              ),
              div('agentKeys').children(
                span('AGENT'),
                key(
                  'agent',
                  m.agentConfirm ? 'SURE?' : 'PLAN 01',
                  keys.agent,
                  'Load an MCP proposal for Pressure Sections',
                ),
                key('loadReview', 'REVIEW', keys.loadReview, 'Open a review for this score', amber),
                key(
                  'liveZip',
                  'LIVE ZIP',
                  keys.liveZip,
                  'Ableton import with stems and individual audio and MIDI clips',
                  amber,
                ),
              ),
            ),
            div('sectionEdit').children(
              div('markKeys').children(
                span('BARS ' + two(m.first) + '–' + two(m.last)),
                key(
                  'sectionName',
                  m.sectionName.toUpperCase() + ' ›',
                  keys.sectionName,
                  'Cycle the section name',
                ),
                key('mark', marked ? 'RENAME' : 'MARK', keys.mark, 'Name the selected bars', amber),
                key('duplicate', 'DUPLICATE', keys.duplicate, 'Duplicate the section with automation'),
                key('unmark', 'UNMARK', keys.unmark, 'Remove this label and keep the music'),
              ),
              div('phraseKeys').children(
                span(m.phraseLabel || 'PHRASE / —'),
                key('capture', 'COPY LANE', keys.capture, 'Copy ' + knob + ' downbeats'),
                key('captureAll', 'COPY 5', keys.captureAll, 'Copy all five automation lanes'),
                key('paste', 'PASTE', keys.paste, 'Repeat or trim the phrase to this range', amber),
                key('savePhrase', 'SAVE', keys.savePhrase, 'Save phrase JSON'),
                key('loadPhrase', 'LOAD', keys.loadPhrase, 'Load a phrase without replacing the song'),
              ),
            ),
          ]
        : []),
    )
  },
})

const Roll = Html.component({
  name: 'ChainRoll',
  props: Schema.Struct({
    pattern: number,
    played: str,
    step: number,
    chart: str,
    info: Schema.Array(str),
    labels: Schema.Array(str),
    fixed: bool,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const div = (cls: string) => h.div.attr('class', cls)
    const span = (cls: string, text: string) => h.span.attr('class', cls).children(text)
    const label = (text: string) => span('label', text)
    const key = buttons(h)
    const fixed = m.fixed
    return div('pattern').children(
      div('pat').children(label(m.played || 'Pattern'), h.strong.children(two(m.pattern))),
      div('scoreRoll').attr('role', 'group').attr('aria-label', 'Pattern steps').onMount(RailFocus()).children(
        h.img.attrs({ src: m.chart, alt: 'Notes, gates, accents and slides', draggable: 'false' }),
        row.map((i) =>
          div('cell' + (i + 1 === m.step ? ' playing' : ''))
            .key('cell' + i)
            .children(
              span('idx', two(i + 1)),
              key(
                'step' + (i + 1),
                m.labels[i],
                { disabled: fixed, on: i + 1 === m.step },
                'Step ' + (i + 1) + ', ' + m.info[i],
              ),
            ),
        ),
      ),
    )
  },
})
const Dials = Html.component({
  name: 'ChainDials',
  props: Schema.Struct({
    values: Schema.Array(number),
    held: Schema.Array(Schema.NullOr(number)),
    armed: number,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const { knobs } = voiceControls<Action>(
      h,
      m,
      (index, value) => Action.Turn({ index, value }),
      (index) => Action.Hold({ index }),
    )
    return h.div
      .attr('class', 'bank')
      .children(knobs.map((k, i) => k.attr('inert', m.armed < 0 || m.armed === i ? undefined : '')))
  },
})

// Keep the second voice independent of Astra's automation updates. Level
// uses the same linear 0..1 travel and percent scale as resonance.
const MixDials = Html.component({
  name: 'MixDials',
  props: Schema.Struct({ mix: Schema.Array(number), player: bool, frozen: bool }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: h => {
    const { mix, player, frozen } = h.props
    const dial = (index: number) => {
      const level = index >= 5
      const scale = level ? 1 : index
      const value = mix[index]
      const name = level ? 'Level' : channels[index].label
      const label = (player ? 'Player ' : 'Astra ') + name
      return h.div.attr('class', level ? 'channel mixLevel' : 'channel').key(label).children(
        h.div.attr('class', 'name').children(name),
        h.div.attr('class', 'dial').children(Knob(h, {
          key: label,
          props: { ...dialProps(scale, value), label },
          onEmit: ({ value }) => Action.Mix({ index, value }),
        })),
        h.output.attr('class', 'value').children(
          String(displayNumber(scale, value)), h.span.children(channels[scale].unit),
        ),
      )
    }
    return h.div.attr('class', 'mixExtras').attr('inert', frozen ? '' : undefined).children(
      ...(player ? [h.div.attr('class', 'playerBank').children(channels.map((_, i) => dial(i)))] : []),
      dial(player ? 6 : 5),
    )
  },
})

const HistoryPanel = Html.component({
  name: 'SongHistory',
  props: Schema.Struct({
    journal: JournalView,
    borrowed: bool,
    heardDraft: bool,
    first: Schema.Number,
    last: Schema.Number,
    locked: bool,
    mode,
    take: bool,
    loading: bool,
    exporting: bool,
    review: str,
    confirm: str,
  }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const j = m.journal
    const keys = historyKeys(m)
    const key = buttons(h)
    const div = (cls: string) => h.div.attr('class', cls)
    const tag = (text: string) => h.span.attr('class', 'journalTag').children(text)
    const total = j.plans ? j.proposals : j.versions
    const confirming = m.confirm === confirmation(j)
    const draft = j.merge
    if (draft) {
      const busy = !!draft.playing
      const edges = ready(draft) ? joins(draft) : []
      const chosen = draft.picks
      const owner = (bar: number) => chosen.find(s => s.first <= bar && s.last >= bar)?.name ?? 'Score'
      return div('structure journalPanel mergeDesk').attr('id','journalPanel').children(
        div('mergeHeader').children(
          h.strong.children('SCENE MERGE'),
          tag(chosen.length + ' / 8 SELECTED'),
          key('mergeClear', 'CLEAR', button(busy || !chosen.length)),
          key('mergeClose', 'CANCEL', button(busy), 'Discard this draft and return to History', amber),
        ),
        h.div.attr('class','mergeHint').children('Choose whole scenes from two or more plans. Matching ranges replace each other. Gaps keep the current score.'),
        div('mergeMatrix').children(...draft.sources.map((source, row) =>
          div('mergeRow').key(source.id).children(
            h.strong.attr('title', source.id).children(source.name),
            div('mergeCells').children(...source.scenes.map((cell, col) => {
              const picked = chosen.some(p => p.first === cell.first && p.proposal === source.id)
              const range = cell.first + '–' + cell.last
              const role = cell.role.toUpperCase()
              return div('mergeCell' + (picked ? ' picked' : '')).key(String(cell.first)).children(
                h.span.children(role),
                key('mergePick-' + row + '-' + col, range, button(busy, picked), source.name + ' ' + role + ' ' + range),
              )
            })),
          )
        )),
        div('mergeStrip').children(tag('REVIEW FOCUS'), ...chosen.map(p =>
          key('mergeFocus-' + p.first, p.first + '–' + p.last, button(busy, draft.focus === p.first),
            'Focus approval on ' + p.name + ' ' + p.role + ' ' + p.first + '–' + p.last, amber)
        )),
        div('mergeStrip').children(tag('HEAR JOINS'), ...edges.map(n => {
          const heard = draft.heard.includes(n)
          const active = draft.playing === n
          const label = (n-1) + ' → ' + n
          return key(active ? 'mergeStop' : 'mergeJoin-' + n, active ? (m.heardDraft ? 'STOP ✓' : 'STOP') : label + (heard ? ' ✓' : ''),
            button(busy && !active, heard || active), active ? 'Stop transition' : owner(n-1) + ' to ' + owner(n) + ' at ' + label,
            active ? amber : green)
        })),
        div('mergeFooter').children(
          h.span.attr('aria-live','polite').children(busy ?
            owner(draft.playing - 1) + ' → ' + owner(draft.playing) +
            (m.heardDraft ? ' · Heard on B. Stop to continue.' : ' · Play B through the downbeat.') :
            !ready(draft) ? 'Select scenes from at least two plans.' :
            canStage(draft) ? 'All joins heard. Stage for A/B review before accepting.' :
            draft.heard.length + ' / ' + edges.length + ' heard · Play each join through the downbeat.'),
          key('mergeStage', 'STAGE MERGE', button(!canStage(draft)), 'Create a pending plan and open focused A/B review', amber)
        ),
      )
    }
    return div('structure journalPanel').attr('id','journalPanel').children(
      div('journalBar').children(
        key('versions', 'VERSIONS · ' + j.versions, keys.versions),
        key('proposals', 'PLANS · ' + j.proposals, keys.proposals, 'Agent proposals', amber),
        j.mergeable
          ? key('mergeOpen', 'MERGE SCENES', button(!!m.mode || m.locked || m.take || !!m.review || m.loading || m.exporting),
              'Combine scenes from pending arrangements', amber)
          : tag('HEAD ' + j.head.slice(0, 8)),
        key('momentImport', m.borrowed ? 'DROP PICK' : 'LOAD PICK',
          button(!!m.mode || m.locked || !!m.review || m.loading || m.exporting, m.borrowed),
          m.borrowed ? 'Release the borrowed motifs' : 'Borrow preferred motifs from a history file for this session', amber),
        key('importPlan', 'LOAD PLAN', keys.importPlan, 'Open an agent review for this score', amber),
        key('saveHistory', 'SAVE HISTORY', keys.saveHistory, 'Download every version, proposal and decision'),
      ),
      div('lineage').children(
        ...[false, true].filter(plan => j.timeline.some(n => n.plan === plan)).map(plan =>
          div(plan ? 'lineageRow arms' : 'lineageRow').key(String(plan)).children(
            tag(plan ? '↳ PLANS' : 'TIMELINE'),
            ...j.timeline.flatMap((node, i) => {
              if (node.plan !== plan) return []
              const id = (['path0','path1','path2','path3','path4','path5','path6','path7'] as const)[i]
              return [div('lineageNode').key(node.id + node.relation).children(
                tag(node.relation),
                key(id, node.label.slice(0, 22), keys[id], node.label + ' · ' + node.id, plan ? amber : undefined),
              )]
            }),
          ),
        ),
      ),
      div('passageBar').children(
        key('pinLeft', 'SET A', keys.pinLeft, 'Pin the selected version or plan as A'),
        tag('A · ' + (j.moment && j.left === j.head ? 'Backing' : j.leftLabel) + ' / B · selected'),
        key(
          'compareBars',
          j.moment ? 'A/B MOMENTS' : 'A/B ' + m.first + '–' + m.last,
          keys.compareBars,
          j.moment ? 'Hear the saved performance against A' : 'Compare the marked IN and OUT bars',
        ),
        key(
          'findChange',
          j.scenes.length ? 'FIRST SCENE' : 'FIRST CHANGE',
          keys.findChange,
          'Compare around the first changed bar',
        ),
        key(
          'nextChange',
          j.scenes.length ? 'NEXT SCENE' : 'NEXT CHANGE',
          keys.nextChange,
          'Jump to the next changed bar, wrapping at the end',
        ),
      ),
      div('journalBody').children(
        div('journalBrowser').children(
          div('journalItems').children(
            ...(j.rows.length
              ? j.rows.map((r, i) => {
                  const id = (['item0', 'item1', 'item2'] as const)[i]
                  return key(
                    id,
                    two(r.number) + '  ' + r.label,
                    keys[id],
                    r.label + ' · ' + r.id,
                    j.plans ? amber : green,
                  )
                })
              : [tag('NO PLANS')]),
          ),
          div('journalMove').children(
            key('older', '‹', keys.older, 'Previous entry'),
            tag(j.index + 1 + ' / ' + total),
            key('newer', '›', keys.newer, 'Next entry'),
          ),
        ),
        div('journalScreen').children(
          div('journalTitle').children(
            h.span.attr('class', 'journalFlag ' + j.status).children(j.status.toUpperCase()),
            h.strong.children(j.title),
          ),
          h.div.attr('class', 'journalDetail').children(j.detail),
          h.div.attr('class', 'journalChanges').children(j.changes),
          ...(j.target
            ? [
                div('journalFoot').children(
                  h.span
                    .attr('title', j.referenceDetails)
                    .children(
                      j.activeState === 'passage'
                        ? 'B · ' + j.target.slice(0, 10)
                        : j.plans
                          ? j.reference
                          : 'ID ' + j.reference.slice(0, 12),
                    ),
                  ...(j.plans
                    ? [
                        key(
                          'comparePlan',
                          'A/B REVIEW',
                          keys.comparePlan,
                          'Compare the original and proposed bars',
                          amber,
                        ),
                      ]
                    : [
                        key(
                          'restoreVersion',
                          confirming ? 'CONFIRM?' : 'RESTORE',
                          keys.restoreVersion,
                          'Restore as a new version',
                          amber,
                        ),
                      ]),
                ),
              ]
            : []),
        ),
        div('journalMark').children(
          Entry(h, {
            key: 'name',
            props: {
              label: 'Checkpoint name',
              legend: 'Checkpoint name',
              value: j.name,
              placeholder: 'e.g. Before-break',
              disabled: keys.versions.disabled,
            },
            onEmit: (e) => Action.Name({ value: e.value, submit: e._tag === 'Submitted' }),
          }),
          key('checkpoint', 'CHECKPOINT', keys.checkpoint, 'Name the current song and keep any takes'),
          h.span.children(
            j.name && !/^[a-zA-Z0-9_-]{1,63}$/.test(j.name)
              ? 'Use 1–63 letters, digits, - or _.'
              : m.take
                ? 'Includes loaded takes.'
                : 'Names the current version.',
          ),
        ),
      ),
    )
  },
})

const MomentDeck = Html.component({
  name: 'MomentDeck',
  props: Schema.Struct({ moments: momentView, loading: bool, activeSlot: number }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: h => {
    const { moments: m, loading, activeSlot } = h.props
    const key = buttons(h)
    const other = m.sideB ? 'A' : 'B'
    return h.div.attr('class', 'structure momentDeck')
      .attr('role', 'group').attr('aria-label', 'Favourite moments').children(
        h.span.attr('class', 'stripTitle momentCount').children('MOMENTS · ' + two(m.count)),
        key('momentSave', 'KEEP IN–OUT', button(!m.canSave), 'Keep the marked range from this take', amber),
        key('momentA', m.a, button(!m.canCycleA, m.playing && !m.sideB), m.a + ' · Cycle moment A'),
        key('momentB', m.b, button(!m.canCycle, m.playing && m.sideB), m.b + ' · Cycle moment B', amber),
        key('momentListen', m.playing ? 'STOP A/B' : 'PLAY A/B', button(!m.playing && !m.canListen, m.playing),
          m.playing ? 'Stop comparing moments' : 'Compare the two selected moments'),
        key('momentSwap', m.playing ? 'HEAR ' + other : 'SWAP', button(!m.playing || loading),
          'Switch playback to moment ' + other, m.sideB ? green : amber),
        h.div.attr('class', 'momentLine').children(
          h.span.attr('class', 'momentQueue' + (m.queued ? ' pending' : '')).children('QUEUED · ' + two(m.queued)),
          h.span.attr('class', 'momentDetail').children(m.detail),
        ),
        ...(m.memoryLabel ? [
          h.div.attr('class', 'preferenceRow').attr('role', 'group').attr('aria-label', 'Saved musical preferences').children(
            h.span.attr('class', 'stripTitle savedMemory' + (m.recall ? ' enabled' : '')).children(m.memoryLabel),
            key('momentPreferA', 'PREFER A', button(!m.canPrefer, m.choice === 'a'),
              'Remember A as your preferred performance of this pair'),
            key('momentPreferB', 'PREFER B', button(!m.canPrefer, m.choice === 'b'),
              'Remember B as your preferred performance of this pair', amber),
            key('momentUnpick', 'CLEAR PICK', button(!m.canUnpick), 'Remove this pair’s preference', red),
            key('momentRecall', 'USE MEMORY', button(!m.canRecall, m.recall),
              'Let Astra recall saved music. Select Direct and Memory before arming input.', amber),
          ),
        ] : []),
        ...(m.slots.length > 1 ? [
          h.div.attr('class', 'repertoireRow').attr('role', 'group').attr('aria-label', 'Ranked motifs').children(
            key('momentSet', m.fullSet ? 'REPERTOIRE · ' + m.slots.length : 'LEAD ONLY', button(!m.canSet, m.fullSet),
              m.fullSet ? 'Use only the first motif' : 'Let Astra play the whole repertoire', amber),
            ...m.slots.map((label, i) => h.span.attr('class', 'stripTitle repertoireSlot' +
              (activeSlot === i + 1 ? ' sounding' : !m.fullSet && i > 0 ? ' inactive' : '')).children(label)),
          ),
        ] : []),
      )
  },
})

const pitchNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const returnKinds = ['LITERAL', 'ECHO', 'GLIDE', 'OCTAVE']
const repertoireParts = ['READY', 'CALL', 'ANSWER', 'BREAKDOWN', 'PEAK', 'RETURN']
const MidiDeck = Html.component({
  name: 'MidiDeck',
  props: Schema.Struct({ input: inputView, stats: midiStats, remaining: number }),
  ...messaging,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: h => {
    const { input, stats, remaining } = h.props
    const key = buttons(h)
    const { mode, count, label, direct } = input
    const space = direct && input.space
    const memory = direct && input.memory
    const develop = memory && input.develop
    const choosing = mode === 'select' && count > 0
    const fixed = !remaining || !canRoute(mode)
    const waiting = mode === 'keys' || mode === 'port'
    const active = readyInput(input, stats)
    const role = stats.recall ? 'ASTRA RECALL' : ['LISTEN', 'YOUR CALL', 'ASTRA REPLY', 'SKIPPED'][stats.role]
    const pitch = stats.key ? pitchNames[stats.key % 12] + (Math.floor(stats.key / 12) - 1) : '—'
    const guide = space ? 'Play live over Astra · Leave room for your rhythm in the reply'
      : direct ? 'Play live over Astra · Hear a reply next bar'
      : 'Your call plays next bar · Leave a bar free for Astra'
    // Compact Perform keeps the MIDI status but hides the memory strip.
    const shared = stats.sharedReply ? 'Reply from ' + two(stats.sharedReply)
      : stats.shared ? 'Shared bar ' + two(stats.shared) : ''
    const detail = !remaining ? active && direct ? 'Last bar · ' + (shared || 'Live input only') : 'Last bar · no room for another call'
      : active ? [
          stats.notes + (stats.notes === 1 ? ' note in' : ' notes in'),
          stats.bars
            ? (shared || stats.bars + (stats.bars === 1 ? ' bar learned' : ' bars learned')) +
              ' · Pulse ' + (stats.pulse ? two(stats.pulse) : '—') +
              ' · Accent ' + stats.accent + '% · Legato ' + stats.legato + '%'
            : shared || guide,
          ...(stats.dropped ? [stats.dropped + ' dropped'] : []),
        ].join(' · ')
      : choosing ? 'Choose an input and press Arm · Notes only, channels 1–16'
      : waiting ? 'Arming…'
      : 'MIDI In for a controller or Keys for your keyboard · ' + guide
    return h.div.attr('class', 'structure midiDeck')
      .attr('role', 'group').attr('aria-label', 'Live MIDI call and response')
      .children(
        h.div.attr('class', 'stripTitle').children(
          h.span.attr('class', 'personalityName').children('INPUT'),
          h.span.attr('class', 'midiSource').attr('title', label).children(label),
        ),
        key('midiDirect', 'DIRECT', button(fixed, direct),
          'Play your own voice immediately alongside Astra. Press Off before switching modes.'),
        key('midiExchange', 'EXCHANGE', button(fixed, !direct),
          'Hear your call next bar and Astra on the following bar. Press Off before switching modes.'),
        key('midiSpace', 'SPACE', button(fixed || !direct, space),
          'Leave gaps in Astra’s next reply where you played. Choose before arming Direct.', amber),
        key('midiMemory', 'MEMORY', button(fixed || !direct, memory),
          'Let Astra bring back a repeated figure later in this pass. Choose before arming Direct.', amber),
        key('midiDevelop', 'DEVELOP', button(fixed || !memory, develop),
          'Enable Memory first. Astra repeats the original figure once before varying later returns.', amber),
        key('midiInput', 'MIDI IN', button(!remaining || (mode !== 'off' && mode !== 'error'), mode === 'port'),
          'Choose a MIDI input controller'),
        key('midiNext', 'NEXT', button(!choosing || count < 2), 'Select the next connected MIDI input'),
        key('midiArm', 'ARM', button(!choosing || !remaining, mode === 'port'), 'Arm the selected input', amber),
        key('midiKeys', 'KEYS', button(!remaining || mode === 'keys', mode === 'keys'),
          'Play A S D F G H J K from C2 to C3. Hold Shift for accents.', amber),
        key('midiReset', 'FORGET', button(!active || !remaining), 'Clear held notes, learned style and motifs. Stay armed.'),
        key('midiOff', 'OFF', button(mode === 'off'), 'Disarm note input and forget this style', red),
        h.div.attr('class', 'midiStatus').children(
          ...(active && direct ? [h.span.attr('class', 'midiNote').children('YOU · ' + pitch)] : []),
          ...(active ? [h.strong.children(role)] : []),
          ...(active && space ? [h.span.attr('class', 'spaceReadout').children(
            stats.role === 2 || stats.saved ? 'SPACE · ' + stats.saved + (stats.saved === 1 ? ' step freed' : ' steps freed') : 'SPACE',
          )] : []),
          h.span.children(detail),
        ),
        ...(memory ? [
          h.div.attr('class', 'memoryReadout').attr('role', 'group').attr('aria-label', 'Motif memory').children(
            h.strong.children('MEMORY'),
            ...(active && stats.motif ? [
              h.span.attr('class', 'memorySource').children((stats.imported ? 'SAVED' : 'MOTIF') + ' · BAR ' +
                two(stats.recall || stats.motif)),
              ...(stats.setSize > 1 ? [
                h.span.attr('class', 'memorySlot').children('SLOT ' + stats.slot + ' / ' + stats.setSize),
                h.strong.attr('class', 'memoryPart').children(repertoireParts[stats.part]),
                ...(stats.partner ? [h.span.attr('class', 'memoryPartner').children('WITH SLOT ' + stats.partner)] : []),
              ] : [h.span.attr('class', 'memoryVotes').children(stats.imported ? 'YOUR PICK' : 'HEARD ×' + stats.votes)]),
            ] : [h.span.children(active && shared
              ? 'Play the original phrase again to hear your edit.'
              : 'Repeat a figure of 3+ notes on at least two pitches, then leave a gap.')]),
            ...(active ? [
              h.span.attr('class', 'memoryReturns').children('RETURNS · ' + stats.returns),
              ...(develop ? [
                h.span.attr('class', 'memoryVariations').children('VARIATIONS · ' + stats.variations),
                ...(stats.recall ? [h.strong.attr('class', 'memoryKind').children(returnKinds[stats.kind])] : []),
              ] : []),
              h.span.attr('class', stats.recall || stats.sharedReply ? 'memoryRecall playing' : 'memoryRecall')
                .children(stats.recall ? 'RECALL · BAR ' + two(stats.recall)
                  : stats.sharedReply ? 'REPLY FROM ' + two(stats.sharedReply)
                  : stats.shared ? 'SHARED · BAR ' + two(stats.shared)
                  : 'LISTENING'),
            ] : develop ? [h.span.attr('class', 'memoryGuide').children('Develop varies later returns.')] : []),
          ),
        ] : []),
      )
  },
})

export const Studio = Html.component({
  name: 'ChainStudio',
  props: State,
  model: Schema.Null,
  message: Action,
  events: Action,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) => {
    const m = h.props
    const div = (cls: string) => h.div.attr('class', cls)
    const span = (cls: string, text: string) => h.span.attr('class', cls).children(text)
    const key = buttons(h)
    const { active, fixed, blocked, punching, incomplete, selected, writable, captureBlocked, frozen, keys } =
      chainPanel(m)
    const selectedLane = channels[m.lane].label.toUpperCase()
    const r = m.replies
    const evolve = liveEvolveKey(m)
    const liveRow = r?.evolution?.source === 1
    const direction = r && liveDirection(r)
    const inputReady = readyInput(m.input, r?.midi)
    const routing = (m.mode === 'play' || m.mode === 'record') && !m.take && !m.locked
    const draft = personalityWindow(m)
    const arc = evolutionWindow(m)
    const draftSpan = draft.first === draft.last
      ? 'BAR ' + two(draft.first)
      : 'BARS ' + two(draft.first) + '–' + two(draft.last)
    const dropBar = m.bar + 4 - ((m.bar - 1) % 4)
    const activeText =
      m.mode === 'play' ? 'PLAYING' : m.mode === 'record' ? 'RECORDING' : m.mode.toUpperCase()
    const state = m.exporting ? 'EXPORT' : m.loading ? 'LOADING' : active ? activeText : 'READY'
    const desk = workspace(m)
    const performing = desk === 'perform'
    const reviewing = desk === 'review'
    const expandedMix = (performing || m.mixOpen) && !m.review && !m.journal?.merge
    const clearing = m.confirm === 'clear'
    const mixLocked = mixFrozen(m)
    const replaying = m.mode === 'replay'
    const dials = div('dialBank')
      .attr('inert', frozen || m.journal?.merge ? '' : undefined)
      .children(
        Dials(h, {
          key: 'voice',
          props: {
            held: m.mode === 'loop' || m.mode === 'buffer' ? [null, null, null, null, null] : m.held,
            values: m.values,
            armed: punching ? (m.punchDone ? 5 : m.lane) : -1,
          },
          onEmit: forward,
        }),
      )
    const strip = (player: boolean) => {
      const name = player ? 'Player' : 'Astra'
      const mute = player ? 'playerMute' : 'astraMute'
      const solo = player ? 'playerSolo' : 'astraSolo'
      const muted = !!m.mix[mixButtons[mute]]
      const soloed = !!m.mix[mixButtons[solo]]
      const level = Math.round(100 * m.mix[player ? 6 : 5])
      const status = muted ? 'MUTE' : soloed ? 'SOLO' : m.mix[player ? mixButtons.astraSolo : mixButtons.playerSolo] ? 'OUT' : ''
      const heading = name.toUpperCase() + ' · ' + level + '%' + (status ? ' · ' + status : '')
      return div(player ? 'mixStrip playerStrip' : 'mixStrip astraStrip')
        .attr('role', 'group').attr('aria-label', name + ' voice').children(
          div('mixTitle').children(
            span('stripTitle', heading),
            key(mute, 'MUTE', button(mixLocked, muted), 'Mute ' + name, red),
            key(solo, 'SOLO', button(mixLocked, soloed), 'Solo ' + name, amber),
          ),
          ...(expandedMix ? [
            div('mixBank').children(
              ...(!player ? [dials] : []),
              MixDials(h, {
                key: name, props: { player, mix: m.mix, frozen: mixLocked }, onEmit: forward,
              }),
              ...(player ? [span('mixHint',
                replaying ? 'Replay · Mix changes are temporary'
                  : punching ? 'Punch · Mix follows the take'
                  : mixLocked ? 'Live controls unavailable'
                  : r?.midi?.armed ? r.midi.direct ? 'Square wave · Overlap notes to slide' : 'Exchange uses Astra’s voice'
                  : m.take ? 'Take loaded · Replay or Clear to start again'
                  : 'A S D F G H J K  ·  Shift accents  ·  Overlap to slide',
              )] : []),
            ),
          ] : []),
        )
    }
    const notice =
      m.message || (m.journal?.merge ? 'Draft only. Stage a merge to save it as a pending plan.' : '') ||
      (m.unsaved
        ? 'Save Take for a file, or Clear to keep this pass in History.'
        : m.take
          ? 'Replay includes recorded turns. Clear keeps the take in History.'
          : m.locked
            ? 'Score locked. Playback and recording are available.'
            : active
              ? 'Tap a pattern to queue it for the next bar. Esc stops playback.'
              : performing ? 'Jam records both voices. Play A S D F G H J K and leave space for Astra.'
              : reviewing ? 'Choose a take or open History for versions, saved moments and plans.'
              : 'Select a pattern, then Assign to replace the selected bar or Insert to add it after.')
    return div('instrument studio chainStudio desk-' + desk).children(
      Panel(h, { label: 'ACID PAL Chain Studio', finish: 'Brushed', colourway: 'Graphite' })
        .attr('id', 'plate')
        .children(
          bolts.map((turn, i) =>
            div('fixing bolt' + i)
              .key('s' + i)
              .children(Screw(h, { kind: 'Hex', turn })),
          ),
          div('transportBank').children(
            div('head').children(
              div('identity').children(
                Brand(h, 'CHAIN', 'STUDIO'),
                h.button.attr('class', 'acidTube').attr('type', 'button')
                  .attr('aria-label', 'Show Acid Man full screen').attr('title', 'Show Acid Man full screen').children(),
              ),
              Clock(h, {
                key: 'clock',
                props: {
                  time: Math.floor(m.time), bar: m.bar, bpm: m.bpm, swing: m.swing,
                  recording: m.mode === 'record' || punching,
                  keys: inputReady && m.input.mode === 'keys', midi: inputReady && m.input.mode === 'port',
                  held: m.held.some(value => value !== null),
                  // A saved answer uses the repertoire part, independently of the live MIDI role.
                  reply: !!r?.answer || r?.midi?.role === 2 || (!!r?.midi?.recall && r.midi.part === 2),
                },
                onEmit: forward,
              }),
              div('output').children(
                div('row').children(
                  span('state ' + m.mode, state),
                  span('db', (m.peak > 0.0001 ? (20 * Math.log10(m.peak)).toFixed(1) : '−∞') + ' dBFS'),
                ),
                div('meter').children(
                  Meter(h, { label: 'Output peak', orientation: 'Horizontal', level: m.peak, segments: 26 }),
                ),
                div('row small').children(
                  h.span.children(m.nativeAudio && m.mode !== 'loop' && m.mode !== 'buffer'
                    ? 'CORE AUDIO' + (m.rate ? ' / ' + m.rate / 1000 + ' kHz' : '') : '48 kHz  /  MONO'),
                  span(
                    m.misses ? 'warning' : '',
                    m.mode === 'loop' || m.mode === 'buffer'
                      ? 'PCM  /  XR ' + (m.misses ?? 'N/A')
                      : m.size
                        ? m.size + ' FR  /  XR ' + (m.misses ?? 'N/A')
                        : 'EVOLUTION',
                  ),
                ),
              ),
            ),
            div('deckRow').children(
              div('playback').children(
                key('play', 'PLAY', keys.play),
                key('stop', 'STOP', keys.stop, 'Stop playback or cancel export', amber),
                key('record', 'REC', keys.record, 'Record a take', red),
                key('jamKeys', 'JAM WITH ASTRA', keys.jamKeys,
                  'Shift+R starts Jam, including in full screen. A S D F G H J K, Shift for accents, overlap for slides.', amber),
                key('momentMark', 'KEEP BAR', button(!m.moments.canMark, m.moments.queued > 0),
                  'Mark the current bar during Record or Replay', amber),
                key('replay', 'REPLAY', keys.replay, 'Synthesize the take live with manual override'),
                key('save', 'SAVE TAKE', keys.save, 'Download take JSON', amber),
                key('clear', takeAction(clearing, m.compare), keys.clear, 'Keep the take in History and clear the transport', red),
              ),
              clearing ? div('confirmTake').children(
                h.span.attr('role', 'alert').children(m.compare ? 'A+B stay in History' : 'A stays in History'),
                key('cancelClear', 'CANCEL', button(false), 'Keep the current take loaded'),
              ) : div('passInfo').children(
                span(
                  m.unsaved ? 'hot' : '',
                  m.mode === 'record'
                    ? 'REC'
                    : punching
                      ? 'PUNCH'
                      : m.take
                        ? m.unsaved
                          ? 'UNSAVED'
                          : 'TAKE'
                        : 'NO TAKE',
                ),
                h.span.children(
                  m.mode === 'record' || m.take
                    ? (m.take && !punching ? m.takeSeconds.toFixed(1) + ' s  /  ' : '') + m.moves + ' moves'
                    : 'R  Record   T  Replay',
                ),
              ),
            ),
            div('topline').children(
              div('track').children(
                h.strong.attr('title', m.name).children(m.name),
                span(
                  'meta',
                  m.order.length + ' BARS' + (m.dirty ? '   • EDITED' : '') + (m.locked ? '   • LOCKED' : ''),
                ),
              ),
              div('deskKeys').attr('role', 'group').attr('aria-label', 'Studio view').children(
                ...(['perform', 'edit', 'review'] as const).map(view =>
                  key(view, view.toUpperCase(), button(!!m.review || !!m.journal?.merge || m.moments.playing, view === desk))),
              ),
              span('fileState' + (m.journal?.unsaved ? ' hot' : ''),
                m.auto === 'SAVE TO FILE' ? m.auto : m.journal?.unsaved ? 'HISTORY UNSAVED' : m.auto),
            ),
            div('fileTools').children(
              key('buffer', 'BUFFERED', keys.buffer, 'Play a single 48 kHz take once from memory, up to 64 MiB of PCM'),
              key('demo', m.confirm === 'demo' ? 'SURE?' : 'DEMO', keys.demo, 'Load Pressure Evolution'),
              key(
                'example',
                m.confirm === 'example' ? 'SURE?' : 'TAKE 01',
                keys.example,
                'Load Pressure Chain demonstration',
              ),
              key('open', m.confirm === 'open' ? 'SURE?' : 'OPEN', keys.open, 'Open score or take'),
              key('score', 'SAVE SCORE', keys.score, 'Download score JSON', amber),
              key('pack', m.exporting ? 'CANCEL' : 'DAW ZIP', keys.pack, 'WAV, MIDI, bars and JSON'),
            ),
            div('structure projectRow').children(
              key(
                'harmonica',
                m.confirm === 'harmonica' ? 'SURE?' : 'AP-001',
                keys.harmonica,
                'Load The Harmonica · 192 bars at 142 BPM',
                amber,
              ),
              key(
                'jam',
                m.confirm === 'jam' ? 'SURE?' : 'DEMO PLANS',
                keys.jam,
                'Load three local phrase and dial proposals for The Harmonica',
                green,
              ),
              span('stripTitle', m.auto),
              key(
                'history',
                m.journal?.pending ? 'HISTORY · ' + m.journal.pending : 'HISTORY',
                keys.history,
                'Versions, checkpoints and agent plans',
                m.journal?.pending ? amber : green,
              ),
              key('project', 'SAVE PROJECT', keys.project, 'Save score, takes and clipboard. Export History separately for versions and decisions.'),
              key(
                'recover',
                m.confirm === 'recover' ? 'SURE?' : 'RECOVER',
                keys.recover,
                'Reopen latest valid local autosave',
              ),
            ),
            div('structure personalityRow')
              .attr('role', 'group')
              .attr('aria-label', 'Astra 6.5 musical personalities')
              .children(
                div('stripTitle').children(
                  span('personalityName', 'ASTRA 6.5'),
                  span('personalityRange', draftSpan),
                ),
                ...personalities.map(({ id, label, hint }) =>
                  key(
                    id,
                    label.toUpperCase(),
                    button(draft.disabled),
                    'Draft ' + label + ' for ' + draftSpan.toLowerCase() + ' in A/B review. ' + hint,
                    amber,
                  ),
                ),
              ),
            div('structure evolutionRow')
              .attr('role', 'group')
              .attr('aria-label', 'Astra 6.5 personality evolution')
              .children(
                div('stripTitle').children(
                  span('personalityName', routing ? 'LIVE ROUTE' : '8 SCENES'),
                  span('personalityRange', routing ? (evolve.on ? 'EVOLVING' : 'STANDBY')
                    : arc.reason.startsWith('NEED') ? 'PLAY FOR LIVE'
                    : arc.reason || 'BARS ' + two(arc.first) + '–' + two(arc.end)),
                ),
                ...stages.map((stage) => {
                  const choice = personalities.find((p) => p.value === m.route[stage])!
                  const label = stage.toUpperCase() + ' ' + choice.label.toUpperCase()
                  return key('arc-' + stage, label, button(draft.disabled), label + '. Press to cycle styles before Play or Record.', amber)
                }),
                m.journal?.visible && m.journal.proposalRoute && !routing && !m.review
                  ? key('useRoute', 'USE ROUTE', button(draft.disabled),
                      'Copy the three personalities from this pending plan. Keep the current notes and decision.', green)
                  : key(
                  'arcDraft',
                  'DRAFT ARC',
                  button(arc.disabled),
                  arc.reason || 'Develop bars ' + arc.first + '–' + (arc.first + 1) +
                    ' across eight scenes with a breakdown and return. Review the opening scene before applying all eight.',
                  green,
                ),
              ),
            ...(m.journal?.visible
              ? [
                  HistoryPanel(h, {
                    key: 'historyView',
                    props: {
                      journal: m.journal,
                      borrowed: m.moments.borrowed,
                      heardDraft: !!(m.heard & 2),
                      first: m.first,
                      last: m.last,
                      locked: m.locked,
                      mode: m.mode,
                      take: m.take,
                      loading: m.loading,
                      exporting: m.exporting,
                      review: m.review,
                      confirm: m.confirm,
                    },
                    onEmit: forward,
                  }),
                ]
              : []),
            ...(m.review
              ? [
                  div('structure reviewPanel').children(
                    h.div
                      .attr('class', 'reviewNote')
                      .children((m.journal?.visible && m.journal.prompt) || m.review),
                    div('reviewKeys').children(
                      key(
                        'reviewPlay',
                        active ? 'STOP' : 'LISTEN',
                        keys.reviewPlay,
                        'Compare the scores on one clock',
                      ),
                      key(
                        'sideA',
                        m.journal?.merge ? 'A · CURRENT' : m.journal?.activeState === 'passage' ? 'A' : m.heard & 1 ? 'A · SCORE ✓' : 'A · SCORE',
                        keys.sideA,
                        'Original score (A)',
                      ),
                      key(
                        'sideB',
                        m.journal?.merge ? 'B · DRAFT' : m.journal?.activeState === 'passage' ? 'B' : m.heard & 2 ? 'B · PLAN ✓' : 'B · PLAN',
                        keys.sideB,
                        'Proposed score (B)',
                      ),
                      key(
                        'closePlan',
                        m.journal?.activeState === 'pending' ? 'LATER' : 'CLOSE',
                        keys.closePlan,
                        'Leave the review without a decision',
                      ),
                      ...(!m.journal || m.journal.activeState === 'pending'
                        ? [
                            key('reject', 'REJECT', keys.reject, 'Keep the original score', red),
                            key('approve', 'ACCEPT', keys.approve, 'Play both sides and stop to accept', amber),
                          ]
                        : []),
                    ),
                  ),
                ]
              : []),

          ),
          ...(m.moments.visible ? [MomentDeck(h, {
            key: 'moments', props: {
              moments: m.moments, loading: m.loading,
              activeSlot: r?.midi?.recall && r.midi.setSize > 1 ? r.midi.slot : 0,
            }, onEmit: forward,
          })] : []),
          div('performanceBank').children(
            ...(r && routing
              ? [
                  div('structure answerDeck').children(
                    span(
                      'journalTag',
                      r.answer
                        ? 'ANSWER · ' + r.names[r.answer - 1] + ' ' + (r.offset + 1)
                        : r.linked
                          ? 'ASTRA · LINKED'
                          : r.evolution?.fill
                            ? 'CALL · FILL ' + two(m.pattern)
                            : liveRow ? 'LIVE · BAR ' + two(m.bar) : 'CALL · CHAIN',
                    ),
                    ...(['reply0', 'reply1', 'reply2'] as const).map((id, i) =>
                      key(
                        id,
                        r.names[i]?.slice(0, 14) ?? '—',
                        keys[id],
                        r.names[i]
                          ? 'Queue ' + r.names[i] + ' on the next available bar'
                          : 'Load a pending plan',
                        amber,
                      ),
                    ),
                    key(
                      'conduct',
                      keys.conduct.on ? 'GUIDING' : 'CONDUCT',
                      keys.conduct,
                      keys.conduct.on
                        ? 'Return knobs to the score, disconnect and cut future replies'
                        : 'Follow played notes and knob movement every four bars. Hold a knob to override it.',
                      amber,
                    ),
                    key(
                      'liveEvolve',
                      evolve.on ? 'EVOLVING' : 'LIVE EVOLVE',
                      evolve,
                      evolve.on
                        ? 'Cut future notes, automation and replies. Finish the current bar.'
                        : 'Follow the From, Via and To styles in response to the performance. Hold a knob to override.',
                      amber,
                    ),
                    key(
                      'loadReplies',
                      'LOAD REPLIES',
                      keys.loadReplies,
                      'Load new pending plans from a descendant history',
                    ),
                    key(
                      'linkReplies',
                      'AUTO LINK',
                      keys.linkReplies,
                      'Choose the MCP project folder to play new replies automatically',
                    ),
                    key(
                      'clearReplies',
                      'CUT QUEUE',
                      keys.clearReplies,
                      'Stop guidance, disconnect Astra and clear future answers. Esc stops audio.',
                      red,
                    ),
                    span(
                      'replyStatus',
                      (direction
                        ? direction + ' · '
                        : r.conductor
                          ? ['', 'OPEN', 'BUILD', 'DROP', 'RETURN', 'RECOVERY'][r.conductor] + ' · '
                          : '') +
                        (r.next
                          ? 'Bar ' + r.at + ' · ' + r.names[r.next - 1] + ' · ' + r.count + ' waiting'
                          : evolve.on
                            ? 'Fill plays a one-bar call · Latch or Cut ends evolution'
                            : r.conductor
                              ? (r.conductor === 2 && dropBar <= m.order.length
                                  ? 'Next turn at bar ' + dropBar + ' · '
                                  : '') + 'Hold a knob to override · Cut Queue ends guidance'
                              : 'Live notes only · Knobs stay yours · Esc stops audio'),
                    ),
                  ),
                ]
              : []),
            ...(routing && evolve.on && r?.midi
              ? [MidiDeck(h, {
                  key: 'midi',
                  props: { input: m.input, stats: r.midi, remaining: m.order.length - m.bar },
                  onEmit: forward,
                })]
              : []),
            ...(!m.review && !m.journal?.merge ? [
              div('structure mixPanel' + (expandedMix ? ' expanded' : '')).attr('id', 'voicePanel').children(
                performing ? span('voiceLabel', 'DUET MIX')
                  : key('duetMix', 'DUET MIX', button(false, !!expandedMix), 'Show both voice panels'),
                strip(false),
                strip(true),
                key('mixReset', replaying ? 'FOLLOW TAKE' : 'RESET MIX', button(mixLocked),
                  replaying ? 'Release all temporary mix overrides and follow the take'
                    : 'Restore both levels, mutes, solos and the player patch'),
              ),
            ] : []),
            ...(m.take
              ? [
                  div('takeTools').children(
                    div('takeStrip').children(
                      span(
                        'stripTitle',
                        punching
                          ? m.punchDone
                            ? 'OUT'
                            : m.bar < m.first
                              ? 'PRE-ROLL'
                              : 'IN'
                          : m.compare
                            ? 'COMPARE'
                            : 'TAKE A',
                      ),
                      span(
                        punching ? 'hot' : '',
                        incomplete
                          ? m.completeBars + ' FULL BARS'
                          : selectedLane + '   /   ' + two(m.first) + '–' + two(m.last),
                      ),
                    ),
                    key('sideA', 'A', keys.sideA, 'Original take (A)'),
                    key(
                      'sideB',
                      m.demoB ? 'DEMO B' : 'B',
                      keys.sideB,
                      m.demoB ? 'Load the cutoff comparison (B)' : 'Punched take (B)',
                      amber,
                    ),
                    key(
                      'keep',
                      m.confirm === 'keep' ? 'SURE?' : 'KEEP ' + (m.sideB ? 'B' : 'A'),
                      keys.keep,
                      'Keep this side as the new source',
                    ),
                    key(
                      'punch',
                      'PUNCH',
                      keys.punch,
                      'Re-record ' + selectedLane + ' on selected bars (P)',
                      red,
                    ),
                    key(
                      'promote',
                      'PROMOTE',
                      keys.promote,
                      'Keep the exact take in History and copy these complete bars into a new editable version',
                      amber,
                    ),
                    key('takeScore', 'TO SCORE', keys.takeScore, 'Download score from recorded downbeats'),
                  ),
                ]
              : []),
          ),
          div('arrangementBank').children(
            Rails(h, {
              key: 'rails',
              props: {
                pending: m.pending,
                latched: m.latched,
                bar: m.bar,
                first: m.first,
                last: m.last,
                pattern: m.pattern,
                order: m.order,
                bankPage: m.bankPage,
                chainPage: m.chainPage,
                patterns: m.patterns,
                latch: m.latch,
                evolving: evolve.on,
                mode: m.mode,
                loading: m.loading || !!m.review,
                locked: m.locked,
                take: m.take,
                exporting: m.exporting,
              },
              onEmit: forward,
            }),
            Automation(h, {
              key: 'automation',
              props: {
                first: m.first,
                last: m.last,
                bar: m.bar,
                lane: m.lane,
                points: m.points,
                fixed,
                writable,
                listening: m.mode === 'loop',
              },
              onEmit: forward,
            }),
            Sections(h, {
              key: 'structure',
              props: {
                sections: m.sections,
                expanded: m.expanded,
                sectionName: m.sectionName,
                curve: m.curve,
                phraseLabel: m.phraseLabel,
                first: m.first,
                last: m.last,
                bars: m.order.length,
                lane: m.lane,
                fixed,
                blocked,
                captureBlocked,
                confirming: m.confirm === 'song',
                agentConfirm: m.confirm === 'agent',
              },
              onEmit: forward,
            }),
          ),
          div('editorBank').children(
            Roll(h, {
              key: 'roll',
              props: {
                pattern: r?.answer || liveRow ? m.bar : m.pattern,
                played: r?.answer ? 'Reply bar' : liveRow ? 'Live bar' : '',
                step: m.mode && m.mode !== 'loop' ? 0 : m.step,
                chart: m.chart,
                info: m.info,
                labels: m.labels,
                fixed,
              },
              onEmit: forward,
            }),
            div('editTools').children(
              key('copy', 'COPY', keys.copy, 'Copy to a new bank slot'),
              key('vary', 'VARY', keys.vary, 'Seeded variation ' + m.seed),
              key('lower', 'PITCH −', keys.lower),
              key('raise', 'PITCH +', keys.raise),
              key('shorter', 'GATE −', keys.shorter),
              key('longer', 'GATE +', keys.longer),
              key('accent', 'ACC', keys.accent, 'Step accent'),
              key('slide', 'SLIDE', keys.slide),
              key('tie', 'TIE', keys.tie),
              key('rest', selected.note ? 'REST' : 'NOTE', keys.rest),
              key('undo', 'UNDO', keys.undo),
              key('redo', 'REDO', keys.redo),
            ),
            ...(!expandedMix ? [dials] : []),
            div('settings').children(
              key('reset', 'RELEASE', keys.reset, 'Release all held controls back to score automation'),
              key('saw', 'SAW', keys.saw),
              key('square', 'SQUARE', keys.square),
              key('slower', 'BPM −', keys.slower),
              key('faster', 'BPM +', keys.faster),
              key('less', 'SWING −', keys.less),
              key('more', 'SWING +', keys.more),
              key('eco', 'ECO', keys.eco, m.nativeAudio ? 'Reduce screen updates' : 'Reduce screen updates and request 512 frames of output buffering during live playback'),
              key('large', '512', keys.large, 'Request 512 frames'),
              key('small', '256', keys.small, m.nativeAudio ? 'Request 256 frames' : 'Request 256-frame worklet blocks. Eco requests a 512-frame output buffer.'),
              key('timing', 'TIMING', keys.timing, 'Download timing for the last 32 passes'),
            ),
            div('hint').children(
              h.span
                .attr('role', 'status')
                .attr('class', m.warning ? 'warning' : '')
                .children(notice),
              span('trim', m.info[m.step - 1]),
            ),
          ),
        ),
    )
  },
})
