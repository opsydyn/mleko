// The live editor, device check and matched comparison all ship as local HTML.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const read = path => readFileSync(path, 'utf8')
const logo = 'data:image/webp;base64,' + readFileSync('acid-pal.webp').toString('base64')
// Match notices to the versions resolved by this standalone player.
const viz = JSON.parse(read(new URL('../package.json', import.meta.resolve('@opsydyn/foldkit-viz'))))
const licenses = [
  ...['@opsydyn/effect-knobs', 'effect', 'fflate'].map(name => name + '\n' + read('node_modules/' + name + '/LICENSE')),
  '@pleat/core\n' + read(new URL('../LICENSE', import.meta.resolve('@pleat/core'))),
  '@pleat/ui\n' + read(new URL('../LICENSE', import.meta.resolve('@pleat/ui'))),
].join('\n')
export async function panel(entry, title, path, define, css = 'panel.css', localOnly = false) {
  const result = await build({
    entryPoints: [entry], write: false, bundle: true, format: 'iife', minify: true,
    nodePaths: [fileURLToPath(new URL('./node_modules', import.meta.url))],
    platform: 'browser', target: 'es2022', preserveSymlinks: true,
    conditions: ['@pleat/source', '@effect-knobs/source'],
    define: { ...define, __ACID_PAL_LOGO__: JSON.stringify(logo) },
  })
  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    localOnly === 'chain' ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data:; media-src blob:; base-uri 'none'; form-action 'none'">` :
    localOnly ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">` : '',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>' + title + ' · ACID PAL</title><link rel="icon" href="data:,">',
    '<style>', read('brand.css'), ...[css].flat().map(read), '</style></head><body><main id="app"></main>',
    '<noscript>Enable JavaScript for the live synthesizer.</noscript>',
    '<script>', result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'), '</script>',
    '<!--', `Foldkit Viz ${viz.version} · ${viz.license} · ${viz.author}`, licenses.replaceAll('-->', '--&gt;'), '--></body></html>',
  ].join('\n')
  writeFileSync(path, html)
  console.log('%s · %d KiB', path, Math.round(Buffer.byteLength(html) / 1024))
}
