import { createServer, createConnection } from 'node:net'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { writeFileSync, unlinkSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { trace } from './telemetry.ts'

const pipe = (name: string) => '\\\\.\\pipe\\cb-diagnostics-' + name
export function serveDiagnostics(
  dir: string,
  report: () => Promise<object>,
  capture: () => Promise<string | undefined>,
) {
  const name = randomBytes(24).toString('hex'),
    key = randomBytes(32).toString('hex')
  const file = join(dir, 'live.json')
  let asking = false
  const server = createServer((s) => {
    s.setTimeout(32000, () => s.destroy())
    s.on('error', () => s.destroy())
    let input = ''
    s.on('data', async (chunk) => {
      input += chunk
      if (input.length > 100) return s.destroy()
      if (!input.endsWith('\n')) return
      s.pause()
      input = input.slice(0, -1)
      try {
        if (input === key + ' state') s.end(JSON.stringify(await report()))
        else if (input === key + ' screenshot' && !asking) {
          asking = true
          try {
            s.end(JSON.stringify({ image: await capture() }))
          } finally {
            asking = false
          }
        } else s.destroy()
      } catch {
        s.destroy()
      }
    })
  })
  server.maxConnections = 5
  server.on('error', (error) => trace('app', 'error', { error }))
  server.listen(pipe(name), () => {
    try {
      writeFileSync(file, JSON.stringify({ name, key }), { mode: 0o600 })
    } catch (error) {
      trace('app', 'error', { error })
      server.close()
    }
  })
  return () => {
    try {
      unlinkSync(file)
    } catch {}
    server.close()
  }
}
export async function live(dir: string, action: 'state' | 'screenshot') {
  try {
    const { name, key } = JSON.parse(await readFile(join(dir, 'live.json'), 'utf8'))
    if (!/^[a-f0-9]{48}$/.test(name) || !/^[a-f0-9]{64}$/.test(key)) return
    return await new Promise<any>((resolve) => {
      const s = createConnection(pipe(name), () => s.write(key + ' ' + action + '\n'))
      let data = ''
      s.setTimeout(action === 'state' ? 1800 : 31000, () => s.destroy())
      s.on('error', () => s.destroy())
      s.on('close', () => resolve(undefined))
      s.on('data', (chunk) => {
        data += chunk
        if (data.length > 550000) s.destroy()
      })
      s.on('end', () => {
        try {
          resolve(JSON.parse(data))
        } catch {
          resolve(undefined)
        }
      })
    })
  } catch {
    return
  }
}
