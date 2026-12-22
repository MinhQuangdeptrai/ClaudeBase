import { WebContentsView, session, type BrowserWindow } from 'electron'
import type { Bounds, BrowserAction, BrowserState } from './api'

function validate(value: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 8192)
    throw Error('Enter a website address.')
  let url: URL
  const input = value.trim()
  const local = /^(?:localhost|127(?:\.\d+){3}|\[::1\])(?=[:/?#]|$)/i
  const domainPort = /^[\w.-]+\.[\w-]+:\d+(?:[/?#]|$)/
  try {
    url = new URL(
      local.test(input)
        ? 'http://' + input
        : !domainPort.test(input) && /^[a-z][a-z0-9+.-]*:/i.test(input)
          ? input
          : 'https://' + input,
    )
  } catch {
    throw Error('Invalid website address.')
  }
  if (
    url.username ||
    url.password ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && local.test(url.hostname)))
  )
    throw Error('Use HTTPS or an HTTP development server on localhost.')
  return url.href
}
export class PreviewBrowser {
  private view?: WebContentsView
  private rect: Bounds | null = null
  private failed?: { url: string; message: string }
  private pending = ''
  constructor(private window: BrowserWindow) {}
  bounds(b: Bounds | null) {
    if (b && ![b.x, b.y, b.width, b.height].every(Number.isFinite)) throw Error('Invalid bounds.')
    this.rect = b
    if (!this.view || this.window.isDestroyed()) return
    const [w, h] = this.window.getContentSize()
    const zoom = this.window.webContents.getZoomFactor()
    if (b) b = { x: b.x * zoom, y: b.y * zoom, width: b.width * zoom, height: b.height * zoom }
    if (
      !b ||
      this.failed ||
      !this.view.webContents.getURL() ||
      b.x < 0 ||
      b.y < 48 ||
      b.width < 50 ||
      b.height < 30 ||
      b.x + b.width > w + 2 ||
      b.y + b.height > h + 2
    ) {
      this.view.setVisible(false)
      return
    }
    this.view.setBounds({
      x: Math.round(b.x),
      y: Math.round(b.y),
      width: Math.floor(b.width),
      height: Math.floor(b.height),
    })
    this.view.setVisible(true)
  }
  private update() {
    if (this.window.isDestroyed()) return
    const w = this.view?.webContents
    this.bounds(this.rect)
    const state: BrowserState = {
      url: this.failed?.url || this.pending || w?.getURL() || '',
      loading: !this.failed && !!w?.isLoadingMainFrame(),
      back: !!w?.navigationHistory.canGoBack(),
      forward: !!w?.navigationHistory.canGoForward(),
      error: this.failed?.message,
    }
    this.window.webContents.send('browser', state)
  }
  private create() {
    const s = session.fromPartition('preview', { cache: false })
    s.setPermissionCheckHandler(() => false)
    s.setPermissionRequestHandler((_w, _k, cb) => cb(false))
    s.setDevicePermissionHandler(() => false)
    s.removeAllListeners('will-download')
    s.on('will-download', (e) => e.preventDefault())
    const v = new WebContentsView({
      webPreferences: {
        session: s,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        devTools: false,
        webviewTag: false,
        disableDialogs: true,
        navigateOnDragDrop: false,
      },
    })
    this.view = v
    const w = v.webContents
    w.setWindowOpenHandler(() => ({ action: 'deny' }))
    const guard = (e: Electron.Event<{ url: string }>) => {
      try {
        validate(e.url)
      } catch {
        e.preventDefault()
      }
    }
    w.on('will-navigate', guard)
    w.on('will-redirect', guard)
    w.on('will-attach-webview', (e) => e.preventDefault())
    w.on('did-start-navigation', (e) => {
      if (!e.isMainFrame || e.isSameDocument) return
      this.pending = e.url
      this.failed = undefined
      this.update()
    })
    w.on('did-stop-loading', () => {
      this.pending = ''
      this.update()
    })
    w.on('did-navigate-in-page', () => this.update())
    w.on('did-navigate', () => {
      this.pending = ''
      this.failed = undefined
      this.update()
    })
    w.on('did-fail-load', (_e, code, desc, url, main) => {
      if (!main || code === -3 || this.view !== v) return
      this.failed = { url, message: desc || 'Page failed to load.' }
      this.update()
    })
    w.on('render-process-gone', () => this.close())
    this.window.contentView.addChildView(v)
    this.bounds(this.rect)
    return w
  }
  async action(action: BrowserAction, url?: string): Promise<void> {
    if (action === 'go') {
      const target = validate(url || '')
      const w = this.view?.webContents || this.create()
      try {
        await w.loadURL(target)
      } catch (err) {
        if (this.view?.webContents === w && !this.failed && !String(err).includes('ERR_ABORTED')) {
          this.failed = { url: target, message: 'Check the address or local server.' }
          this.update()
        }
      }
      return
    }
    const w = this.view?.webContents
    if (!w) return
    switch (action) {
      case 'back':
        if (w.navigationHistory.canGoBack()) w.navigationHistory.goBack()
        break
      case 'forward':
        if (w.navigationHistory.canGoForward()) w.navigationHistory.goForward()
        break
      case 'reload':
        if (this.failed) return this.action('go', this.failed.url)
        w.reload()
        break
      case 'stop':
        w.stop()
        break
      case 'close':
        this.close()
    }
  }
  close() {
    const v = this.view
    this.failed = undefined
    this.pending = ''
    this.view = undefined
    if (!v) return
    if (!this.window.isDestroyed()) this.window.contentView.removeChildView(v)
    if (!v.webContents.isDestroyed()) v.webContents.close({ waitForBeforeUnload: false })
    this.update()
  }
}
