import { spawnSync } from 'node:child_process'
import { mkdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

if (
  process.platform === 'win32' &&
  (!existsSync('native/supervisor.exe') ||
    statSync('native/supervisor.exe').mtimeMs < statSync('src/supervisor.cs').mtimeMs)
) {
  mkdirSync('native', { recursive: true })
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  const result = spawnSync(
    compiler,
    [
      '/nologo',
      '/target:exe',
      '/optimize+',
      '/platform:x64',
      '/out:' + join('native', 'supervisor.exe'),
      join('src', 'supervisor.cs'),
    ],
    { stdio: 'inherit' },
  )
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
