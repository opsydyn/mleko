import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { nativeFiles } from './chain-files.ts'
import { bridge, nativePerform } from './chain-native.ts'

globalThis.window = globalThis
function install(name, handle) {
  const handler = { postMessage: async raw => JSON.stringify(await handle(JSON.parse(raw))) }
  globalThis.webkit = { messageHandlers: { [name]: handler } }
}
const source = new TextEncoder().encode('{"score":1}')

test('without a native bridge the browser keeps its ordinary audio and file paths', () => {
  assert.equal(bridge('acidJam'), undefined)
  assert.equal(nativeFiles(), undefined)
})

test('closing an opening session cannot report stale notes or a late failure', async () => {
  const pending = Promise.withResolvers()
  const commands = []
  install('acidJam', m => {
    commands.push(m)
    return m.kind === 'start' ? pending.promise : {}
  })
  const run = nativePerform(bridge('acidJam'), source, 'play', [], 256, assert.fail, assert.fail, assert.fail)
  run.close()
  run.close()
  run.cue(1, 2)
  pending.reject(Error('late error'))
  await tick()
  assert.deepEqual(commands.map(m => m.kind), ['start', 'close'])
  assert.equal(commands[0].id, commands[1].id)
})

test('invalid packets stop the native pass once without starting a second engine', async () => {
  const commands = []
  const errors = []
  install('acidJam', m => {
    commands.push(m.kind)
    return m.kind === 'start' ? {rate:96000} : {packet:[]}
  })
  nativePerform(bridge('acidJam'), source, 'record', [], 512, assert.fail, assert.fail, e => errors.push(e))
  await tick()
  assert.deepEqual(commands, ['start', 'read', 'close'])
  assert.deepEqual(errors, ['Incompatible native audio snapshot.'])
})

test('native punch returns the take only at completion and keeps driver diagnostics separate', async () => {
  const result = Promise.withResolvers()
  const packet = Array(90).fill(0)
  const punch = {first:2,last:3,lane:0}
  const commands = []
  install('acidJam', m => {
    commands.push(m)
    if (m.kind === 'start') return {rate:44100}
    if (m.kind === 'read') {
      packet[58] = 512
      const done = commands.some(c => c.kind === 'stop')
      if (done) {
        packet[11] = packet[17] = 1
        packet[16] = 43
        packet[13] = 88200
      }
      return {packet, acks:[], misses:2, ...(done ? { take:'{}', timing:{
        blocks:173, min_block_frames:512, max_block_frames:512,
        reported_xruns:2, gaps_over_2x:3, over_budget:1,
      }} : {})}
    }
    return {}
  })
  const pass = nativePerform(bridge('acidJam'), source, 'punch', [null], 256, data => {
    if (data.done) result.resolve(data)
    else {
      pass.set(0, 660)
      pass.stop()
    }
  }, assert.fail, result.reject, punch)
  const done = await result.promise
  assert.deepEqual(commands.map(m => m.kind), ['start','read','set','stop','read','close'])
  assert.deepEqual(commands[0].punch, punch)
  assert.equal(done.written, 43)
  assert.equal(done.complete, true)
  assert.equal(new TextDecoder().decode(done.take), '{}')
  assert.equal(done.timing.requested_frames, 256)
  assert.equal(done.timing.max_block_frames, 512)
  assert.equal(done.timing.sample_rate, 44100)
  assert.equal(done.timing.gaps_over_2x, 3)
  assert.equal(done.timing.underruns_during_pass, 2)
})

test('native file picker cancellation, chunked ZIP, MCP link and abort on truncated read', async () => {
  const data = Buffer.alloc(786432 + 5, 255)
  const chunks = []
  const commands = []
  install('acidFiles', m => {
    commands.push(m.kind)
    switch (m.kind) {
      case 'open': return {}
      case 'save': return m.name === 'cancel.json' ? {} : {id:5}
      case 'write':
        chunks.push(Buffer.from(m.data, 'base64'))
        return {saved:chunks.length === 2}
      case 'link': return {linked:true}
      case 'pollLink': return m.idle ? {id:6, size:8, name:'jam.a.b.history.json'} : {}
      case 'read': return {data:btoa('short'), done:true}
      default: return {}
    }
  })
  const files = nativeFiles()
  assert.equal(await files.open(), undefined)
  assert.equal(await files.save('cancel.json', source), false)
  assert.equal(await files.save('take.zip', new Blob([data])), true)
  assert.deepEqual(Buffer.concat(chunks), data)
  const poll = await files.link()
  assert.equal(await poll(false), undefined)
  await assert.rejects(poll(true), /Incomplete file transfer/)
  assert.equal(commands.at(-1), 'cancel')
})
