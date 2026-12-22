import { contextBridge, ipcRenderer } from 'electron'
import type { API } from './api'
const methods: (keyof API)[] = [
  'prefs',
  'image',
  'removeImage',
  'info',
  'discover',
  'project',
  'forget',
  'select',
  'settings',
  'sessions',
  'history',
  'rename',
  'git',
  'diff',
  'edit',
  'config',
  'attach',
  'console',
  'run',
  'approve',
  'stop',
]
contextBridge.exposeInMainWorld('base', {
  ...Object.fromEntries(
    methods.map((key) => [key, (...args: unknown[]) => ipcRenderer.invoke(key, ...args)]),
  ),
  onEvent(cb: Parameters<API['onEvent']>[0]) {
    const listener = (_: unknown, e: any) => cb(e)
    ipcRenderer.on('event', listener)
    return () => ipcRenderer.off('event', listener)
  },
})
