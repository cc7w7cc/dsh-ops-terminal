// Bundles the WebUSB/ADB stack into one browser file the Host serves.
// The packages are ESM-only and expect a bundler, so this stays a build step
// rather than something the page loads from node_modules.
import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

// xterm ships its own stylesheet; the page needs it, and the bundle cannot
// import CSS, so it is inlined into a generated module before bundling.
const css = await readFile('node_modules/@xterm/xterm/css/xterm.css', 'utf8')
await writeFile('tools/generated-xterm-css.js', `export default ${JSON.stringify(css)}\n`)

await build({
  entryPoints: ['tools/entry.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110'],
  outfile: 'client/vendor/webadb.js',
  minify: true,
  legalComments: 'none',
})
console.log('built client/vendor/webadb.js')
