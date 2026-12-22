import { _electron as electron } from 'playwright-core'
import { randomInt } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import assert from 'node:assert/strict'
if (process.env.CLAUDEBASE_LIVE_VISION !== '1')
  throw Error('Opt-in live provider test. Uses one Claude Code turn.')
const root = await mkdtemp(join(tmpdir(), 'ClaudeBase-vision-'))
const cwd = join(root, 'Empty'),
  user = join(root, 'UI')
await mkdir(cwd)
await mkdir(user)
await writeFile(
  join(user, 'preferences.json'),
  JSON.stringify({ roots: [cwd], cwd, selected: {}, interrupted: {}, theme: 'dark', model: '' }),
)
const pin = String(randomInt(100000, 1000000))
const image = await sharp(
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="840" height="280"><rect width="100%" height="100%" fill="white"/><text x="420" y="203" font-size="180" font-family="Arial" font-weight="bold" text-anchor="middle" fill="black">' +
      pin +
      '</text></svg>',
  ),
)
  .png()
  .toBuffer()
let app
async function launch() {
  app = await electron.launch({
    executablePath: resolve(process.argv[2]),
    args: ['--user-data-dir=' + user],
    timeout: 30000,
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(35000)
  await page.locator('textarea').waitFor()
  return page
}
try {
  const page = await launch()
  await page.locator('footer').getByText('api.vilao.ai', { exact: true }).first().waitFor()
  await page.evaluate(() =>
    window.base.onEvent((e) => {
      if (e.type === 'init') window.model = e.model
      if (e.type === 'entry' && e.entry.kind === 'tool') window.tool = true
    }),
  )
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: image })
  await page.locator('.thumb img').first().waitFor()
  await page.locator('textarea').fill('Reply with just the six digits in the attached image. No tools.')
  await page.locator('textarea').press('Enter')
  await page.waitForFunction(() => document.querySelector('.usage,.approve,.note.error'), null, {
    timeout: 120000,
  })
  const output = (await page.locator('.prose').allTextContents()).join('').trim()
  const model = await page.evaluate(() => window.model)
  console.log(
    'Vilao',
    model,
    'PNG bytes',
    image.length,
    'digits match',
    output === pin,
    'tool',
    !!(await page.evaluate(() => window.tool)),
  )
  assert.equal(await page.locator('.approve,.note.error').count(), 0)
  assert.equal(output, pin)
  assert(!(await page.evaluate(() => window.tool)))
  await page.locator('.sentPhoto img').waitFor()
  await app.close()
  const second = await launch()
  await second.locator('.sentPhoto img').waitFor()
  await second.locator('.sentPhoto').click()
  await second.locator('img.preview').waitFor()
  assert.equal(await second.locator('img.preview').evaluate((img) => img.naturalWidth), 840)
  await second.keyboard.press('Escape')
  await second.locator('.prose').getByText(pin).waitFor()
  await second.screenshot({ path: '.test/vision.png' })
  console.log('PASS pixels only', pin, 'and native session preview after app restart')
} finally {
  await app?.close().catch(() => {})
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
}
