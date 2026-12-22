import { app, protocol } from 'electron'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

// External, unmodified zhanbodev/clawd-buddy @ 78673f1773552ab794487c1e5df30bd325b1f6bb.
// Only these three reviewed modules can be imported. Never load a project's plugins.
const modules = new Map([
  ['register.js', 'e441a781656da1614dd21acd87f47997259e5843692c1330aab769914bd95619'],
  ['clawd-scene.js', '14057ff44ef0ef9d35a099d068606e3b88ef68563eb02045c94350417b6c3b74'],
  ['clawd-game.js', 'cf20a7d5da56c37a0822b3f66f10e2e280b7c66b418156064018d8ddd2751629'],
])
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'clawdbuddy',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
])

export function serveBuddy() {
  const base = app.isPackaged ? dirname(process.execPath) : app.getAppPath()
  const paths = [join(base, 'clawd-buddy'), join(base, '.reference', 'clawd-buddy')]
  if (process.env.LOCALAPPDATA) paths.push(join(process.env.LOCALAPPDATA, 'ClaudeBase', 'clawd-buddy'))
  protocol.handle('clawdbuddy', async ({ url }) => {
    const name = new URL(url).pathname.slice(1)
    const hash = modules.get(name)
    if (hash && url === 'clawdbuddy://local/' + name) {
      for (const path of paths) {
        const source = (await readFile(join(path, 'hooks', name), 'utf8').catch(() => '')).replaceAll(
          '\r\n',
          '\n',
        )
        if (createHash('sha256').update(source).digest('hex') === hash)
          return new Response(source, {
            headers: { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' },
          })
      }
    }
    return new Response(null, { status: 404 })
  })
}
