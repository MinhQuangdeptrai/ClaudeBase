import './supervisor.mjs'
import { build } from 'esbuild'
import { readdir, unlink, mkdir, copyFile, writeFile, readFile } from 'node:fs/promises'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'
await mkdir('dist', { recursive: true })
for (const name of await readdir('dist')) {
  if (/^(?:buddy-worker|(?:TerminalView|Formula|chunk)-[A-Z0-9]{8})\.js$/.test(name))
    await unlink('dist/' + name)
}
const svg = await readFile('src/mark.svg', 'utf8')
const icon =
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" rx="58" fill="#191a1d"/><g transform="translate(38 44) scale(1.8)">' +
  svg
    .slice(svg.indexOf('>') + 1, -7)
    .replace('<path', '<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path') +
  '</g></g></svg>'
await writeFile('dist/icon.ico', await pngToIco(await sharp(Buffer.from(icon)).png().toBuffer()))
await copyFile('src/index.html', 'dist/index.html')
const shared = { bundle: true, outdir: 'dist', logLevel: 'warning', target: 'es2023' }
const node = { ...shared, platform: 'node', external: ['electron', '@anthropic-ai/claude-agent-sdk'] }
await Promise.all([
  build({
    ...node,
    entryPoints: ['src/main.ts', 'src/review-worker.ts', 'src/history-worker.ts', 'src/terminal.ts'],
    format: 'esm',
    outExtension: { '.js': '.mjs' },
  }),
  build({ ...node, entryPoints: ['src/preload.ts'], format: 'cjs', outExtension: { '.js': '.cjs' } }),
  build({
    ...shared,
    entryPoints: ['src/ui.tsx'],
    format: 'esm',
    splitting: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.woff2': 'file', '.svg': 'dataurl' },
    minify: true,
  }),
])
