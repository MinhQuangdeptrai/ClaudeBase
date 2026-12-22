import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test(
  'Windows fallback creates real interactive stdin and stdout',
  { skip: process.platform !== 'win32' },
  (t) => {
    const cwd = mkdtempSync(join(tmpdir(), 'cb-terminal-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const stub =
      "require('node:fs').writeFileSync('tty.json',JSON.stringify([process.stdin.isTTY,process.stdout.isTTY,...process.argv.slice(1)]))"
    const args = ['--resume', 'fbfc4f8c-3f2d-4092-b372-45ca8399430f']
    const result = spawnSync(
      join(process.cwd(), 'native', 'supervisor.exe'),
      ['--console', process.execPath, '-e', stub, '--', ...args],
      { cwd, windowsHide: true, timeout: 8000 },
    )
    assert.equal(result.status, 0)
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'tty.json'), 'utf8')), [true, true, ...args])
  },
)
