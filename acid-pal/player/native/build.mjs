import { build } from 'esbuild'
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = process.env.ACID_PAL_DIST || 'dist'
const licenses = ['native/node_modules/@effect/ui-native', 'native/node_modules/fast-text-encoding',
  'node_modules/effect', 'node_modules/@opsydyn/effect-knobs', 'node_modules/@pleat/core',
  'node_modules/@pleat/ui']
const result = await build({
  entryPoints: ['native/dials.ts'], bundle: true, platform: 'browser', format: 'iife',
  globalName: 'AcidDials', write: false, preserveSymlinks: true, minify: true, target: 'safari16',
  define: { global: 'globalThis' }, conditions: ['@pleat/source', '@effect-knobs/source'],
})
writeFileSync(join(dist, 'Dials.js'), result.outputFiles[0].text + '\nAcidDials.render;\n')
copyFileSync('acid-pal.webp', join(dist, 'acid-pal.webp'))
writeFileSync(join(dist, 'Dials-Licenses.txt'), licenses.map(p =>
  p.split('node_modules/').pop() + '\n' + readFileSync(p + '/LICENSE', 'utf8')).join('\n\n')
  + '\nFoldkit Viz 1.0.1 · MIT · Alan P Currie\n')
