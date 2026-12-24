import 'electron'
import { cpSync, readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { createPackage } from '@electron/asar'
import { NtExecutable, NtExecutableResource } from 'pe-library'
import { Data, Resource } from 'resedit'
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Build on Windows x64.')
const root = 'release/ClaudeBase-2.0-rc6',
  resources = root + '/resources',
  stage = 'release/stage'
const read = (p) => readFileSync(p, 'utf8')
const pkg = JSON.parse(read('package.json'))
const source = 'node_modules/electron/dist'
const sdk = 'node_modules/@anthropic-ai/claude-agent-sdk'
if (
  resolve('.') !== resolve(import.meta.dirname, '..') ||
  resolve(stage) !== join(resolve('.'), 'release', 'stage')
)
  throw Error('Run from project root.')
if (existsSync(stage)) rmSync(stage, { recursive: true, force: true })
mkdirSync(resources, { recursive: true })
for (const file of readdirSync(source)) {
  if (!['electron.exe', 'resources'].includes(file))
    cpSync(join(source, file), join(root, file), { recursive: true })
}
const exe = NtExecutable.from(readFileSync(source + '/electron.exe'), { ignoreCert: true })
const res = NtExecutableResource.from(exe)
const icons = Data.IconFile.from(readFileSync('dist/icon.ico'))
for (const group of Resource.IconGroupEntry.fromEntries(res.entries))
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    icons.icons.map((i) => i.data),
  )
for (const v of Resource.VersionInfo.fromEntries(res.entries)) {
  v.setFileVersion(2, 0, 0, 6, 1033)
  v.setProductVersion(2, 0, 0, 6, 1033)
  v.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      FileDescription: pkg.description,
      ProductName: 'ClaudeBase',
      OriginalFilename: 'ClaudeBase.exe',
      InternalName: 'ClaudeBase',
      CompanyName: pkg.author,
      LegalCopyright: '© 2026 ClaudeBase contributors',
    },
  )
  v.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
writeFileSync(root + '/ClaudeBase.exe', Buffer.from(exe.generate()))
cpSync('dist', stage + '/dist', { recursive: true })
cpSync(sdk, stage + '/' + sdk, { recursive: true })
cpSync('native/supervisor.exe', resources + '/native/supervisor.exe')
for (const item of [
  'lib',
  'package.json',
  'prebuilds/win32-x64/conpty.node',
  'prebuilds/win32-x64/conpty_console_list.node',
]) {
  cpSync('node_modules/node-pty/' + item, resources + '/native/node-pty/' + item, { recursive: true })
}
writeFileSync(
  stage + '/package.json',
  JSON.stringify({ ...pkg, devDependencies: undefined, scripts: undefined }),
)
await createPackage(stage, resources + '/app.asar')
cpSync('LICENSE', root + '/ClaudeBase-LICENSE.txt')
cpSync('docs/RELEASE-2.0-RC6.md', root + '/README.md')
cpSync('docs', root + '/docs', { recursive: true })
let notices =
  'ClaudeBase includes Electron (see LICENSE and LICENSES.chromium.html), the Anthropic Agent SDK client, and bundled UI libraries. Claude Code is installed separately. Development dependencies are also listed below.\n'
notices +=
  '\nAgyPet Minimal Orb artwork: CC0 1.0. AgyPet reference code: MIT. See docs/RELEASE-2.0-RC4.md and docs/AgyPet-LICENSE.txt.\n'
for (const [path, item] of Object.entries(JSON.parse(read('package-lock.json')).packages)) {
  if (!path || !existsSync(path) || path.includes('claude-agent-sdk-')) continue
  notices += '\n\n' + path.split('node_modules/').pop() + ' ' + item.version + ' · ' + item.license + '\n'
  const license = readdirSync(path).find((n) => /^licen[sc]e(\.(md|txt))?$/i.test(n))
  if (license) notices += read(join(path, license))
}
writeFileSync(root + '/THIRD-PARTY.txt', notices)
if (!process.env.NO_ZIP)
  execFileSync(
    'tar.exe',
    [
      '-a',
      '-cf',
      resolve(root + '-win32-x64.zip'),
      '--exclude=claude-pet',
      '-C',
      'release',
      'ClaudeBase-2.0-rc6',
    ],
    { stdio: 'inherit' },
  )
console.log(resolve(root, 'ClaudeBase.exe'))
