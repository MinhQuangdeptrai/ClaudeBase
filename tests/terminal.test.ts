import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { TerminalService } from '../src/terminal.js'

const skip = process.platform !== 'win32'
async function eventually(condition: () => boolean | Promise<boolean>, description: string) {
  const expires = Date.now() + 10000
  while (Date.now() < expires) {
    if (await condition()) return
    await wait(80)
  }
  assert.fail(description)
}
function exists(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
async function folder(t: TestContext) {
  const cwd = await mkdtemp(join(tmpdir(), 'ClaudeBase 终端 '))
  const original = process.env.APPDATA
  process.env.APPDATA = cwd // keep this test's PowerShell history in the scratch directory
  t.after(async () => {
    if (original) process.env.APPDATA = original
    else delete process.env.APPDATA
    await rm(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  })
  return cwd
}

test(
  'real ConPTY shell starts in a Unicode workspace, resizes, accepts input and exits',
  { skip },
  async (t) => {
    const cwd = await folder(t)
    let stream = ''
    let exit: number | undefined
    const service = new TerminalService((e) => {
      assert.equal(e.id, id)
      if (e.data) stream += e.data
      if (e.exit !== undefined) exit = e.exit
    })
    t.after(() => service.shutdown())
    assert.throws(() => service.start(cwd, 0, 24))
    assert.throws(() => service.start(cwd, 80, 24, process.execPath))
    const id = service.start(cwd, 100, 24)
    assert.throws(() => service.start(cwd, 80, 24))
    assert.throws(() => service.input(id, 'A'.repeat(140000)))
    assert.throws(() => service.resize(id, Infinity, 30))
    await eventually(() => stream.includes('PS '), 'PowerShell prompt missing')
    service.resize(id, 116, 34)
    service.input(
      id,
      "Write-Output ('Result='+(6*7)); Set-Content -LiteralPath 'size.txt' -Value $Host.UI.RawUI.WindowSize.Width -Encoding ASCII\r",
    )
    await eventually(
      () => stream.includes('Result=42') && stream.match(/PS /g)!.length >= 2,
      'ConPTY command failed',
    )
    await eventually(
      async () => (await readFile(join(cwd, 'size.txt'), 'utf8').catch(() => '')).trim() === '116',
      'Wait for PowerShell to finish saving resized width',
    )
    service.input(id, 'exit 7\r')
    await eventually(() => exit !== undefined, 'PTY never exited')
    assert.equal(exit, 7)
    service.close(id)
  },
)

test('closing the terminal kills both the real shell and its descendant', { skip }, async (t) => {
  const cwd = await folder(t)
  let output = ''
  const service = new TerminalService((e) => (output += e.data || ''))
  t.after(() => service.shutdown())
  const id = service.start(cwd, 120, 30)
  await eventually(() => output.includes('PS '), 'PowerShell prompt missing')
  service.input(
    id,
    "$p=Start-Process -FilePath (Get-Process -Id $PID).Path -ArgumentList '-NoProfile','-Command','Start-Sleep 35' -WindowStyle Hidden -PassThru; Set-Content -LiteralPath 'ids.txt' -Value $PID,$p.Id -Encoding ASCII\r",
  )
  let ids: number[] = []
  await eventually(async () => {
    const lines = await readFile(join(cwd, 'ids.txt'), 'utf8').catch(() => '')
    ids = lines.trim().split(/\s+/).map(Number)
    return ids.length === 2 && ids.every((id) => id > 0 && exists(id))
  }, 'PowerShell did not report its running descendant')
  service.close(id)
  await eventually(() => ids.every((id) => !exists(id)), 'Supervisor left a shell or descendant running')
  service.shutdown()
  assert.throws(() => service.start(cwd, 80, 24))
})

test('an abrupt parent exit disconnects the terminal and releases the job', { skip }, async (t) => {
  const cwd = await folder(t)
  const script = [
    "import {TerminalService} from './src/terminal.ts'",
    'let sent=false',
    "const term=new TerminalService(e=>{if(!sent&&e.data?.includes('PS ')){sent=true;term.input(e.id,\"Set-Content -LiteralPath 'pid.txt' -Value $PID -Encoding ASCII\\r\")}})",
    'term.start(process.env.TERM_TEST_ROOT,100,25)',
    "const fs=await import('node:fs')",
    "setInterval(()=>{try{if(Number(fs.readFileSync(process.env.TERM_TEST_ROOT+'/pid.txt','utf8'))>0)process.exit(0)}catch{}},75)",
  ].join(';')
  await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    env: { ...process.env, TERM_TEST_ROOT: cwd },
    timeout: 15000,
    windowsHide: true,
  })
  const pid = Number(await readFile(join(cwd, 'pid.txt'), 'utf8'))
  assert.ok(pid > 0)
  await eventually(() => !exists(pid), 'Shell outlived the crashed parent application')
})
