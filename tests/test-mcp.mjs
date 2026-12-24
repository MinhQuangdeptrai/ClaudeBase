import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import sharp from 'sharp'

import { dirname } from 'node:path'

const EXPECTED_TOOLS = [
  'cb_test_launch',
  'cb_test_close',
  'cb_test_status',
  'cb_test_inspect_ui',
  'cb_test_snapshot_text',
  'cb_test_screenshot',
  'cb_test_click',
  'cb_test_type',
  'cb_test_press_key',
  'cb_test_send_prompt',
  'cb_test_wait',
  'cb_test_get_logs',
  'cb_test_get_bugs',
  'cb_live_health',
  'cb_live_inspect_ui',
  'cb_live_snapshot_text',
  'cb_live_screenshot',
  'cb_live_click',
  'cb_live_type',
  'cb_live_press_key',
  'cb_live_send_prompt',
  'cb_live_get_logs',
  'cb_live_get_bugs',
]

function parseText(res) {
  const txt = res.content?.find((c) => c.type === 'text')?.text
  assert.ok(txt, 'Expected text content in MCP response')
  return JSON.parse(txt)
}

function isPidAlive(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['scripts/test-mcp.mjs'],
})
const client = new Client({ name: 'cb-test-runner', version: '1.0.0' })

let sessionId = null
let pid = null
try {
  await client.connect(transport)

  // 1. Discover all 13 tools
  const { tools } = await client.listTools()
  const names = tools.map((t) => t.name)
  for (const expected of EXPECTED_TOOLS) {
    assert.ok(names.includes(expected), `Missing tool: ${expected}`)
  }
  console.log(`PASS discovery (${names.length} tools)`)

  // 2. Launch hidden isolated ClaudeBase instance
  const launch = parseText(
    await client.callTool({
      name: 'cb_test_launch',
      arguments: {
        apiMode: 'isolated',
        showWindow: false,
      },
    }),
  )
  assert.equal(launch.error, undefined, launch.error)
  assert.equal(launch.windowVisible, false, `Expected hidden window (windowVisible=false), got ${launch.windowVisible}`)
  sessionId = launch.sessionId
  pid = launch.pid
  console.log(`PASS launch headless (sessionId=${sessionId}, pid=${pid}, windowVisible=${launch.windowVisible})`)

  // 3. Inspect UI elements & coordinates
  const ui = parseText(
    await client.callTool({
      name: 'cb_test_inspect_ui',
      arguments: { sessionId, limit: 150 },
    }),
  )
  assert.ok(ui.items.length > 5, `Expected >5 interactive elements, got ${ui.items.length}`)
  const hasValidRect = ui.items.every(
    (it) => it.ref && it.rect && it.rect.width > 0 && it.rect.height > 0 && Number.isFinite(it.rect.cx) && Number.isFinite(it.rect.cy),
  )
  assert.ok(hasValidRect, 'Expected every inspected item to have a valid bounding box')
  console.log(`PASS inspect_ui (${ui.items.length} elements, overflow=${ui.layout.horizontalOverflow})`)

  // 4. Offscreen annotated screenshot (verify real non-blank JPEG rendered!)
  const shot = await client.callTool({
    name: 'cb_test_screenshot',
    arguments: { sessionId, annotate: true },
  })
  const imgBlock = shot.content?.find((c) => c.type === 'image')
  assert.ok(imgBlock, 'Expected image content block from cb_test_screenshot')
  assert.equal(imgBlock.mimeType, 'image/jpeg')
  const buf = Buffer.from(imgBlock.data, 'base64')
  assert.ok(buf.length > 2000, `Screenshot unexpectedly tiny (${buf.length} bytes)`)
  const { data: raw, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  // Compute basic luminance std-dev to prove it is NOT a solid black/blank frame
  let sum = 0, sumSq = 0
  const pixels = info.width * info.height
  for (let i = 0; i < raw.length; i += info.channels) {
    const lum = 0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2]
    sum += lum
    sumSq += lum * lum
  }
  const mean = sum / pixels
  const stdDev = Math.sqrt(Math.max(0, sumSq / pixels - mean * mean))
  assert.ok(stdDev > 5, `Screenshot looks blank/uniform (mean=${mean.toFixed(1)}, stdDev=${stdDev.toFixed(1)})`)
  console.log(`PASS offscreen annotated screenshot (${info.width}x${info.height}, ${buf.length} bytes, mean=${mean.toFixed(1)}, stdDev=${stdDev.toFixed(1)})`)

  // 5. Type into Prompt composer
  await client.callTool({
    name: 'cb_test_type',
    arguments: { sessionId, label: 'Prompt', text: 'Headless MCP test draft', clear: true },
  })
  const snap1 = parseText(await client.callTool({ name: 'cb_test_snapshot_text', arguments: { sessionId } }))
  assert.equal(snap1.composerValue, 'Headless MCP test draft')
  console.log('PASS type + snapshot_text')

  // 6. Click to open Files panel & verify fixture file appears
  await client.callTool({
    name: 'cb_test_click',
    arguments: { sessionId, selector: '[title="Open in panel"]' },
  })
  await client.callTool({
    name: 'cb_test_click',
    arguments: { sessionId, selector: '.panelmenu button:has-text("Files")' },
  })
  await client.callTool({
    name: 'cb_test_wait',
    arguments: { sessionId, text: 'hello.txt', timeoutMs: 6000 },
  })
  console.log('PASS click open Files panel (hello.txt visible)')

  // 7. Open Review panel & verify git changes appear
  await client.callTool({
    name: 'cb_test_click',
    arguments: { sessionId, selector: '[title="Open in panel"]' },
  })
  await client.callTool({
    name: 'cb_test_click',
    arguments: { sessionId, selector: '.panelmenu button:has-text("Review")' },
  })
  await client.callTool({
    name: 'cb_test_wait',
    arguments: { sessionId, text: 'notes.md', timeoutMs: 6000 },
  })
  console.log('PASS click open Review panel (notes.md visible)')

  // 8. Logs & automated bugs check
  const logs = parseText(await client.callTool({ name: 'cb_test_get_logs', arguments: { sessionId, limit: 20 } }))
  assert.ok(logs.health, 'Expected live diagnostics health from named pipe')
  assert.ok(Array.isArray(logs.telemetry), 'Expected telemetry array')
  console.log(`PASS get_logs (telemetry=${logs.telemetry.length}, version=${logs.health.version})`)

  const bugs = parseText(await client.callTool({ name: 'cb_test_get_bugs', arguments: { sessionId } }))
  assert.equal(typeof bugs.total, 'number')
  console.log(`PASS get_bugs (total=${bugs.total}, high=${bugs.bySeverity.high}, medium=${bugs.bySeverity.medium}, low=${bugs.bySeverity.low})`)

  // 9. Status check
  const status = parseText(await client.callTool({ name: 'cb_test_status', arguments: { sessionId } }))
  assert.equal(status.count, 1)
  console.log('PASS status')

  // 10. Verify closed-<details> children are filtered out of bugs/inspect_ui
  const closedDetailsBugs = bugs.findings.filter((f) => /runtimePicker > div|providerDetails/.test(f.message || ''))
  assert.equal(closedDetailsBugs.length, 0, `Unexpected closed-<details> findings: ${JSON.stringify(closedDetailsBugs)}`)
  console.log('PASS closed-<details> filtering')

  // 11. Full cb_live_* named-pipe verification (NO Playwright control used)
  const profileDir = dirname(launch.diagnosticsDir)
  const liveHealth = parseText(await client.callTool({ name: 'cb_live_health', arguments: { profileDir } }))
  assert.equal(liveHealth.status, 'live')
  console.log(`PASS cb_live_health (version=${liveHealth.state.version})`)

  const liveUi = parseText(await client.callTool({ name: 'cb_live_inspect_ui', arguments: { profileDir, limit: 150 } }))
  assert.ok(liveUi.items.length > 5, `Expected >5 live UI items, got ${liveUi.items.length}`)
  const hasClosedLive = liveUi.items.some((i) => /runtimePicker > div|providerDetails/.test(i.selector || ''))
  assert.equal(hasClosedLive, false, 'cb_live_inspect_ui leaked closed-<details> children')
  console.log(`PASS cb_live_inspect_ui (${liveUi.items.length} elements)`)

  const liveShot = await client.callTool({ name: 'cb_live_screenshot', arguments: { profileDir, annotate: true } })
  const liveImg = liveShot.content?.find((c) => c.type === 'image')
  assert.ok(liveImg, 'Expected image block from cb_live_screenshot')
  const liveBuf = Buffer.from(liveImg.data, 'base64')
  const { data: liveRaw, info: liveInfo } = await sharp(liveBuf).raw().toBuffer({ resolveWithObject: true })
  let lSum = 0, lSumSq = 0
  const lPx = liveInfo.width * liveInfo.height
  for (let i = 0; i < liveRaw.length; i += liveInfo.channels) {
    const lum = 0.299 * liveRaw[i] + 0.587 * liveRaw[i + 1] + 0.114 * liveRaw[i + 2]
    lSum += lum
    lSumSq += lum * lum
  }
  const lMean = lSum / lPx
  const lStd = Math.sqrt(Math.max(0, lSumSq / lPx - lMean * lMean))
  assert.ok(lStd > 5, `cb_live_screenshot looks blank (mean=${lMean.toFixed(1)}, stdDev=${lStd.toFixed(1)})`)
  console.log(`PASS cb_live_screenshot (${liveInfo.width}x${liveInfo.height}, ${liveBuf.length} bytes, stdDev=${lStd.toFixed(1)})`)

  await client.callTool({ name: 'cb_live_type', arguments: { profileDir, label: 'Prompt', text: 'Live pipe draft OK', clear: true } })
  const liveSnap = parseText(await client.callTool({ name: 'cb_live_snapshot_text', arguments: { profileDir } }))
  assert.equal(liveSnap.composerValue, 'Live pipe draft OK')
  console.log('PASS cb_live_type + cb_live_snapshot_text')

  await client.callTool({ name: 'cb_live_click', arguments: { profileDir, selector: '[title="Open in panel"]' } })
  await new Promise((r) => setTimeout(r, 200))
  await client.callTool({ name: 'cb_live_click', arguments: { profileDir, text: 'Files' } })
  const liveLogs = parseText(await client.callTool({ name: 'cb_live_get_logs', arguments: { profileDir, limit: 10 } }))
  assert.ok(liveLogs.health && Array.isArray(liveLogs.consoleLogs) && Array.isArray(liveLogs.telemetry))
  const liveBugs = parseText(await client.callTool({ name: 'cb_live_get_bugs', arguments: { profileDir } }))
  assert.equal(typeof liveBugs.total, 'number')
  console.log(`PASS cb_live_click + cb_live_get_logs + cb_live_get_bugs (bugs=${liveBugs.total})`)

  // 12. Close & verify Electron process exited cleanly
  const closeRes = parseText(await client.callTool({ name: 'cb_test_close', arguments: { sessionId } }))
  assert.deepEqual(closeRes.closed, [sessionId])
  sessionId = null
  await new Promise((r) => setTimeout(r, 500))
  assert.equal(isPidAlive(pid), false, `Expected Electron pid ${pid} to be exited after cb_test_close`)
  console.log(`PASS close (pid=${pid} terminated cleanly)`)
} finally {
  if (sessionId) {
    await client.callTool({ name: 'cb_test_close', arguments: { sessionId } }).catch(() => {})
  }
  await client.close().catch(() => {})
}
