import { Continuity, type ContextOptions } from './continuity'
import { beforeOpen, restore } from './storage'
import { ProviderUsage } from './provider-usage'
import { exportUsage, type UsageFilter } from './usage'
import { safe } from './redact'
import { Vault } from './vault'
let vault: Vault
let book: Continuity
import { startLog, trace } from './telemetry'
import { AgyTurn, agyInfo, agyTerminalArgs, locateAgy, validAgyPermission, validId, type AgyRow } from './agy'
import { serveDiagnostics } from './diagnostic-pipe'
import { createLiveControl, redactSensitive, type LiveConsoleEntry } from './live-control'
import { freemem } from 'node:os'
import { doctor, installation, latest, newer, updateNative, liveSessions } from './maintenance'
import { clipboard, shell, app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme } from 'electron'
import { join, relative, dirname, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, renameSync, realpathSync, statSync } from 'node:fs'
import { copyFile, readdir, readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import {
  listSessions,
  getSessionInfo,
  deleteSession as deleteNativeSession,
} from '@anthropic-ai/claude-agent-sdk'
import { Engine, detect, inspectModels } from './engine'
import { Images } from './images'
import { catalog, gateway } from './catalog'
import { watchProject, fileIds, projectPaths, describe, listFiles, previewFile } from './files'
import { TerminalService } from './terminal'
import { PreviewBrowser, validate } from './browser'
import { pet } from './pet-source'
import * as review from './observations'
import * as ws from './workspace'
import type { API, Prefs } from './api'
import type { RunEvent } from './shared'
const home = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
const page = join(import.meta.dirname, 'index.html')
let win: BrowserWindow
const headless = process.env.CLAUDEBASE_HEADLESS === '1' || process.argv.includes('--headless')
const windowActive = () => !win?.isDestroyed() && (headless || (win.isVisible() && !win.isMinimized()))
let browser: PreviewBrowser
let panelGrant: { id: string; key: string } | undefined
const openings = new Map<string, (ok: boolean) => void>()
function panelControl(
  cwd: string,
  id: string,
  full: boolean,
): import('./panel-tools').PanelControl | undefined {
  const grant = panelGrant
  if (!grant || grant.id !== id) return
  let working = false
  const current = () =>
    check(
      panelGrant === grant &&
        busy.get(cwd) === id &&
        prefs.cwd === cwd &&
        prefs.selected[cwd] === id &&
        !win.isDestroyed(),
      'Panel control unavailable. Return to this chat and check access.',
    )
  return async (input) => {
    current()
    check(!working, 'Use panel tools one at a time.')
    working = true
    try {
      const command = 'panel' in input ? input : { panel: 'Browser' as const }
      if ('path' in command && command.path) command.path = projectPaths([command.path])[0]
      const token = randomUUID()
      const shown = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          openings.delete(token)
          resolve(false)
        }, 4000)
        openings.set(token, (ok) => {
          clearTimeout(timer)
          openings.delete(token)
          resolve(ok)
        })
        win.webContents.send('event', { id, type: 'panel', token, command } satisfies RunEvent)
      })
      current()
      check(shown, 'Could not open the panel. Check active chat, modal dialogs or an existing draft.')
      if ('panel' in input) return { opened: input.panel }
      return await browser.control(input, grant.key, current, full)
    } finally {
      working = false
    }
  }
}
let updating = false
let lastUpdate = ''
let availableVersion = ''
const nativeOwners = new Map<string, string>()
const nativeIds = new Map<string, string>()
const agyTerminals = new Map<string, string>()
let probing = 0
const ptys = new TerminalService((e) => {
  if (e.exit !== undefined) {
    const agyId = agyTerminals.get(e.id)
    if (agyId) {
      trace('cli', e.exit === 0 ? 'exit' : 'failure', {
        runtime: 'agy',
        sessionId: agyId,
        taskId: e.id,
        correlationId: e.id,
        exitCode: e.exit,
      })
      agyTerminals.delete(e.id)
    }
    const path = nativeOwners.get(e.id)
    const sessionId = nativeIds.get(e.id)
    if (sessionId)
      trace('cli', e.exit === 0 || quitting ? 'exit' : 'failure', {
        sessionId,
        correlationId: e.id,
        exitCode: e.exit,
      })
    if (path) terminals.delete(path)
    nativeOwners.delete(e.id)
    nativeIds.delete(e.id)
  }
  if (!win.isDestroyed()) win.webContents.send('terminal', e)
})
let quitting = false
let images: Images | undefined
const prefsFile = join(app.getPath('userData'), 'preferences.json')
// Keep only a one-way identifier of replies for which the CLI acknowledged
// the Ultracode flag. No second transcript or attachment store.
const modesFile = join(app.getPath('userData'), 'ultra-replies.json')
const ultraReplies = new Set<string>()
try {
  const rows = JSON.parse(readFileSync(modesFile, 'utf8'))
  if (Array.isArray(rows))
    for (const key of rows) if (typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)) ultraReplies.add(key)
} catch {}
const replyKey = (id: string, message: string) =>
  createHash('sha256')
    .update(id + '\0' + message)
    .digest('hex')
let modeChanged = false
const prefs: Prefs = { roots: [], cwd: '', selected: {}, theme: 'deep', model: '', interrupted: {} }
try {
  const p = JSON.parse(readFileSync(prefsFile, 'utf8'))
  if (
    Array.isArray(p.roots) &&
    p.roots.every((x: unknown) => typeof x === 'string') &&
    p.selected &&
    p.interrupted &&
    ['deep', 'dark', 'light', 'system'].includes(p.theme)
  )
    Object.assign(prefs, p)
} catch {}
function save() {
  writeFileSync(prefsFile + '.tmp', JSON.stringify(prefs), 'utf8')
  renameSync(prefsFile + '.tmp', prefsFile)
}
function check(ok: unknown, message = 'Invalid request'): asserts ok {
  if (!ok) throw Error(message)
}
function contextOptions(options?: ContextOptions) {
  if (options === undefined) return
  check(options && typeof options === 'object')
  check(options.skipMemory === undefined || typeof options.skipMemory === 'boolean')
  check(
    options.omit === undefined ||
      (Array.isArray(options.omit) && options.omit.length <= 32 && options.omit.every(validId)),
  )
  check(
    options.budget === undefined ||
      (Number.isInteger(options.budget) && options.budget >= 1000 && options.budget <= 48000),
  )
  return options
}
function usageFilter(filter: UsageFilter) {
  check(Number.isFinite(filter.from) && Number.isFinite(filter.to) && filter.from < filter.to)
  check(filter.before === undefined || Number.isSafeInteger(filter.before))
  if (filter.scope) {
    root(filter.scope.cwd)
    uuid(filter.scope.id)
  }
  return filter
}
function root(path: string) {
  check(prefs.roots.includes(path), 'Open this project first.')
  check(realpathSync(path) === path && statSync(path).isDirectory(), 'Folder changed. Open it again.')
  return path
}
function text(value: string, max = 512) {
  check(typeof value === 'string' && value.length <= max && !value.includes('\0'))
  return value
}
function uuid(id: string) {
  check(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(text(id)))
  return id
}
function model(name: string) {
  check(/^[\w.:/\[\]-]{0,180}$/.test(text(name)) && !name.startsWith('-'), 'Invalid model ID.')
  return name
}
const busy = new Map<string, string>()
const readers = new Map<string, string>()
const terminals = new Set<string>()
const starting = new Set<string>()
const cancelled = new Set<string>()
async function session(cwd: string, id: string) {
  const native = await getSessionInfo(id, { dir: cwd })
  check(!native?.cwd || relative(cwd, native.cwd) === '', 'This session belongs to a different folder.')
  return native
}
async function available(cwd: string, id: string, independent = false) {
  check(
    ![...nativeIds.values()].includes(id) &&
      !readers.has(id) &&
      (independent || (!busy.has(cwd) && !terminals.has(cwd))) &&
      ![...busy.values()].includes(id),
    'A turn or console is active here. Stop it or switch projects.',
  )
  if (!id) return
  check(
    !(await liveSessions(home)).includes(id),
    'This session is open in another Claude process. Close it first.',
  )
}
const state = new Map<string, { time: number; status: string; waiting: Set<string> }>()
const tasks = new Map<string, string>()
const queued = new Map<string, string>()
function event(e: RunEvent) {
  try {
    book.claude(e)
  } catch (error) {
    trace('session', 'failed', { sessionId: e.id, error })
    if (!win.isDestroyed())
      win.webContents.send('event', {
        id: e.id,
        type: 'entry',
        entry: { kind: 'error', text: 'Could not save local conversation. Check disk and native history.' },
      })
  }

  const taskId = tasks.get(e.id)
  if (['init', 'approval', 'resolved', 'waiting', 'end'].includes(e.type)) {
    trace('session', e.type === 'end' ? e.status : e.type, { sessionId: e.id, taskId })
    if (e.type === 'end') tasks.delete(e.id)
  }
  if (e.type !== 'review') {
    const entry = state.get(e.id) || { status: 'running', time: Date.now(), waiting: new Set<string>() }
    entry.time = Date.now()
    if (e.type === 'approval') entry.waiting.add(e.approval.requestId)
    if (e.type === 'resolved') entry.waiting.delete(e.requestId)
    if (e.type === 'waiting') {
      if (e.value) entry.waiting.add('cli')
      else entry.waiting.delete('cli')
    }
    if (e.type === 'end') {
      entry.status = e.status
      entry.waiting.clear()
    }
    state.set(e.id, entry)
  }

  if (e.type === 'init' || e.type === 'approval' || e.type === 'entry') review.initialized(e.id)
  if (e.type === 'entry' && e.entry.ultra && e.entry.messageId) {
    ultraReplies.add(replyKey(e.id, e.entry.messageId))
    modeChanged = true
  }
  if (e.type === 'end') {
    if (!readers.delete(e.id)) void review.finish(e.id, (value) => event({ id: e.id, type: 'review', value }))
    if (modeChanged)
      try {
        writeFileSync(modesFile, JSON.stringify([...ultraReplies]))
        modeChanged = false
      } catch {}
    for (const [cwd, id] of busy)
      if (id === e.id) {
        busy.delete(cwd)
        // A pre-launch cancellation owns a reservation but has not written
        // a recovery marker. Keep the last interrupted turn, even on retry.
        if (!taskId || prefs.interrupted[cwd] !== id) continue
        delete prefs.interrupted[cwd]
        try {
          save()
        } catch {}
      }
  }
  if (!win.isDestroyed()) win.webContents.send('event', e)
}
const engine = new Engine(event, undefined, undefined, async (id, input) => {
  const output: { project: string; title: string; status: string; snippet?: string }[] = []
  const paths = prefs.roots.filter(
    (r) => !input.project || basename(r).toLowerCase() === input.project.toLowerCase(),
  )
  const limit = 12
  for (const path of paths) {
    if (!readers.has(id)) throw Error('Expired')
    const rows = await ws.sessions(root(path), input.query)
    root(path)
    for (const row of rows) {
      if (id === row.id) continue
      const item = state.get(row.id)
      const status = [...nativeIds.values()].includes(row.id)
        ? 'native'
        : item?.waiting.size
          ? 'waiting'
          : item?.status === 'running' && Date.now() - item.time > 180000
            ? 'possibly stalled'
            : item?.status || 'idle'
      if (input.status && status !== input.status) continue
      output.push({
        project: basename(path),
        title: row.title,
        status,
        snippet: input.query ? row.snippet?.slice(0, 220) : undefined,
      })
      if (output.length === limit) return output
    }
  }
  return output
})
function editor(file: string) {
  const paths = [
    join(process.env.LOCALAPPDATA!, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    join(process.env.ProgramFiles!, 'Microsoft VS Code', 'Code.exe'),
    join(process.env.SystemRoot!, 'System32', 'notepad.exe'),
  ]
  const exe = paths.find((x) => existsSync(x))
  check(exe, 'No editor found.')
  return launch(exe, [file], homedir())
}
function launch(exe: string, args: string[], cwd: string, done?: () => void) {
  return new Promise<void>((accept, reject) => {
    const child = spawn(exe, args, {
      cwd,
      detached: true,
      stdio: 'ignore',
      windowsHide: !!done,
      shell: false,
    })
    child.once('spawn', () => {
      child.unref()
      if (!done) accept()
    })
    child.once('error', reject)
    child.once('exit', (code) => {
      done?.()
      if (code === 125) reject(Error('Windows could not start Claude Code. Check your CLI installation.'))
      else accept()
    })
  })
}
function theme() {
  nativeTheme.themeSource = prefs.theme === 'deep' ? 'dark' : prefs.theme
  const dark = nativeTheme.shouldUseDarkColors
  win?.setTitleBarOverlay({
    color: prefs.theme === 'deep' ? '#101113' : dark ? '#18191c' : '#fafafa',
    symbolColor: dark ? '#eeeef0' : '#202024',
    height: 46,
  })
}
let disposeFiles: (() => void) | undefined
const agyTurns = new Map<string, { execution: string; turn: AgyTurn }>()
function agyOwner(id: string, execution: string) {
  const entry = agyTurns.get(uuid(id))
  check(entry && entry.execution === uuid(execution), 'Expired Antigravity execution.')
  return entry.turn
}
function agyFree(cwd: string) {
  check(
    !quitting && !updating && !busy.has(cwd) && !terminals.has(cwd),
    'Workspace busy. Finish the active turn or use another project.',
  )
}
async function importExisting(cwd: string, id: string) {
  const item = await session(cwd, id)
  if (!item) return
  const page = await ws.history(cwd, id, 0)
  while (page.more) {
    const older = await ws.history(cwd, id, page.next)
    page.entries.unshift(...older.entries)
    page.next = older.next
    page.more = older.more
  }
  book.importNative(cwd, id, page, item.customTitle || item.summary || item.firstPrompt || 'Session')
}
const providerUsage = new ProviderUsage()
const api: Omit<API, 'onVisible' | 'onFiles' | 'onEvent' | 'onTerminal' | 'onBrowser' | 'onAgy'> = {
  async providerStatus(cwd, runtime, force = false, minutes = 5) {
    if (cwd) root(cwd)
    check(runtime === 'claude' || runtime === 'agy')
    check(typeof force === 'boolean' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 60)
    return providerUsage.read(cwd, runtime, prefs.agyPath || '', force, minutes)
  },
  async usage(filter) {
    return book.ledger.read(usageFilter(filter))
  },
  async usagePrice(price) {
    book.ledger.price(price)
  },
  async usageExport(filter, format) {
    check(format === 'csv' || format === 'json')
    const data = exportUsage(book.ledger.read(usageFilter(filter), true).rows, format)
    const selected = await dialog.showSaveDialog(win, {
      defaultPath: 'ClaudeBase-usage.' + format,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    })
    if (selected.canceled || !selected.filePath) return false
    await import('node:fs/promises').then((fs) => fs.writeFile(selected.filePath!, data, 'utf8'))
    return true
  },
  async contextPreview(cwd, id, draft) {
    root(cwd)
    uuid(id)
    text(draft.prompt, 200000)
    check(draft.runtime === 'claude' || draft.runtime === 'agy')
    check(Array.isArray(draft.images) && draft.images.length <= 16)
    draft.images.forEach((name) => text(name, 1000))
    contextOptions(draft.options)
    const link = book.find(cwd, id)
    if (!link?.time && !busy.has(cwd) && !terminals.has(cwd)) await importExisting(cwd, id)
    const git = await review.overview(cwd).catch(() => undefined)
    const saved = book.find(cwd, id)
    return book.preview(cwd, id, draft, git, draft.runtime === 'agy' ? !!saved?.acp : !!saved?.claude)
  },
  async contextSize(cwd, id) {
    const link = book.find(root(cwd), uuid(id))
    const latest =
      link &&
      book.db
        .prepare(
          "select length(context) as chars from turns where uid=? and context<>'' order by seq desc limit 1",
        )
        .get(link.uid)
    return { chars: Number(latest?.chars || 0), share: book.memory.options(cwd).share }
  },
  async memory(cwd, id, command) {
    const snapshot = book.inspect(root(cwd), uuid(id), command)
    if (command.action === 'delete') vault.removeDeleted()
    return snapshot
  },
  async vault(cwd, cmd, conversation) {
    root(cwd)
    if (cmd.action === 'choose') {
      const res = await dialog.showOpenDialog(win, {
        title: 'Select vault · writes under ClaudeBase only',
        properties: ['openDirectory', 'createDirectory'],
      })
      if (!res.canceled && res.filePaths.length) vault.choose(root(cwd), res.filePaths[0])
    } else if (cmd.action === 'dedicated') vault.choose(cwd, app.getPath('userData'))
    else if (cmd.action === 'sync') vault.sync(cwd)
    else if (cmd.action === 'set') vault.set(cwd, cmd.scopes, cmd.auto)
    else if (cmd.action === 'disable') book.db.prepare('delete from vault where cwd=?').run(cwd)
    else if (cmd.action === 'resolve') {
      const link = book.find(cwd, uuid(conversation!))
      check(link, 'Conversation missing.')
      vault.resolve(cwd, link.uid, cmd)
    }
    vault.watchChanges(cwd)
    return vault.get(cwd)
  },
  async link(cwd, id, runtime) {
    root(cwd)
    uuid(id)
    check(runtime === 'claude' || runtime === 'agy')
    await available(cwd, id)
    agyFree(cwd)
    return book.switch(cwd, id, runtime)
  },
  async agyInfo(action) {
    check(['choose', 'reset', 'check', 'models'].includes(action))
    let path = prefs.agyPath || ''
    if (action === 'choose') {
      const choice = await dialog.showOpenDialog(win, {
        title: 'Choose trusted agy.exe',
        properties: ['openFile'],
        filters: [{ name: 'Antigravity', extensions: ['exe'] }],
      })
      if (!choice.canceled) path = choice.filePaths[0]
    }
    if (action === 'reset') path = ''
    const result = await agyInfo(path, action === 'models')
    if (action === 'choose' || action === 'reset') {
      prefs.agyPath = path
      save()
    }
    return result
  },
  async agyStop(id, execution) {
    agyOwner(id, execution).cancel()
  },
  async agyApprove(id, execution, key, allow) {
    check(typeof allow === 'boolean')
    agyOwner(id, execution).approve(uuid(key), allow)
  },
  async agyRun(request) {
    check(
      request &&
        Object.keys(request).every((key) =>
          [
            'id',
            'execution',
            'cwd',
            'prompt',
            'model',
            'effort',
            'configure',
            'imageIds',
            'link',
            'adopt',
            'contextOptions',
            'swarm',
            'permissionMode',
          ].includes(key),
        ),
      'Invalid Antigravity request.',
    )
    const { id, execution, cwd, prompt, imageIds } = request
    uuid(id)
    uuid(execution)
    contextOptions(request.contextOptions)
    root(cwd)
    agyFree(cwd)
    check(!agyTurns.has(id) && ![...agyTerminals.values()].includes(id), 'Antigravity session busy.')
    if (prompt !== undefined) check(text(prompt, 200000).trim())
    check(
      request.swarm === undefined || (request.swarm === true && prompt && request.link),
      'Swarm requires an explicit task in an Antigravity conversation.',
    )
    if (prompt) check(!/^\s*\/swarm(?=\s|$)/i.test(prompt), 'Use the Swarm control or open the native board.')
    if (request.model !== undefined) model(request.model)
    if (request.effort !== undefined) model(request.effort)
    check(request.configure === undefined || request.configure === true)
    check(
      request.permissionMode === undefined ||
        (request.configure === true &&
          request.link &&
          !request.adopt &&
          !prompt &&
          validAgyPermission(request.permissionMode)),
      'Change Antigravity permissions separately from sending a task.',
    )
    if (imageIds !== undefined)
      check(prompt && Array.isArray(imageIds) && imageIds.length <= 5 && imageIds.every(validId))
    const link = request.link ? book.find(cwd, uuid(request.link)) : undefined
    if (request.link) {
      check(link && link.agy === id && link.runtime === 'agy', 'Different runtime selected.')
      await available(cwd, request.link)
      agyFree(cwd)
    }
    const path = locateAgy(prefs.agyPath)
    const rows = (prefs.agy ??= [])
    let row = rows.find((x) => x.id === id)
    check(!row || (row.cwd === cwd && row.link === request.link), 'Wrong Antigravity workspace.')
    if (link?.acp && row) check(row.native === link.acp, 'Antigravity native association changed.')
    if (!row) {
      check(prompt || request.configure, 'Antigravity session missing.')
      row = { id, cwd, state: 'running', link: link?.id, native: link?.acp || undefined }
      rows.unshift(row)
    }
    check(prompt || request.configure || validId(row.native), 'No saved Antigravity conversation.')
    const legacy: import('./shared').Entry[] = []
    if (request.adopt) {
      check(!request.link && !request.configure && !prompt && row.native && !row.link)
      check(!book.find(cwd, uuid(request.adopt)) && !(await session(cwd, request.adopt)))
      agyFree(cwd)
    }
    const previous = row.state
    const turn = new AgyTurn()
    const fields = { runtime: 'agy', sessionId: id, taskId: execution, correlationId: execution }
    busy.set(cwd, 'agy:' + id)
    agyTurns.set(id, { turn, execution })
    trace('session', 'start', fields)
    try {
      if (prompt) {
        row.state = 'running'
        save()
      }
      const blocks = imageIds?.length ? images?.take(link?.id || id, imageIds) : []
      check(blocks, 'Cannot read Antigravity images.')
      if (link && prompt) {
        if (!link.time) await importExisting(cwd, link.id)
        const git = await review.overview(cwd).catch(() => undefined)
        if (turn.cancelled) {
          row.state = 'stopped'
          return row
        }
        request.prompt = book.start(
          cwd,
          link.id,
          'agy',
          prompt,
          request.model || '',
          {},
          blocks.length,
          git,
          false,
          request.contextOptions,
          { provider: 'agy', ...(request.swarm && { swarmRequested: true }) },
          !!row.native,
        )
        prefs.selected[cwd] = link.id
        save()
      }
      if (!link && prompt) book.observe(cwd, id, 'agy', request.model || '', 'agy')
      const started = performance.now()
      await turn.run(
        path,
        request,
        row,
        () => {
          if (row) book.bind(row)
          save()
        },
        (e) => {
          if (request.adopt) {
            const last = legacy.at(-1)
            if (e.type === 'assistant' && last?.kind === 'assistant') last.text += e.text
            else if (e.type === 'assistant' || e.type === 'user') legacy.push({ kind: e.type, text: e.text })
            else if (e.type === 'tool')
              legacy.push({ kind: 'tool', tool: 'Antigravity', toolId: e.key, text: e.text })
          }
          if (prompt) book.agy(link?.id || id, e)
          if (!win.isDestroyed()) win.webContents.send('agy', e)
        },
        blocks,
      )
      row.state = turn.cancelled ? 'stopped' : prompt ? 'done' : previous === 'running' ? 'done' : previous
      if (request.adopt) {
        check(
          !turn.cancelled && legacy.some((e) => e.kind === 'user'),
          'Antigravity did not expose the original messages. Continue in its native view.',
        )
        book.adopt(cwd, request.adopt, row, legacy)
        row.link = request.adopt
      }
      if (prompt)
        book.finish(link?.id || id, turn.cancelled ? 'stopped' : 'done', {
          duration: Math.round(performance.now() - started),
        })
      trace('session', turn.cancelled ? 'stopped' : prompt ? 'done' : 'loaded', fields)
      return row
    } catch (e) {
      row.state = turn.cancelled ? 'stopped' : 'failed'
      if (prompt) book.finish(link?.id || id, row.state, undefined, safe(String(e)))
      trace('session', row.state, fields)
      if (turn.cancelled) return row
      throw e
    } finally {
      busy.delete(cwd)
      agyTurns.delete(id)
      if (!row.native) rows.splice(rows.indexOf(row), 1)
      save()
    }
  },
  catalog: (cwd, effort) =>
    catalog(
      cwd ? root(cwd) : '',
      effort === true && cwd && !busy.has(cwd) && !terminals.has(cwd) && !updating
        ? async (path) => {
            check(!updating)
            probing++
            try {
              return await inspectModels(path)
            } finally {
              probing--
            }
          }
        : undefined,
    ),
  watchFiles: async (cwd) => {
    disposeFiles?.()
    disposeFiles = cwd
      ? watchProject(root(cwd), (e) => {
          if (!win.isDestroyed()) win.webContents.send('files', e)
        })
      : undefined
  },
  fileIds: (cwd, paths) => fileIds(root(cwd), projectPaths(paths)),
  listFiles: (cwd, path) => listFiles(root(cwd), text(path, 32768)),
  previewFile: (cwd, path) => previewFile(root(cwd), text(path, 32768)),
  async telemetry(action, id) {
    if (action === 'error' || action === 'rejection') {
      trace('renderer', action)
      return
    }
    check(id && uuid(id) && ['queued', 'dispatched', 'dropped'].includes(action))
    if (action === 'queued') queued.set(id, randomUUID())
    trace('queue', action, { sessionId: id, taskId: queued.get(id) })
    if (action !== 'queued') queued.delete(id)
  },
  async panelReady(token, ok) {
    openings.get(uuid(token))?.(ok === true)
  },
  async panelAccess(id, enabled) {
    uuid(id)
    if (!enabled) {
      if (panelGrant?.id === id) panelGrant = undefined
      return false
    }
    check(!busy.has(prefs.cwd), 'Enable panel control before starting a turn.')
    panelGrant = { id, key: randomUUID() }
    return true
  },
  async browserBounds(b) {
    browser.bounds(b)
  },
  async browser(action, url) {
    await browser.action(action, url)
  },
  async terminalStart(cwd, cols, rows, native) {
    root(cwd)
    check(!quitting && !updating)
    if (native) {
      const id = uuid(native.id)
      if ('runtime' in native) {
        check(native.runtime === 'agy')
        agyFree(cwd)
        const row = prefs.agy?.find((r) => r.id === id && r.cwd === cwd)
        check(row && validId(row.native), 'No Antigravity conversation to resume.')
        const key = ptys.start(cwd, cols, rows, locateAgy(prefs.agyPath), agyTerminalArgs(row))
        terminals.add(cwd)
        nativeOwners.set(key, cwd)
        agyTerminals.set(key, id)
        trace('cli', 'spawn', { runtime: 'agy', taskId: key, sessionId: id, correlationId: key })
        return key
      }
      check(!starting.has(id), 'Session starting.')
      starting.add(id)
      let reserved = false
      try {
        await available(cwd, id)
        check(!busy.has(cwd) && !terminals.has(cwd) && !updating, 'Project busy.')
        terminals.add(cwd)
        reserved = true
        const d = await detect()
        check(!d.error && d.path, d.error)
        check(typeof native.resume === 'boolean')
        if (native.resume) check(await session(cwd, id), 'Session missing. Refresh history.')
        const args = [native.resume ? '--resume' : '--session-id', id]
        if (model(native.model)) args.push('--model', native.model)
        if (native.effort) {
          check(['low', 'medium', 'high', 'xhigh', 'max'].includes(native.effort))
          args.push('--effort', native.effort)
        }
        if (['plan', 'acceptEdits', 'dontAsk', 'auto', 'bypassPermissions'].includes(native.mode))
          args.push('--permission-mode', native.mode)
        else args.push('--permission-mode', 'default')
        if (typeof native.ultracode === 'boolean')
          args.push('--settings', JSON.stringify({ ultracode: native.ultracode }))
        const key = ptys.start(root(cwd), cols, rows, d.path, args)
        nativeOwners.set(key, cwd)
        nativeIds.set(key, id)
        trace('cli', 'spawn', { sessionId: id, correlationId: key })
        prefs.selected[cwd] = id
        try {
          save()
        } catch {}
        return key
      } catch (e) {
        if (reserved) terminals.delete(cwd)
        throw e
      } finally {
        starting.delete(id)
      }
    }
    return ptys.start(cwd, cols, rows)
  },
  async terminalInput(id, data) {
    ptys.input(uuid(id), text(data, 1024 * 1024))
  },
  async terminalResize(id, cols, rows) {
    ptys.resize(uuid(id), cols, rows)
  },
  async terminalClose(id) {
    check(!nativeOwners.has(id), 'Use /exit in Claude Code.')
    ptys.close(uuid(id))
  },
  async pet(choose) {
    const config = join(app.getPath('userData'), 'pet-location.txt')
    if (choose === true) {
      const out = await dialog.showOpenDialog(win, {
        title: 'Choose Claude Pet • clawd-pet/hooks/sprites.ts',
        filters: [{ name: 'Claude Pet sprite data', extensions: ['ts'] }],
        properties: ['openFile'],
      })
      if (out.canceled) return null
      const file = out.filePaths[0]
      check(/^[a-z]:[\\/]/i.test(file), 'Choose a local file.')
      const data = await pet(file)
      check(data, 'The file does not match the supported Claude Pet version. See docs/CLAWD.md.')
      writeFileSync(config, file)
      return data
    }
    const chosen = (await readFile(config, 'utf8').catch(() => '')).trim()
    return (
      (/^[a-z]:[\\/]/i.test(chosen) ? await pet(chosen) : null) ??
      (await pet()) ??
      (await pet(join(dirname(process.execPath), 'claude-pet', 'clawd-pet', 'hooks', 'sprites.ts')))
    )
  },
  async copyText(value) {
    await clipboard.writeText(text(value, 8 * 1024 * 1024))
  },
  async diagnostics() {
    const metrics = app.getAppMetrics()
    return {
      processes: metrics.length,
      cli: readers.size + busy.size + terminals.size,
      free: Math.round(freemem() / 1048576),
      details: metrics.map((m) => ({
        name:
          m.pid === win.webContents.getOSProcessId()
            ? 'Interface'
            : m.type === 'Tab'
              ? 'Web contents'
              : m.type,
        cpu: m.cpu.percentCPUUsage,
        memory: Math.round(m.memory.workingSetSize / 1024),
      })),
      cpu: metrics.some((m) => m.cpu.percentCPUUsage < 0)
        ? Number.NaN
        : metrics.reduce((a, m) => a + m.cpu.percentCPUUsage, 0),
      memory: Math.round(metrics.reduce((a, m) => a + m.memory.workingSetSize, 0) / 1024),
    }
  },
  async prefs() {
    return prefs
  },
  async info() {
    let gateway = ''
    try {
      gateway = new URL(process.env.ANTHROPIC_BASE_URL || '').hostname
    } catch {}
    return { ...(await detect()), gateway }
  },
  async discover() {
    const items = await listSessions({ limit: 80, includeProgrammatic: true })
    return [
      ...new Set(
        items
          .map((s) => s.cwd)
          .filter(
            (x): x is string => !!x && /^[a-z]:[\\/]/i.test(x) && !prefs.roots.includes(x) && existsSync(x),
          ),
      ),
    ].slice(0, 6)
  },
  async project(path) {
    if (!path) {
      const d = await dialog.showOpenDialog(win, {
        properties: ['openDirectory'],
        title: 'Open a trusted project',
      })
      if (d.canceled) return prefs
      path = d.filePaths[0]
    }
    check(/^[a-z]:[\\/]/i.test(text(path, 32768)), 'Select a local Windows folder.')
    const cwd = realpathSync(path)
    check(statSync(cwd).isDirectory(), 'Choose a folder.')
    if (!prefs.roots.includes(cwd)) {
      const answer = await dialog.showMessageBox(win, {
        type: 'question',
        title: 'Project trust',
        message: 'Trust this project?',
        detail:
          cwd +
          '\n\nClaude Code can load project instructions, hooks, skills and MCP servers. These can run code and access your environment. Only continue if you trust this folder.',
        buttons: ['Cancel', 'Trust and open'],
        defaultId: 0,
        cancelId: 0,
      })
      if (answer.response !== 1) return prefs
    }
    prefs.roots = [cwd, ...prefs.roots.filter((p) => p !== cwd)]
    if (prefs.cwd !== cwd) panelGrant = undefined
    prefs.cwd = cwd
    save()
    return prefs
  },
  async forget(path) {
    check(
      ![...readers.values()].includes(path) && !busy.has(path) && !terminals.has(path),
      'Close the active turn or console first.',
    )
    prefs.roots = prefs.roots.filter((x) => x !== path)
    prefs.agy = prefs.agy?.filter((x) => x.cwd !== path)
    delete prefs.selected[path]
    delete prefs.interrupted[path]
    if (prefs.cwd === path) prefs.cwd = prefs.roots[0] || ''
    save()
    return prefs
  },
  async select(path, id) {
    if (panelGrant && id && panelGrant.id !== id) panelGrant = undefined
    prefs.selected[root(path)] = id ? uuid(id) : ''
    save()
  },
  async settings(t, m) {
    check(['deep', 'dark', 'light', 'system'].includes(t))
    prefs.model = model(m)
    prefs.theme = t
    theme()
    save()
  },
  sessions: async (cwd, q) => book.sessions(cwd, q, await ws.sessions(root(cwd), text(q))),
  picture: (cwd, id, message, index) => {
    check(Number.isSafeInteger(index) && index >= 0)
    return ws.picture(root(cwd), uuid(id), uuid(message), index)
  },
  history: async (cwd, id, n) => {
    check(Number.isSafeInteger(n) && n >= 0)
    const link = book.find(root(cwd), uuid(id))
    if (link?.time) {
      if (!n && (link.claude || terminals.has(cwd)) && !book.live.has(id)) {
        const page = await ws.history(cwd, id, 0).catch(() => null)
        if (page) book.importNative(cwd, id, page, link.title)
      }
      return book.history(book.find(cwd, id)!, n)
    }
    const page = await ws.history(root(cwd), uuid(id), n)
    for (const entry of page.entries)
      if (entry.messageId && ultraReplies.has(replyKey(id, entry.messageId))) entry.ultra = true
    return page
  },
  async deleteSession(cwd, id) {
    root(cwd)
    uuid(id)
    const idle = () =>
      check(
        !quitting &&
          !updating &&
          !starting.has(id) &&
          !queued.has(id) &&
          !busy.has(cwd) &&
          !terminals.has(cwd) &&
          !readers.has(id),
        'Session or workspace busy. Finish the active task first.',
      )
    idle()
    await available(cwd, id)
    const item = await session(cwd, id)
    const link = book.find(cwd, id)
    check(
      (!item && link?.time && !link.claude) || (item?.cwd && item.sessionId === id),
      'Cannot verify this session in the selected project.',
    )
    idle()
    busy.set(cwd, id)
    try {
      if (item) await deleteNativeSession(id, { dir: cwd })
      if (link) {
        book.atomic(() => {
          book.db.prepare("delete from memory where scope='conversation' and owner=?").run(link.uid)
          book.db.prepare('delete from conversations where uid=?').run(link.uid)
        })
        vault.removeDeleted()
        prefs.agy = prefs.agy?.filter((x) => x.link !== id)
      }
      state.delete(id)
      if (panelGrant?.id === id) panelGrant = undefined
      if (prefs.selected[cwd] === id) delete prefs.selected[cwd]
      if (prefs.interrupted[cwd] === id) delete prefs.interrupted[cwd]
      save()
    } finally {
      busy.delete(cwd)
    }
  },
  async rename(cwd, id, title) {
    check(!updating, 'CLI update in progress.')
    await available(root(cwd), uuid(id))
    check(text(title, 120).trim() && !/[\r\n]/.test(title))
    check(!busy.has(cwd) && !terminals.has(cwd), 'Project busy.')
    busy.set(cwd, id)
    try {
      const link = book.find(cwd, id)
      if (!link?.time || link.claude) await ws.rename(cwd, id, title.trim())
      if (link)
        book.db.prepare('update conversations set title=? where uid=?').run(safe(title.trim()), link.uid)
    } finally {
      busy.delete(cwd)
    }
  },
  describe: (cwd, path) => describe(root(cwd), text(path, 32768)),
  async external(url) {
    await shell.openExternal(validate(url))
  },
  async fileAction(cwd, path, action) {
    const f = await describe(root(cwd), text(path, 32768))
    if (action === 'reveal') {
      if (f.dir) {
        if (await shell.openPath(f.absolute)) throw Error('Cannot open folder.')
      } else shell.showItemInFolder(f.absolute)
      return
    }
    check(!f.dir)
    if (action === 'save') {
      const out = await dialog.showSaveDialog(win, {
        defaultPath: f.path.split('/').pop(),
        title: 'Save a copy',
      })
      if (!out.canceled && out.filePath) await copyFile(f.absolute, out.filePath, 1)
      return
    }
    check(f.external)
    if (action === 'with')
      return launch(join(process.env.SystemRoot!, 'System32', 'OpenWith.exe'), [f.absolute], homedir())
    check(action === 'default')
    if (await shell.openPath(f.absolute)) throw Error('No associated app.')
  },
  git: (cwd, branch, paths) => review.overview(root(cwd), branch, paths && projectPaths(paths)),
  diff: (cwd, file, base, old) => ws.diff(root(cwd), text(file, 32768), base, old),
  async edit(cwd, file) {
    await editor(await ws.resolveFile(root(cwd), text(file, 32768)))
  },
  async config(cwd, scope) {
    const file = {
      user: 'settings.json',
      local: '.claude/settings.local.json',
      project: '.claude/settings.json',
      instructions: 'CLAUDE.md',
      mcp: '.mcp.json',
    }[scope]
    check(typeof file === 'string')
    const dir = scope === 'user' ? home : root(cwd)
    check(
      existsSync(join(dir, file)),
      file + ' does not exist. Use native Claude Code to configure this feature.',
    )
    await editor(await ws.resolveFile(dir, file))
  },
  async attach(cwd) {
    const d = await dialog.showOpenDialog(win, {
      defaultPath: root(cwd),
      properties: ['openFile', 'multiSelections'],
      title: 'Reference files in this project',
    })
    return Promise.all(d.filePaths.slice(0, 12).map(async (f) => relative(cwd, await ws.resolveFile(cwd, f))))
  },
  async ping() {},
  doctor: (cwd) => doctor(cwd ? root(cwd) : ''),
  async stamp(cwd, id) {
    return (await session(root(cwd), uuid(id)))?.lastModified || 0
  },
  async maintenance(action) {
    if (action === 'notes')
      await shell.openExternal('https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md')
    const locked = () =>
      !!(probing || readers.size || busy.size || starting.size || terminals.size || ptys.size || quitting)
    if (action === 'update') {
      check(!updating && !locked(), 'Close active sessions and terminals first.')
      updating = true
      try {
        check(
          !(await liveSessions(home)).length && !locked(),
          'Another CLI session is active. Defer the update.',
        )
        lastUpdate = await updateNative(home)
      } catch (e) {
        lastUpdate = String(e)
      } finally {
        updating = false
      }
    }
    const d = await installation(home)
    if (action === 'check') availableVersion = await latest(d.channel)
    return {
      ...d,
      latest: availableVersion,
      available: newer(availableVersion, d.version),
      busy: updating || locked() || !!(await liveSessions(home)).length,
      result: lastUpdate,
    }
  },
  async image(owner, data) {
    check(images, 'Secure temporary storage unavailable.')
    return images.put(uuid(owner), data)
  },
  async removeImage(owner, id) {
    images?.remove(uuid(owner), uuid(id))
  },
  async run(r) {
    const { cwd, id, mode, prompt, resume } = r
    check(
      !quitting &&
        ['manual', 'plan', 'acceptEdits', 'dontAsk', 'bypassPermissions', 'auto'].includes(mode) &&
        typeof resume === 'boolean' &&
        (text(prompt, 200000).trim() || r.imageIds?.length),
    )
    check(!updating, 'CLI update in progress.')
    model(r.model)
    contextOptions(r.contextOptions)
    if (mode === 'bypassPermissions')
      check(
        !r.manager && !r.side && !r.background && prefs.cwd === cwd,
        'Full access is only available to foreground chats.',
      )
    check(r.effort === undefined || ['low', 'medium', 'high', 'xhigh', 'max'].includes(r.effort))
    check(r.ultracode === undefined || typeof r.ultracode === 'boolean')
    check(r.thinking === undefined || r.thinking === 'adaptive' || r.thinking === 'disabled')
    check(!starting.has(uuid(id)), 'Session busy.')
    starting.add(id)
    let previousInterrupted: string | undefined
    let previousSelected: string | undefined
    let reserved = false
    try {
      const independent = r.manager === true || r.side === true
      check(!(r.side && r.manager))
      await available(root(cwd), id, independent)
      check(!readers.has(id) && ![...busy.values()].includes(id), 'Session busy.')
      if (independent) readers.set(id, cwd)
      else {
        check(!busy.has(cwd) && !terminals.has(cwd), 'Project busy.')
        busy.set(cwd, id)
      }
      previousInterrupted = prefs.interrupted[cwd]
      previousSelected = prefs.selected[cwd]
      reserved = true
      // A fresh UUID is passed as --session-id. Only explicit resumes may
      // attach to a transcript. A miss makes the SDK scan other worktrees.
      const link = !independent ? book.find(cwd, id) : undefined
      const native = resume && (!link?.time || link.claude) ? await session(cwd, id) : undefined
      if (cancelled.has(id)) {
        event({ type: 'end', status: 'stopped', id })
        return
      }
      check(
        !resume || native || (link?.time && !link.claude),
        'Native transcript missing. Refresh sessions or start a new one.',
      )
      if (!independent && !r.background && mode !== 'plan' && r.panels === true && prefs.cwd === cwd)
        panelGrant = { id, key: randomUUID() }
      if (!r.background && !r.side) prefs.selected[cwd] = id
      if (!independent) prefs.interrupted[cwd] = id
      save()
      const blocks = r.imageIds?.length ? images?.take(id, r.imageIds) : undefined
      check(!r.imageIds?.length || blocks?.length, 'Cannot load attachments.')
      let outgoing = prompt
      if (independent) book.observe(cwd, id, 'claude', r.model, (await gateway(cwd)) || 'claude-native')
      if (!independent) {
        if (native && !link?.time) await importExisting(cwd, id)
        const git = link?.acp ? await review.overview(cwd).catch(() => undefined) : undefined
        if (cancelled.has(id)) {
          event({ type: 'end', status: 'stopped', id })
          return
        }
        outgoing = book.start(
          cwd,
          id,
          'claude',
          prompt,
          r.model,
          { model: r.model, effort: r.effort, ultracode: r.ultracode, thinking: r.thinking, mode: r.mode },
          blocks?.length || 0,
          git,
          !!r.background || prompt.startsWith('/'),
          r.contextOptions,
          { provider: (await gateway(cwd)) || 'claude-native' },
          !!native,
        )
        review.track(cwd, id)
      }
      tasks.set(id, randomUUID())
      trace('session', 'start', { sessionId: id, taskId: tasks.get(id) })
      state.set(id, { time: Date.now(), status: 'running', waiting: new Set() })
      await engine.run(
        {
          cwd,
          id,
          side: r.side === true,
          mode: independent ? 'manual' : mode,
          manager: r.manager === true,
          prompt: outgoing,
          resume: !!native,
          model: r.model,
          images: blocks,
          effort: r.effort,
          thinking: r.thinking,
          ultracode: r.ultracode,
        },
        r.panels === true && !independent && !r.background && mode !== 'plan'
          ? panelControl(cwd, id, mode === 'bypassPermissions')
          : undefined,
        tasks.get(id),
      )
    } catch (err) {
      if (reserved) {
        book.finish(id, 'failed', undefined, safe(String(err)))
        trace('session', 'failed', { sessionId: id, taskId: tasks.get(id), error: err })
        tasks.delete(id)
        state.delete(id)
      }
      if (reserved && !readers.delete(id)) review.cancel(id)
      if (reserved && busy.get(cwd) === id) {
        busy.delete(cwd)
        if (previousInterrupted) prefs.interrupted[cwd] = previousInterrupted
        else delete prefs.interrupted[cwd]
        if (prefs.selected[cwd] === id) {
          if (previousSelected) prefs.selected[cwd] = previousSelected
          else delete prefs.selected[cwd]
        }
        save()
      }
      throw err
    } finally {
      starting.delete(id)
      cancelled.delete(id)
    }
  },
  async stopAgent(id, agent) {
    check(typeof agent === 'string' && agent.length <= 160)
    await engine.stopAgent(uuid(id), agent)
  },
  async stop(id) {
    trace('session', 'cancel', { sessionId: id, taskId: tasks.get(id) })
    if (panelGrant?.id === id) panelGrant = { id, key: randomUUID() }
    if (starting.has(id)) cancelled.add(id)
    engine.stop(uuid(id))
  },
  async approve(id, key, allow, answers) {
    check(
      typeof allow === 'boolean' &&
        (!answers || Object.values(answers).every((x) => typeof x === 'string' && x.length < 20000)),
    )
    engine.approve(uuid(id), text(key), allow, answers)
  },
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  const dir = join(app.getPath('userData'), 'diagnostics')
  const log = startLog(dir)
  trace('app', 'start')
  prefs.agy = Array.isArray(prefs.agy)
    ? prefs.agy.filter((x) => x && validId(x.id) && validId(x.native) && prefs.roots.includes(x.cwd))
    : []
  for (const row of prefs.agy)
    if (row.state === 'running') {
      row.state = 'interrupted'
      trace('session', 'interrupted', { runtime: 'agy', sessionId: row.id })
    }
  for (const id of Object.values(prefs.interrupted)) trace('session', 'interrupted', { sessionId: id })
  process.on('uncaughtExceptionMonitor', (error) => trace('app', 'exception', { error }))
  process.on('unhandledRejection', (error) => trace('app', 'rejection', { error }))
  process.on('exit', () => log.flush())
  let disconnect: (() => void) | undefined
  app.on('second-instance', () => {
    if (headless) return
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app.whenReady().then(async () => {
    const database = join(app.getPath('userData'), 'workspace.sqlite')
    try {
      const started = performance.now()
      await beforeOpen(database)
      book = new Continuity(database)
      vault = new Vault(book.db)
      trace('app', 'database-ready', { durationMs: Math.round(performance.now() - started) })
    } catch (error) {
      trace('app', 'exception', { error })
      if (headless) {
        app.quit()
        return
      }
      const selected = await dialog.showMessageBox({
        type: 'error',
        title: 'ClaudeBase · Workspace recovery',
        message: 'ClaudeBase could not verify or migrate the workspace database.',
        detail:
          'Your data is still on disk. Choose a verified backup to restore it, or quit and copy the profile before recovery.',
        buttons: ['Quit', 'Restore backup…'],
        defaultId: 0,
        cancelId: 0,
      })
      if (selected.response === 1) {
        const backup = await dialog.showOpenDialog({
          title: 'Choose a ClaudeBase SQLite backup',
          defaultPath: join(app.getPath('userData'), 'backups'),
          properties: ['openFile'],
          filters: [{ name: 'SQLite', extensions: ['sqlite'] }],
        })
        if (!backup.canceled && backup.filePaths.length) {
          try {
            await restore(backup.filePaths[0], database)
            app.relaunch()
          } catch {
            dialog.showErrorBox(
              'ClaudeBase · Restore failed',
              'Choose an intact ClaudeBase database from a compatible version. Your current files were preserved.',
            )
          }
        }
      }
      app.quit()
      return
    }
    setInterval(() => {
      try {
        vault.automatic()
        vault.watchAll()
      } catch (error) {
        trace('app', 'exception', { error })
      }
    }, 60000).unref()

    app.setAppUserModelId('ClaudeBase.Desktop')
    Menu.setApplicationMenu(null)
    try {
      images = new Images(join(app.getPath('userData'), 'temporary-images'))
    } catch {}
    win = new BrowserWindow({
      width: 1310,
      height: 860,
      minWidth: 800,
      minHeight: 580,
      show: !headless,
      skipTaskbar: headless,
      focusable: !headless,
      paintWhenInitiallyHidden: headless,
      backgroundColor: '#18191c',
      titleBarStyle: 'hidden',
      titleBarOverlay: true,
      icon: join(import.meta.dirname, 'icon.ico'),
      webPreferences: {
        preload: join(import.meta.dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        devTools: !app.isPackaged,
        backgroundThrottling: !headless,
      },
    })
    win.webContents.on('did-start-loading', () => {
      disposeFiles?.()
      for (const [sessionId, taskId] of queued) trace('queue', 'dropped', { sessionId, taskId })
      queued.clear()
    })
    win.on('closed', () => disposeFiles?.())
    const reportVisibility = () => win.webContents.send('visibility', windowActive())
    win.on('minimize', () => win.webContents.send('visibility', false))
    win.on('hide', () => win.webContents.send('visibility', false))
    win.on('show', reportVisibility)
    win.on('restore', () => win.webContents.send('visibility', true))
    win.webContents.on('did-finish-load', reportVisibility)
    browser = new PreviewBrowser(win)
    win.on('close', () => browser.close())
    theme()
    nativeTheme.on('updated', theme)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.session.setPermissionRequestHandler((_w, _p, cb) => cb(false))
    win.webContents.on('render-process-gone', (_e, d) => {
      trace('renderer', 'crash', { exitCode: d.exitCode })
      app.quit()
    })
    win.webContents.on('did-finish-load', () => trace('renderer', 'ready'))
    win.webContents.on('did-fail-load', () => trace('renderer', 'failure'))
    const liveConsole: LiveConsoleEntry[] = []
    win.webContents.on('console-message', (...args: any[]) => {
      const ev = args[0]
      const levelRaw = typeof ev?.level === 'string' ? ev.level : args[1]
      const message = typeof ev?.message === 'string' ? ev.message : String(args[2] ?? '')
      const line = typeof ev?.lineNumber === 'number' ? ev.lineNumber : typeof args[3] === 'number' ? args[3] : undefined
      const source = typeof ev?.sourceId === 'string' ? ev.sourceId : typeof args[4] === 'string' ? args[4] : undefined
      const level =
        levelRaw === 3 || levelRaw === 'error'
          ? 'error'
          : levelRaw === 2 || levelRaw === 'warning' || levelRaw === 'warn'
            ? 'warning'
            : 'info'
      liveConsole.push({
        ts: new Date().toISOString(),
        level,
        text: redactSensitive(message).slice(0, 600),
        source: source ? source.slice(-120) : undefined,
        line,
      })
      if (liveConsole.length > 250) liveConsole.splice(0, liveConsole.length - 250)
    })
    const reportState = async () => {
      const m = await api.diagnostics()
      return {
        version: app.getVersion(),
        processes: m.processes,
        cpu: m.cpu,
        memoryMiB: m.memory,
        cli: m.cli,
        queued: queued.size,
        active: [...tasks.keys(), ...nativeIds.values()].slice(0, 40),
        agyActive: [...agyTurns.keys(), ...agyTerminals.values()].slice(0, 40),
        browser: browser.health(),
      }
    }
    const liveControlHandler = createLiveControl({
      win,
      consoleLogs: liveConsole,
      getHealth: reportState,
      diagnosticsDir: dir,
    })
    disconnect = serveDiagnostics(
      dir,
      reportState,
      async () => {
        if (win.isDestroyed() || !win.isVisible() || win.isMinimized()) return
        const picture = await win.webContents.capturePage()
        if (picture.isEmpty()) return
        const jpg = picture.resize({ width: Math.min(1024, picture.getSize().width) }).toJPEG(70)
        if (jpg.length > 360000) return
        const { response } = await dialog.showMessageBox(win, {
          type: 'warning',
          buttons: ['Cancel', 'Share once'],
          defaultId: 0,
          cancelId: 0,
          message: 'Share a ClaudeBase screenshot with the local diagnostics client?',
          detail:
            'This image may include private messages, code and secrets. Share only if you requested this and the entire window is safe to disclose.',
        })
        if (response === 1) return jpg.toString('base64')
      },
      liveControlHandler,
    )
    trace('app', 'ready')
    for (const [k, fn] of Object.entries(api))
      ipcMain.handle(k, async (e, ...args) => {
        check(
          e.sender === win.webContents &&
            e.senderFrame === win.webContents.mainFrame &&
            e.senderFrame?.url === pathToFileURL(page).href,
        )
        const started = performance.now()
        const sessionId =
          k === 'deleteSession'
            ? args[1]
            : k === 'run'
              ? args[0]?.id
              : ['stop', 'stopAgent', 'approve'].includes(k)
                ? args[0]
                : undefined
        const agy = k.startsWith('agy') || (k === 'terminalStart' && args[3]?.runtime === 'agy')
        const fields = {
          method: k,
          correlationId: randomUUID(),
          sessionId: agy
            ? k === 'agyRun'
              ? args[0]?.id
              : k === 'terminalStart'
                ? args[3].id
                : args[0]
            : sessionId,
          runtime: agy ? 'agy' : sessionId ? 'claude-code' : undefined,
          taskId: agy
            ? k === 'agyRun'
              ? args[0]?.execution
              : args[1]
            : sessionId
              ? tasks.get(sessionId)
              : undefined,
        }
        const frequent = ['browserBounds', 'terminalInput', 'terminalResize', 'ping', 'telemetry'].includes(k)
        if (!frequent) trace('ipc', 'request', fields)
        try {
          const result = await Reflect.apply(fn, null, args)
          const durationMs = Math.round(performance.now() - started)
          if (!frequent || durationMs > 250) trace('ipc', 'response', { ...fields, durationMs })
          return result
        } catch (error) {
          trace('ipc', 'failure', { ...fields, durationMs: Math.round(performance.now() - started), error })
          throw error
        }
      })
    win.loadFile(page)
  })
  app.on('before-quit', (e) => {
    if (quitting) return
    e.preventDefault()
    quitting = true
    disconnect?.()
    vault?.closeWatchers()
    trace('app', 'quit')
    ptys.shutdown()
    for (const { turn } of agyTurns.values()) turn.cancel()
    engine.shutdown().finally(() => {
      try {
        images?.cleanup()
      } finally {
        log.flush()
        app.exit()
      }
    })
  })
}
