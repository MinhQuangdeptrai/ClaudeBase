import assert from 'node:assert/strict'
import test from 'node:test'
import { pet } from '../src/pet-source.js'
import { decode, palette } from '../src/Clawd.js'
import { chat, receive } from '../src/state.js'
test('Claude Pet decodes the external frame library with identical silhouettes across modes', async (t) => {
  const data = await pet()
  if (!data) return t.skip('No matching local Claude Pet checkout')
  let count = 0
  for (const sprite of Object.values(data.sprites)) {
    const frames = decode(sprite)
    assert.equal(frames.length, 1 + sprite.deltas.length)
    assert.deepEqual(palette(sprite, false), sprite.palette)
    const superColors = palette(sprite, true)
    assert(superColors.includes('#ffffff') && superColors.includes('#a879ef'))
    for (const frame of frames) {
      assert.equal(frame.length, 48 * 40)
      assert(frame.every((p) => p === 255 || (!!superColors[p] && !!sprite.palette[p])))
      count++
    }
  }
  for (const c of Object.values(data.clips)) {
    const frames = decode(data.sprites[c.sp])
    assert(frames[c.start] && frames[c.end ?? frames.length - 1] && c.fps > 0)
  }
  t.diagnostic(
    [
      Object.keys(data.sprites).length + ' sprites',
      count + ' frames',
      Object.keys(data.clips).length + ' clips',
    ].join(' · '),
  )
})
test('mode intent is separate from CLI confirmation and only a real task event creates an agent', () => {
  const c = chat('demo')
  c.ultracode = true
  assert(!c.confirmedUltra)
  receive(c, { type: 'entry', id: c.id, entry: { kind: 'tool', tool: 'Agent', toolId: 'foo', text: '{}' } })
  assert(!c.agents)
  receive(c, { type: 'init', id: c.id, ultra: true, skills: [], mcp: [], commands: [], model: 'test' })
  assert(c.confirmedUltra)
  const a = { id: 'A', at: 1, description: 'test', status: 'running' }
  receive(c, { type: 'agent', id: c.id, agent: a })
  receive(c, { type: 'agent', id: c.id, agent: { ...a, status: 'completed' } })
  assert.deepEqual(c.agents, [{ ...a, status: 'completed' }])
  receive(c, { type: 'end', id: c.id, status: 'done', usage: { input: 7, output: 9, cost: 0.03 } })
  receive(c, { type: 'end', id: c.id, status: 'done', usage: { input: 3, output: 3, cost: 0.05 } })
  assert.deepEqual(c.total, { input: 10, output: 12, cost: 0.05 })
})
