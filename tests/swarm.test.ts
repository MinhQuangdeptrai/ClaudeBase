import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { Continuity } from '../src/continuity'
import {
  hasSwarmCommand,
  nativeAgyBoardHint,
  NATIVE_SWARM_BOARD_KEY,
  swarmComposerCommand,
  swarmPrompt,
} from '../src/swarm'

test('only a native Swarm command advertisement enables the ACP route', () => {
  assert.equal(hasSwarmCommand([{ name: 'agents', description: '/swarm' }]), false)
  assert.equal(hasSwarmCommand([{ name: 'swarm' }]), true)
  assert.equal(hasSwarmCommand(undefined), false)
})

test('recognizes explicit tasks, opens the board locally, and puts the native command before handoff context', () => {
  assert.equal(swarmComposerCommand('Discuss /swarm'), undefined)
  assert.deepEqual(swarmComposerCommand('/swarm board'), { kind: 'board' })
  assert.deepEqual(swarmComposerCommand('/swarm'), { kind: 'board' })
  assert.deepEqual(swarmComposerCommand('/swarm inspect\ntwo files'), {
    kind: 'task',
    task: 'inspect\ntwo files',
  })
  assert.equal(
    swarmPrompt('Context\n\nCurrent user request:\nInspect two files'),
    '/swarm Context\n\nCurrent user request:\nInspect two files',
  )
})

test('normal turns do not overwrite the last Swarm request status or native conversation mapping', () => {
  const b = new Continuity(':memory:')
  try {
    const id = randomUUID()
    const cwd = 'Check'
    const link = b.ensure(cwd, id)
    const native = randomUUID()
    b.bind({ id: link.agy, link: id, cwd, native, state: 'running' })
    b.start(cwd, id, 'agy', 'Inspect two files', '', {}, 0, undefined, false, undefined, {
      swarmRequested: true,
    })
    b.finish(id, 'stopped')
    b.start(cwd, id, 'agy', 'Hello', '', {}, 0)
    b.finish(id, 'done')
    const resumed = b.find(cwd, id)!
    assert.equal(resumed.acp, native)
    assert.equal(b.history(resumed, 0).swarmRequest, 'stopped')
  } finally {
    b.db.close()
  }
})

test('board shortcut waits for the native board affordance and never presses Enter', () => {
  assert.equal(nativeAgyBoardHint('• Swarm(Read files) Done · 5 posts · alt+s board · alt+x dismiss'), true)
  assert.equal(nativeAgyBoardHint('  ? for shortcuts                    Gemini Neon · high'), false)
  assert.equal(nativeAgyBoardHint('Do you trust the contents of this project?'), false)
  assert.equal(nativeAgyBoardHint('Signing in...'), false)
  assert.equal(NATIVE_SWARM_BOARD_KEY, '\x1bs')
})
