import type { Run, RunEvent, History, Session, Git, Detection } from './shared'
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
  prefs(): Promise<Prefs>
  info(): Promise<Detection & { gateway: string }>
  discover(): Promise<string[]>
  project(path?: string): Promise<Prefs>
  forget(path: string): Promise<Prefs>
  select(path: string, id: string): Promise<void>
  settings(theme: Theme, model: string): Promise<void>
  sessions(path: string, search: string): Promise<Session[]>
  history(path: string, id: string, offset: number): Promise<History>
  rename(path: string, id: string, title: string): Promise<void>
  git(path: string): Promise<Git>
  diff(path: string, file: string): Promise<string>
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
