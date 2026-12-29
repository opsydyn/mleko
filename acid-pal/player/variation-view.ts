import { Brand } from './brand.ts'
import { Html } from 'effect/ui/html'
import { UiSchema } from 'effect/ui'
import { Schema } from 'effect'
import {
  HeadlessButton,
  Knob,
  Lcd,
  Meter,
  Panel,
  PushButton,
  Screw,
  scaleMarks,
  screwTurns,
  type IconName,
} from '@opsydyn/effect-knobs'

export const lime = '#c3ff51'
export const amber = '#ffad4d'
export const two = (n: number) => String(n).padStart(2, '0')
export const defaults = [35, 30, 25, 40]
export const Action = UiSchema.TaggedEnum({
  Key: { id: Schema.String },
  Turn: { index: Schema.Number, value: Schema.Number },
})
export type Action = typeof Action.Type
const State = Schema.Struct({
  playing: Schema.Boolean,
  peak: Schema.Number,
  busy: Schema.Boolean,
  ready: Schema.Boolean,
  b: Schema.Boolean,
  bpm: Schema.Number,
  bar: Schema.Number,
  step: Schema.Number,
  focus: Schema.Number,
  patterns: Schema.Array(Schema.Number),
  wave: Schema.String,
  revision: Schema.Number,
  names: Schema.Array(Schema.String),
  selected: Schema.String,
  agent: Schema.String,
  note: Schema.String,
  looping: Schema.Boolean,
  approved: Schema.Boolean,
  allowed: Schema.Boolean,
  undo: Schema.Boolean,
  restored: Schema.Boolean,
  target: Schema.NullOr(Schema.Number),
  amounts: Schema.Array(Schema.Number),
  seed: Schema.Number,
  message: Schema.String,
  warning: Schema.Boolean,
  chart: Schema.Array(Schema.String),
  labels: Schema.Array(Schema.Array(Schema.String)),
  changes: Schema.Array(Schema.Number),
  affected: Schema.Array(Schema.Number),
  count: Schema.Number,
  inspect: Schema.Number,
  info: Schema.String,
  dirty: Schema.Boolean,
  temporary: Schema.Boolean,
  locked: Schema.Boolean,
})
export type State = typeof State.Type
export function nextBar(state: State) {
  return state.affected.find((bar) => bar > state.bar) ?? state.affected[0]
}

const keys = ['Octave', 'Accent', 'Slide', 'Gate']
const scale = scaleMarks({ min: 0, max: 100, taper: 'Linear' }, 21).map(({ value }) => ({ value }))
const turns = screwTurns('Variations', 4)
const short = (name: string) => name.replace(/^take-/, '').toUpperCase()

export const Studio = Html.component({
  name: 'Variations',
  props: State,
  model: Schema.Null,
  message: Action,
  events: Action,
}).make({
  init: () => null,
  update: ($, action) => $.emit(action),
  view: (h) => {
    const m = h.props
    const div = (cls: string) => h.div.attr('class', cls)
    const span = (cls: string, text: string) => h.span.attr('class', cls).children(text)
    const label = (text: string) => span('label', text)
    const key = (
      id: string,
      legend: string,
      hint: string,
      disabled = false,
      on?: boolean,
      icon?: IconName,
      ring = lime,
    ) =>
      div('key ' + id)
        .key(id)
        .children(
          PushButton(h, {
            key: id,
            props: {
              label: hint,
              legend,
              hint,
              disabled,
              shape: 'Key',
              ring,
              lit: !!on,
              ink: on || id === 'play' ? ring : '#f0f1e9',
              ...(icon ? { icon } : {}),
              ...(on === undefined ? {} : { on }),
            },
            onEmit: ({ _tag }) => (_tag === 'Pressed' ? Action.Key({ id }) : undefined),
          }),
        )
    const panelKey = (id: string, legend: string, hint: string, disabled = false, on?: boolean) =>
      HeadlessButton(h, {
        key: id,
        props: { label: hint },
        onEmit: ({ _tag }) => (_tag === 'Pressed' && !disabled ? Action.Key({ id }) : undefined),
        view: (button) =>
          button
            .root(h.button)
            .attr('class', 'pad ' + id)
            .attr('disabled', disabled ? '' : undefined)
            .attr('title', hint)
            .attr('aria-pressed', on === undefined ? undefined : on ? 'true' : 'false')
            .children(legend),
      })
    const blocked = m.busy || !m.ready
    const active = m.patterns[(m.bar - 1) % m.patterns.length] ?? m.focus
    const branch = m.names.indexOf(m.selected)
    const spanLabel =
      m.affected.length > 1
        ? two(m.affected[0]) + '–' + two(m.affected[m.affected.length - 1])
        : two(m.affected[0] ?? 1)
    const page = 3 * Math.floor(Math.max(0, branch) / 3)
    const sequence = Array.from({ length: 16 }, (_, i) => i + 1)
    const track = (i: number) => {
      const live = m.b === (i === 1)
      const id = i ? 'B' : 'A'
      const caption = i ? m.selected || 'No take' : 'Main'
      const disabled = i ? !m.selected : !m.ready
      return div('track ' + id + (live ? ' audible' : ''))
        .key(id)
        .children(
          HeadlessButton(h, {
            key: 'side' + id,
            props: { label: i ? 'Audition B' : 'Audition A' },
            onEmit: ({ _tag }) => (_tag === 'Pressed' && !disabled ? Action.Key({ id }) : undefined),
            view: (button) =>
              button
                .root(h.button)
                .attr('class', 'ab')
                .attr('disabled', disabled ? '' : undefined)
                .attr('aria-pressed', live ? 'true' : 'false')
                .attr('title', caption)
                .children(span('letter', id), span('trackName', caption), span('signal', '')),
          }),
          div('roll').children(
            m.chart[i]
              ? h.img.attrs({ src: m.chart[i], alt: '', draggable: 'false' })
              : span('waiting', ''),
            div('notes cols').children(
              sequence.map((n) =>
                h.span
                  .key(String(n))
                  .attr(
                    'class',
                    (m.changes.includes(n) ? 'changed ' : '') +
                      (n === m.inspect ? 'inspected ' : '') +
                      (m.labels[i]?.[n - 1]?.endsWith('↗') ? 'link' : ''),
                  )
                  .children(m.labels[i]?.[n - 1]?.replace('↗', '') ?? ''),
              ),
            ),
          ),
        )
    }
    const patternStepper = (name: string, num: string, locked: boolean) =>
      div('stepper').children(
        key(name + 'Down', '−', 'Decrease ' + name, locked),
        h.output.attr('aria-label', name).children(num),
        key(name + 'Up', '+', 'Increase ' + name, locked),
      )
    return div('instrument').children(
      Panel(h, { label: 'ACID PAL variations', finish: 'Brushed', colourway: 'Graphite' })
        .attr('id', 'plate')
        .children(
          turns.map((turn, i) =>
            div('bolt bolt' + i)
              .key('bolt' + i)
              .children(Screw(h, { kind: 'Hex', turn })),
          ),
          div('head').children(
            Brand(h, m.agent ? 'AGENT REVIEW' : 'VARIATIONS'),
            div('transport').children(
              key(
                'play',
                m.playing ? 'PAUSE' : 'PLAY',
                m.playing ? 'Pause' : 'Play',
                !m.ready,
                m.playing,
                m.playing ? 'pause' : 'play',
              ),
              key('stop', 'STOP', 'Stop', !m.ready, undefined, 'stop'),
            ),
            div('clock').children(
              Lcd(h, {
                label: 'Transport',
                ink: lime,
                fit: 240,
                readouts: [
                  { caption: 'BPM', value: m.ready ? String(m.bpm) : '---', digits: 3 },
                  {
                    caption: 'BAR',
                    value: m.ready ? two(m.bar) : '--',
                    digits: m.patterns.length > 99 ? 3 : 2,
                  },
                  { caption: 'STEP', value: m.ready ? two(m.step) : '--', digits: 2 },
                ],
              }),
            ),
            div('output').children(
              div('between').children(
                label('Output'),
                span('db', (m.peak > 0.0001 ? (20 * Math.log10(m.peak)).toFixed(1) : '−∞') + ' dBFS'),
              ),
              div('meter').children(
                Meter(h, { label: 'Output peak', level: m.peak, orientation: 'Horizontal', segments: 28 }),
              ),
              div('between specs').children(
                h.span.children(m.wave.toUpperCase() + ' / 48 kHz'),
                h.span.children(!m.ready ? '' : m.target === null ? 'UNITY' : m.target.toFixed(1) + ' LUFS'),
              ),
            ),
          ),
          div('screen').children(
            div('ruler').children(
              span('patternLabel', m.ready ? 'PAT ' + two(active) : 'PAT --'),
              div('cols').children(
                sequence.map((n) =>
                  panelKey('step' + n, two(n), 'Inspect step ' + n, !m.ready, n === m.inspect),
                ),
              ),
            ),
            track(0),
            track(1),
            div('playline').children(
              div('cols').children(
                sequence.map((n) =>
                  h.div
                    .key(String(n))
                    .attr(
                      'class',
                      (m.changes.includes(n) ? 'delta ' : '') + (n === m.step && m.playing ? 'cursor' : ''),
                    ),
                ),
              ),
            ),
            div('legend').children(
              div('jumpGroup').children(
                span('changes', m.count + ' STEP' + (m.count === 1 ? '' : 'S') + ' CHANGED'),
                m.affected.length && !m.inspect
                  ? panelKey(
                      'jump',
                      'BAR ' + two(nextBar(m)) + ' ›',
                      'Cue bar ' + nextBar(m) + '. Changes in bars ' + m.affected.join(', '),
                      blocked,
                    )
                  : span('empty', ''),
              ),
              m.inspect
                ? span('detail', m.info)
                : div('symbols').children(
                    span('symbol', '●'),
                    ' Accent',
                    span('symbol', '↗'),
                    ' Slide',
                    span('symbol', '—'),
                    ' Tie',
                  ),
              span('rev', 'MAIN   R' + two(m.revision)),
            ),
          ),
          m.agent
            ? div('submission').children(
                div('credit').children(label('Agent'), span('actor', m.agent)),
                span('listening', m.note),
                div('range').children(
                  panelKey(
                    'loop',
                    'LOOP ' + spanLabel,
                    'Loop changed bars ' + spanLabel,
                    blocked,
                    m.looping,
                  ),
                  panelKey('full', 'FULL', 'Play from bar 1', blocked, !m.looping),
                ),
              )
            : span('noAgent', ''),
          div('review').children(
            div('group pattern').children(
              label('Edit pattern'),
              patternStepper('pattern', two(m.focus), blocked || new Set(m.patterns).size < 2),
            ),
            div('group takes').children(
              label('Branches'),
              div('branchKeys').children(
                key('prev', '‹', 'Previous branches', blocked || page === 0),
                [0, 1, 2].map((i) => {
                  const name = m.names[page + i]
                  return key(
                    'take' + i,
                    name ? short(name).slice(0, 9) : '—',
                    name ? 'Select ' + name : 'Empty slot ' + (i + 1),
                    blocked || !name,
                    !!name && name === m.selected,
                    undefined,
                    amber,
                  )
                }),
                key('next', '›', 'Next branches', blocked || page + 3 >= m.names.length),
              ),
            ),
            div('group decision').children(
              label('Review'),
              div('approval').children(
                key(
                  'approve',
                  m.approved ? 'APPROVED' : 'APPROVE',
                  'Approve variation',
                  blocked || !m.allowed || m.dirty,
                  m.approved,
                  undefined,
                  amber,
                ),
                panelKey('merge', 'MERGE', 'Merge into main', blocked || !m.approved || !m.allowed),
                key('undo', m.restored ? 'REDO' : 'UNDO', m.restored ? 'Redo' : 'Undo', blocked || !m.undo),
              ),
            ),
          ),
          div('generator').children(
            div('dials').children(
              keys.map((name, index) => {
                const value = m.amounts[index]
                return div('channel')
                  .key(name)
                  .children(
                    label(name),
                    div('dial').children(
                      Knob(h, {
                        key: name,
                        props: {
                          label: name,
                          valueText: value + '%',
                          min: 0,
                          max: 100,
                          value,
                          scale,
                          rest: defaults[index],
                          feedback: false,
                          taper: 'Linear',
                        },
                        onEmit: ({ value }) => Action.Turn({ index, value: Math.round(value) }),
                      }),
                    ),
                    h.output.children(String(value), span('percent', '%')),
                  )
              }),
            ),
            div('generateGroup').children(
              div('seedCaption').children(label('Seed'), span('small', m.dirty ? 'EDITED' : '')),
              patternStepper('seed', String(m.seed).padStart(4, '0'), blocked),
              panelKey('generate', 'GENERATE', 'Generate variations', blocked || m.locked),
            ),
          ),
          div('bottom').children(
            div('files').children(
              key('open', 'OPEN', 'Open score or project', m.busy),
              key('save', 'SAVE ZIP', 'Save project ZIP', blocked),
            ),
            h.div
              .attr('class', 'status' + (m.warning ? ' warning' : ''))
              .attr('role', 'status')
              .children(m.message),
            span('local', m.temporary ? 'SESSION ONLY' : 'LOCAL'),
          ),
        ),
      div('shortcuts').children(
        [
          ['Space', 'Play / pause'],
          ['A B', 'Compare'],
          ['1 2 3', 'Select branch'],
          ['Esc', 'Stop'],
        ].map(([k, v]) => h.span.key(k).children(h.kbd.children(k), v)),
      ),
    )
  },
})
