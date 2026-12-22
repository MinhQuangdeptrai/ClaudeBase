import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
// Claude Pet 5d1fd93. Local data only. No mod registration, JS import or eval.
export interface Sprite {
  w: number
  h: number
  fps: number
  palette: string[]
  a0: number[]
  base: string
  deltas: string[]
}
export type Library = {
  sprites: Record<string, Sprite>
  clips: Record<string, { sp: string; start: number; end?: number; fps: number }>
}
export async function pet(): Promise<Library | null> {
  if (!process.env.LOCALAPPDATA) return null
  try {
    const file = join(
      process.env.LOCALAPPDATA,
      'ClaudeBase',
      'claude-pet',
      'clawd-pet',
      'hooks',
      'sprites.ts',
    )
    if ((await stat(file)).size > 2000000) return null
    const raw = (await readFile(file, 'utf8')).replaceAll('\r\n', '\n')
    if (
      createHash('sha256').update(raw).digest('hex') !==
      '1b9c881eb7b3217f14fbbb68016b1bc62e61883fafdad198476fe7589acb4883'
    )
      return null
    const lines = raw.split('\n')
    const parse = (line: string) => JSON.parse(line.slice(line.indexOf(' = ') + 3))
    return { sprites: parse(lines[3]), clips: parse(lines[6]) }
  } catch {
    return null
  }
}
