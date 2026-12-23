import { contextBridge, ipcRenderer } from 'electron'
import type { API } from './api'
const methods: (keyof API)[] = [
  'providerStatus',
  'contextPreview',
  'usage',
  'usagePrice',
  'usageExport',
  'contextSize',
  'vault',
  'memory',
  'link',
  'agyInfo',
  'agyRun',
  'agyStop',
  'agyApprove',
  'telemetry',
  'prefs',
  'pet',
  'copyText',
  'diagnostics',
  'catalog',
  'listFiles',
  'watchFiles',
  'fileIds',
  'describe',
  'fileAction',
  'external',
  'previewFile',
  'panelAccess',
  'panelReady',
  'browserBounds',
  'browser',
  'terminalStart',
  'terminalInput',
  'terminalResize',
  'terminalClose',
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
  'picture',
  'rename',
  'deleteSession',
  'git',
  'diff',
  'edit',
  'config',
  'attach',
  'ping',
  'doctor',
  'maintenance',
  'stamp',
  'run',
  'approve',
  'stopAgent',
  'stop',
]
contextBridge.exposeInMainWorld('base', {
  onAgy(cb: Parameters<API['onAgy']>[0]) {
    const listener = (_: unknown, e: any) => cb(e)
    ipcRenderer.on('agy', listener)
    return () => ipcRenderer.off('agy', listener)
  },
  onVisible(cb: Parameters<API['onVisible']>[0]) {
    const listener = (_: unknown, visible: boolean) => cb(visible)
    ipcRenderer.on('visibility', listener)
    return () => ipcRenderer.off('visibility', listener)
  },
  onFiles(cb: Parameters<API['onFiles']>[0]) {
    const listener = (_: unknown, e: any) => cb(e)
    ipcRenderer.on('files', listener)
    return () => ipcRenderer.off('files', listener)
  },
  onBrowser(cb: Parameters<API['onBrowser']>[0]) {
    const listener = (_: unknown, e: any) => cb(e)
    ipcRenderer.on('browser', listener)
    return () => ipcRenderer.off('browser', listener)
  },
  onTerminal(cb: Parameters<API['onTerminal']>[0]) {
    const listener = (_: unknown, e: any) => cb(e)
    ipcRenderer.on('terminal', listener)
    return () => ipcRenderer.off('terminal', listener)
  },
  ...Object.fromEntries(
    methods.map((key) => [key, (...args: unknown[]) => ipcRenderer.invoke(key, ...args)]),
  ),
  onEvent(cb: Parameters<API['onEvent']>[0]) {
    const listener = (_: unknown, e: any) => cb(e)
    ipcRenderer.on('event', listener)
    return () => ipcRenderer.off('event', listener)
  },
})
