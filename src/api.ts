import type { Run, RunEvent, History, Session, Git, Detection } from './shared'
import type { FilePage, FilePreview } from './files'
import type { Catalog } from './catalog'
import type { TerminalEvent } from './terminal'
export type BrowserAction = 'back' | 'forward' | 'reload' | 'stop' | 'go' | 'close' | 'dismiss'
export interface BrowserState {
  url: string
  loading: boolean
  back: boolean
  forward: boolean
  error?: string
  popup?: string
  title?: string
  status?: number
}
export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}
export type Theme = 'dark' | 'light' | 'system'
export interface Prefs {
  roots: string[]
  cwd: string
  selected: Record<string, string>
  theme: Theme
  model: string
  interrupted: Record<string, string>
}
export interface API {
  fullAccess(cwd: string, id: string, enable: boolean): Promise<boolean>
  catalog(cwd: string, effort?: boolean): Promise<Catalog>
  listFiles(cwd: string, path: string): Promise<FilePage>
  describe(cwd: string, path: string): Promise<import('./files').FileInfo>
  fileAction(cwd: string, path: string, action: 'default' | 'with' | 'save' | 'reveal'): Promise<void>
  external(url: string): Promise<void>
  previewFile(cwd: string, path: string): Promise<FilePreview>
  browserBounds(bounds: Bounds | null): Promise<void>
  browser(action: BrowserAction, url?: string): Promise<void>
  onBrowser(cb: (state: BrowserState) => void): () => void
  terminalStart(cwd: string, cols: number, rows: number, claude?: boolean): Promise<string>
  terminalInput(id: string, data: string): Promise<void>
  terminalResize(id: string, cols: number, rows: number): Promise<void>
  terminalClose(id: string): Promise<void>
  onTerminal(cb: (e: TerminalEvent) => void): () => void
  pet(choose?: boolean): Promise<import('./pet-source').Library | null>
  copyText(value: string): Promise<void>
  diagnostics(): Promise<{ cpu: number; memory: number; processes: number }>
  prefs(): Promise<Prefs>
  info(): Promise<Detection & { gateway: string }>
  discover(): Promise<string[]>
  project(path?: string): Promise<Prefs>
  forget(path: string): Promise<Prefs>
  select(path: string, id: string): Promise<void>
  settings(theme: Theme, model: string): Promise<void>
  sessions(path: string, search: string): Promise<Session[]>
  history(path: string, id: string, offset: number): Promise<History>
  picture(path: string, id: string, message: string, index: number): Promise<string>
  rename(path: string, id: string, title: string): Promise<void>
  watchFiles(cwd: string | null): Promise<void>
  fileIds(cwd: string, paths: string[]): Promise<[string, string][]>
  onVisible(cb: (visible: boolean) => void): () => void
  onFiles(cb: (batch: import('./shared').FileBatch) => void): () => void
  git(path: string, branch?: boolean, paths?: string[]): Promise<Git>
  diff(path: string, file: string, base?: string, old?: string): Promise<string>
  edit(path: string, file: string): Promise<void>
  config(path: string, scope: 'user' | 'project' | 'local' | 'instructions' | 'mcp'): Promise<void>
  attach(path: string): Promise<string[]>
  console(path: string, id: string): Promise<void>
  image(owner: string, bytes: Uint8Array): Promise<string>
  removeImage(owner: string, id: string): Promise<void>
  run(run: Omit<Run, 'images'> & { imageIds?: string[] }): Promise<void>
  approve(id: string, key: string, allow: boolean, answers?: Record<string, string>): Promise<void>
  stop(id: string): Promise<void>
  onEvent(cb: (e: RunEvent) => void): () => void
}
declare global {
  interface Window {
    base: API
  }
}
