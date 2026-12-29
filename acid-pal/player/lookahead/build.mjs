import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

async function bundle(entry, define = {}) {
  const result = await build({
    entryPoints: ['lookahead/' + entry + '.mjs'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2022',
    define,
  })
  return result.outputFiles[0].text
}
const wasm = readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm')
process.stdout.write(
  await bundle('bench', {
    __SINK__: JSON.stringify(await bundle('consumer')),
    __PRODUCER__: JSON.stringify(await bundle('producer')),
    __SCORE__: JSON.stringify(readFileSync('../compositions/ap-001/the-harmonica.json', 'utf8')),
    __WASM__: JSON.stringify(wasm.toString('base64')),
  }),
)
