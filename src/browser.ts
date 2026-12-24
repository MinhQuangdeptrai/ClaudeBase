import { trace } from './telemetry'
import { dialog, WebContentsView, session, type BrowserWindow } from 'electron'
import { pageAction, type PageAction } from './browser-controls'
import type { Bounds, BrowserAction, BrowserState } from './api'

export function validate(value: string) {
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
  private lastValidRect: Bounds | null = null
  private failed?: { url: string; message: string }
  private pending = ''
  private popup?: string
  private status?: number
  private deadline?: NodeJS.Timeout
  constructor(private window: BrowserWindow) {}
  bounds(b: Bounds | null) {
    if (b && ![b.x, b.y, b.width, b.height].every(Number.isFinite)) throw Error('Invalid bounds.')
    this.rect = b
    if (b && b.width >= 50 && b.height >= 30) this.lastValidRect = b
    if (!this.view || this.window.isDestroyed()) return
    const minimized = this.window.isMinimized()
    if (minimized) {
      if (this.failed || this.pending || !this.view.webContents.getURL()) {
        this.view.setVisible(false)
        return
      }
      const fallback = this.lastValidRect || { x: 0, y: 48, width: 900, height: 640 }
      this.view.setBounds({
        x: Math.round(Math.max(0, fallback.x)),
        y: Math.round(Math.max(0, fallback.y)),
        width: Math.floor(Math.max(50, fallback.width)),
        height: Math.floor(Math.max(30, fallback.height)),
      })
      this.view.setVisible(true)
      return
    }
    const [w, h] = this.window.getContentSize()
    const zoom = this.window.webContents.getZoomFactor()
    if (b) b = { x: b.x * zoom, y: b.y * zoom, width: b.width * zoom, height: b.height * zoom }
    if (
      !b ||
      this.failed ||
      this.pending ||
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
      loading: !this.failed && (!!this.pending || !!w?.isLoadingMainFrame()),
      popup: this.popup,
      status: this.status,
      title: w?.getTitle().slice(0, 180),
      back: !!w?.navigationHistory.canGoBack(),
      forward: !!w?.navigationHistory.canGoForward(),
      error: this.failed?.message,
    }
    this.window.webContents.send('browser', state)
  }
  health() {
    return {
      open: !!this.view,
      visible: !!this.view?.getVisible(),
      loading: !!this.pending,
      failed: !!this.failed,
    }
  }
  private create() {
    trace('browser', 'open')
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
    v.setBackgroundColor('#18191c')
    w.setWindowOpenHandler(({ url }) => {
      try {
        this.popup = validate(url)
        this.update()
      } catch {}
      return { action: 'deny' }
    })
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
      if (this.view !== v || !e.isMainFrame || e.isSameDocument) return
      this.pending = e.url
      this.status = undefined
      this.popup = undefined
      this.failed = undefined
      clearTimeout(this.deadline)
      this.deadline = setTimeout(() => {
        if (this.view !== v || !this.pending) return
        trace('browser', 'timeout')
        this.failed = { url: this.pending, message: 'The server did not respond within 30 seconds.' }
        this.pending = ''
        w.stop()
        this.update()
      }, 30000)
      this.update()
    })
    w.on('did-stop-loading', () => {
      if (this.view !== v) return
      clearTimeout(this.deadline)
      this.pending = ''
      this.update()
    })
    w.on('did-navigate-in-page', () => this.update())
    w.on('page-title-updated', () => this.update())
    w.on('did-navigate', (_e, _url, status) => {
      if (this.view !== v) return
      trace('browser', 'loaded')
      this.status = status
      clearTimeout(this.deadline)
      this.pending = ''
      this.failed = undefined
      this.update()
    })
    w.on('did-fail-load', (_e, code, desc, url, main) => {
      if (!main || code === -3 || this.view !== v) return
      clearTimeout(this.deadline)
      trace('browser', 'failure', { exitCode: code })
      this.failed = { url, message: desc || 'Page failed to load.' }
      this.update()
    })
    w.on('render-process-gone', (_e, details) => {
      if (this.view !== v) return
      trace('browser', 'crash', { exitCode: details.exitCode })
      const url = this.pending || w.getURL()
      this.close()
      if (url) {
        this.failed = { url, message: 'Browser process stopped (' + details.reason + ').' }
        this.update()
      }
    })
    this.window.contentView.addChildView(v)
    this.bounds(this.rect)
    return w
  }
  async action(action: BrowserAction, url?: string): Promise<void> {
    if (action === 'close') return this.close()
    if (action === 'dismiss') {
      this.popup = undefined
      this.update()
      return
    }
    if (action === 'reload' && this.failed) return this.action('go', this.failed.url)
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
        w.reload()
        break
      case 'stop':
        w.stop()
        break
    }
  }
  async control(input: PageAction, lease: string, check: () => void, full = false) {
    check()
    const effectiveRect =
      this.rect || (this.window.isMinimized() ? this.lastValidRect || { x: 0, y: 48, width: 900, height: 640 } : null)
    if (!effectiveRect) throw Error('Browser is hidden or blocked. Bring it into view.')
    if (input.action === 'navigate') {
      await this.action('go', input.url)
      check()
    } else if (['reload', 'back', 'forward'].includes(input.action)) {
      await this.action(input.action as 'back' | 'forward' | 'reload')
      return { requested: input.action }
    }
    const w = this.view?.webContents
    for (
      let i = 0;
      i < 60 &&
      w &&
      !this.failed &&
      this.view?.webContents === w &&
      (this.pending || w.isLoadingMainFrame() || !this.view.getVisible());
      i++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      check()
    }
    if (
      !w ||
      this.view?.webContents !== w ||
      this.failed ||
      this.pending ||
      w.isLoadingMainFrame() ||
      !this.view.getVisible()
    )
      throw Error('Page unavailable or loading. Navigate or retry snapshot.')
    validate(w.getURL())
    const url = w.getURL()
    if (input.action === 'screenshot') {
      const verify = () => {
        check()
        if (
          this.view?.webContents !== w ||
          !this.view.getVisible() ||
          w.getURL() !== url ||
          w.isLoadingMainFrame()
        )
          throw Error('Browser target changed.')
      }
      const image = await w.capturePage()
      verify()
      if (image.isEmpty()) throw Error('No visible page.')
      const jpeg = image.resize({ width: Math.min(1280, image.getSize().width) }).toJPEG(75)
      if (jpeg.length > 700000) throw Error('Screenshot too large. Use snapshot.')
      if (!full) {
        const { response } = await dialog.showMessageBox(this.window, {
          type: 'warning',
          message: 'Share this Browser screenshot with Claude Code?',
          detail:
            'The visible page image will go to your configured provider. Decline if the page contains private information or secrets.',
          buttons: ['Cancel', 'Share once'],
          defaultId: 0,
          cancelId: 0,
        })
        verify()
        if (response !== 1) throw Error('Screenshot declined.')
      }
      return jpeg.toString('base64')
    }
    const code =
      '(' + pageAction.toString() + ')(' + JSON.stringify(input) + ',' + JSON.stringify(lease) + ')'
    const result = await w.executeJavaScriptInIsolatedWorld(1367, [{ code }])
    check()
    if (result?.error) throw Error(result.error)
    if (input.action === 'enter' || input.action === 'click') {
      if (
        (input.action === 'enter' && !result?.enter) ||
        this.view?.webContents !== w ||
        !this.view.getVisible() ||
        w.getURL() !== url ||
        w.isLoadingMainFrame()
      )
        throw Error('Focus changed.')
      if (input.action === 'click') {
        const scale = w.getZoomFactor()
        const x = Math.round(result.x * scale),
          y = Math.round(result.y * scale)
        const { width, height } = this.view.getBounds()
        if (!(x >= 0 && y >= 0 && x < width && y < height)) throw Error('Control moved outside Browser.')
        const point = { x, y, button: 'left' as const, clickCount: 1 }
        w.focus()
        w.sendInputEvent({ type: 'mouseMove', x, y })
        w.sendInputEvent({ ...point, type: 'mouseDown' })
        w.sendInputEvent({ ...point, type: 'mouseUp' })
        return { dispatched: 'click' }
      }
      w.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
      w.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
      return { dispatched: 'enter' }
    }
    return result
  }
  close() {
    if (this.view) trace('browser', 'close')
    clearTimeout(this.deadline)
    this.status = undefined
    this.popup = undefined
    const v = this.view
    this.failed = undefined
    this.pending = ''
    this.view = undefined
    if (!v) return this.update()
    if (!this.window.isDestroyed()) this.window.contentView.removeChildView(v)
    if (!v.webContents.isDestroyed()) v.webContents.close({ waitForBeforeUnload: false })
    this.update()
  }
}
