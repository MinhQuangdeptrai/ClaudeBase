// Explicit opt-in. A real installed CLI talks only to a local deterministic
// Messages fixture with an empty temporary config. No model or service key.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, stat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { RunEvent } from '../src/shared.js'
import sharp from 'sharp'

import { respond } from './provider.js'

test(
  'installed CLI with isolated loopback fixture • create, approve, persist, resume, deny and abort',
  { skip: process.env.CLAUDEBASE_NATIVE_TEST !== '1', timeout: 85000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'ClaudeBase 試験 & '))
    const cwd = join(root, 'project')
    const cfg = join(root, 'config')
    await mkdir(cwd)
    await mkdir(cfg)
    const id = randomUUID()
    let hold = false
    let reject = false
    let write: string | undefined
    const calls: string[] = []
    const paths: string[] = []
    const png = await sharp({
      create: { width: 80, height: 48, channels: 3, background: '#912ef0' },
    })
      .png()
      .toBuffer()
    const image = { media_type: 'image/png' as const, data: png.toString('base64') }
    let forwardedImage: unknown
    const server = createServer(async (req, res) => {
      paths.push(req.url?.split('?')[0] || '')
      if (!req.url?.startsWith('/v1/messages')) {
        res.writeHead(404).end()
        return
      }
      let body = ''
      for await (const chunk of req) body += chunk
      const payload = JSON.parse(body)
      if (!payload.stream) {
        res.writeHead(400).end()
        return
      }
      calls.push(JSON.stringify(payload.messages))
      for (const message of payload.messages) {
        if (Array.isArray(message.content))
          for (const block of message.content) if (block.type === 'image') forwardedImage ??= block.source
      }
      if (reject) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            type: 'error',
            error: { type: 'authentication_error', message: 'Authentication denied by local fixture' },
          }),
        )
        return
      }
      if (hold) {
        engine.stop(id)
        return
      }
      respond(res, write)
      write = undefined
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    t.after(async () => {
      server.closeAllConnections()
      server.close()
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    })
    const addr = server.address()
    assert(addr && typeof addr !== 'string')
    for (const key of Object.keys(process.env)) {
      if (/^(ANTHROPIC|CLAUDE|VILAO|AWS|GOOGLE|AZURE)|PROXY$|_TOKEN$|_KEY$|SECRET/i.test(key))
        delete process.env[key]
    }
    Object.assign(process.env, {
      CLAUDE_CONFIG_DIR: cfg,
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + addr.port,
      ANTHROPIC_API_KEY: 'local-fixture',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_MAX_RETRIES: '0',
      DISABLE_AUTOUPDATER: '1',
      DISABLE_TELEMETRY: '1',
      NO_PROXY: '127.0.0.1',
    })

    const { Engine, detect } = await import('../src/engine.js')
    const { getSessionMessages } = await import('@anthropic-ai/claude-agent-sdk')
    const detected = await detect()
    assert(!detected.error, detected.error)
    t.diagnostic('Claude Code ' + detected.version)
    let engine: InstanceType<typeof Engine>
    async function run(prompt: string, resume: boolean, allow: boolean, full = false) {
      const events: RunEvent[] = []
      let finish: () => void
      const ended = new Promise<void>((resolve) => {
        finish = resolve
      })
      engine = new Engine((event) => {
        events.push(event)
        if (event.type === 'approval') {
          engine.approve(
            id,
            event.approval.requestId,
            allow &&
              event.approval.tool === 'Write' &&
              event.approval.input.file_path === join(cwd, 'allowed.txt'),
          )
        }
        if (event.type === 'end') finish()
      })
      const timeout = setTimeout(() => engine.stop(id), 20000)
      try {
        await engine.run({
          cwd,
          id,
          prompt,
          resume,
          model: 'sonnet',
          mode: full ? 'bypassPermissions' : 'manual',
          images: resume ? undefined : [image],
        })
        await ended
        const last = events.at(-1)
        assert(last?.type === 'end')
        assert.equal(
          last.status,
          hold ? 'stopped' : reject ? 'failed' : 'done',
          last.error || 'CLI ended unexpectedly',
        )
        return events
      } finally {
        clearTimeout(timeout)
        await engine.shutdown()
      }
    }
    write = join(cwd, 'allowed.txt')
    const first = await run('fixture-one はじめまして', false, true)
    const report = first.find((e) => e.type === 'end')
    assert(report?.type === 'end' && report.usage?.breakdown?.some((row) => row.kind === 'used'))
    assert(report.usage?.limit && report.usage.context != null)
    t.diagnostic(
      'CLI context ' + report.usage.context + '/' + report.usage.limit + ' · requests ' + paths.join(', '),
    )
    assert.equal(paths.filter((p) => p.startsWith('/v1/messages')).length, 2)
    assert.deepEqual(forwardedImage, { type: 'base64', ...image })
    assert(!JSON.stringify(first).includes(image.data), 'Image bytes must stay out of activity events')
    assert(first.some((e) => e.type === 'approval'))
    assert(first.some((e) => e.type === 'delta'))
    assert(first.some((e) => e.type === 'entry' && e.entry.kind === 'result' && !e.entry.failed))
    assert.equal(await readFile(join(cwd, 'allowed.txt'), 'utf8'), 'Hello 東京')
    assert((await getSessionMessages(id, { dir: cwd })).length >= 3)
    const workspace = await import('../src/workspace.js')
    const restored = await workspace.history(cwd, id, 0)
    const pic = restored.entries.find((e) => e.pictures?.length)?.pictures?.[0]
    assert(pic?.message && pic.index !== undefined, 'image reference in native transcript')
    assert.equal(
      await workspace.picture(cwd, id, pic.message, pic.index),
      'data:image/png;base64,' + image.data,
    )
    assert(!JSON.stringify(restored).includes(image.data))
    t.diagnostic('Native transcript usage ' + JSON.stringify(restored.total))
    write = join(cwd, 'denied.txt')
    const second = await run('fixture-two', true, false)
    assert(second.some((e) => e.type === 'approval'))
    assert(second.some((e) => e.type === 'entry' && e.entry.kind === 'result' && e.entry.failed))
    assert(calls.some((text) => text.includes('fixture-one') && text.includes('fixture-two')))
    await assert.rejects(stat(join(cwd, 'denied.txt')), { code: 'ENOENT' })
    write = join(cwd, 'full-access-fixture.txt')
    const full = await run('fixture full access', true, false, true)
    assert(!full.some((e) => e.type === 'approval'))
    assert.equal(await readFile(join(cwd, 'full-access-fixture.txt'), 'utf8'), 'Hello 東京')
    const context = await run('/context', true, false)
    assert(context.some((e) => e.type === 'entry' && /context/i.test(e.entry.text)))
    assert(context.some((e) => e.type === 'end' && e.usage?.context != null))
    reject = true
    const failed = await run('fixture-bad-auth', true, false)
    assert(failed.some((e) => e.type === 'end' && e.error))
    reject = false
    hold = true
    await run('fixture-three', true, false)
    assert(calls.at(-1)?.includes('fixture-three'))
  },
)
