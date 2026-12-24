import type { BrowserWindow } from 'electron'
import { records } from './telemetry'

export interface LiveConsoleEntry {
  ts: string
  level: string
  text: string
  source?: string
  line?: number
}

export function redactSensitive(input: string): string {
  if (typeof input !== 'string') return ''
  return input
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_KEY]')
    .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, '[REDACTED_KEY]')
    .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_TOKEN]')
    .replace(/\bxox[baprs]-[A-Za-z0-9-]{12,}\b/g, '[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'Bearer [REDACTED]')
}

function buildInspectScript(opts: { filter?: string; region?: string; includeInert?: boolean; limit?: number }) {
  return `(() => {
    const { filter, region = 'all', includeInert = false, limit = 150 } = ${JSON.stringify(opts)};
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const selectorOf = (el) => {
      if (el.id && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(el.id)) return '#' + el.id;
      const parts = [];
      let cur = el;
      while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 5) {
        let seg = cur.tagName.toLowerCase();
        if (cur.id && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(cur.id)) {
          parts.unshift('#' + cur.id);
          break;
        }
        const classes = Array.from(cur.classList || []).filter((c) => /^[A-Za-z_][A-Za-z0-9_-]*$/.test(c)).slice(0, 2);
        if (classes.length) seg += '.' + classes.join('.');
        const parent = cur.parentElement;
        if (parent) {
          const sibs = Array.from(parent.children).filter((ch) => ch.tagName === cur.tagName);
          if (sibs.length > 1) seg += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')';
        }
        parts.unshift(seg);
        cur = parent;
      }
      return parts.join(' > ');
    };
    const classifyRegion = (el) => {
      if (el.closest('[role="dialog"], .settings, .sheet, .modal, .overlay')) return 'modal';
      if (el.closest('.compose, [class*="composer" i]')) return 'composer';
      if (el.closest('.panel, .sidepanel, .panelHost, .dock, .paneltabs, .rightPane')) return 'panel';
      if (el.closest('aside, nav, .sidebar, .rail')) return 'sidebar';
      if (el.closest('footer, .status, .statusbar')) return 'footer';
      return 'chat';
    };
    const isVisible = (el) => {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
      const closedDetails = el.closest('details:not([open])');
      if (closedDetails && !(el.tagName === 'SUMMARY' && el.parentElement === closedDetails)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const candidates = Array.from(document.querySelectorAll('button, input, textarea, select, a[href], summary, [role="button"], [role="tab"], [role="menuitem"], [role="slider"], [role="checkbox"], [role="switch"], [role="option"]'));
    const q = (filter || '').trim().toLowerCase();
    const items = [];
    let refIdx = 0;
    let clippedCount = 0;
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const inert = !!el.closest('[inert]');
      if (inert && !includeInert) continue;
      const reg = classifyRegion(el);
      if (region !== 'all' && reg !== region) continue;
      const r = el.getBoundingClientRect();
      const text = (el.innerText || el.value || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const ariaLabel = el.getAttribute('aria-label') || undefined;
      const title = el.getAttribute('title') || undefined;
      const placeholder = el.getAttribute('placeholder') || undefined;
      if (q) {
        const hay = (text + ' ' + (ariaLabel || '') + ' ' + (title || '') + ' ' + (placeholder || '') + ' ' + el.tagName + ' ' + (el.getAttribute('role') || '')).toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const clipped = r.right > vw + 2 || r.bottom > vh + 2 || r.left < -2 || r.top < -2;
      if (clipped) clippedCount++;
      refIdx++;
      items.push({
        ref: 'e' + refIdx,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || undefined,
        region: reg,
        text: text || undefined,
        ariaLabel,
        title,
        placeholder,
        disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
        selected: el.getAttribute('aria-selected') === 'true' || el.classList.contains('selected') || undefined,
        checked: el.checked === true || el.getAttribute('aria-checked') === 'true' || undefined,
        inert: inert || undefined,
        clipped: clipped || undefined,
        rect: {
          x: Math.round(r.x),
          y: Math.round(r.y),
          width: Math.round(r.width),
          height: Math.round(r.height),
          cx: Math.round(r.x + r.width / 2),
          cy: Math.round(r.y + r.height / 2),
        },
        selector: selectorOf(el),
      });
      if (items.length >= limit) break;
    }
    const imgs = Array.from(document.querySelectorAll('img')).map((i) => ({ complete: i.complete, naturalWidth: i.naturalWidth }));
    const brokenImages = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
    const openPanelTabs = Array.from(document.querySelectorAll('.paneltab')).map((t) => ({
      text: (t.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60),
      selected: t.classList.contains('selected'),
    }));
    const activeDialog = Array.from(document.querySelectorAll('[role="dialog"], .settings')).some((d) => !d.closest('[inert]') && isVisible(d));
    return {
      items,
      totalMatched: items.length,
      layout: {
        viewport: { width: vw, height: vh },
        horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        brokenImages,
        activeDialog,
        openPanelTabs,
        clippedCount,
      },
    };
  })()`
}

function parseShortcut(key: string): { keyCode: string; modifiers: Array<'control' | 'shift' | 'alt' | 'meta'> } {
  const parts = key.split('+').map((p) => p.trim()).filter(Boolean)
  const modifiers: Array<'control' | 'shift' | 'alt' | 'meta'> = []
  let main = parts[parts.length - 1] || key
  for (const p of parts.slice(0, -1)) {
    const low = p.toLowerCase()
    if (low === 'ctrl' || low === 'control') modifiers.push('control')
    else if (low === 'shift') modifiers.push('shift')
    else if (low === 'alt') modifiers.push('alt')
    else if (low === 'meta' || low === 'cmd' || low === 'command') modifiers.push('meta')
  }
  return { keyCode: main, modifiers }
}

async function sendKey(win: BrowserWindow, key: string) {
  const { keyCode, modifiers } = parseShortcut(key)
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
  if (keyCode.length === 1 && !modifiers.includes('control') && !modifiers.includes('meta') && !modifiers.includes('alt')) {
    win.webContents.sendInputEvent({ type: 'char', keyCode, modifiers })
  }
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createLiveControl(ctx: {
  win: BrowserWindow
  consoleLogs: LiveConsoleEntry[]
  getHealth: () => Promise<any>
  diagnosticsDir: string
}) {
  const runJs = <T = any>(code: string): Promise<T> => ctx.win.webContents.executeJavaScript(code, true)

  return async (req: Record<string, unknown>): Promise<unknown> => {
    if (ctx.win.isDestroyed()) return { error: 'Window unavailable' }
    const action = String(req.action || '')

    try {
      if (action === 'inspect_ui') {
        return await runJs(
          buildInspectScript({
            filter: typeof req.filter === 'string' ? req.filter : undefined,
            region: typeof req.region === 'string' ? req.region : 'all',
            includeInert: !!req.includeInert,
            limit: typeof req.limit === 'number' ? Math.min(Math.max(1, Math.floor(req.limit)), 300) : 150,
          }),
        )
      }

      if (action === 'snapshot_text') {
        const sel = typeof req.selector === 'string' ? req.selector : null
        const snap = await runJs<any>(`(() => {
          const sel = ${JSON.stringify(sel)};
          const runtimeBtn = document.querySelector('.runtimePicker summary, button[aria-label*="Runtime"]');
          const modelBtn = document.querySelector('button[aria-label^="Model"]');
          const effortBtn = document.querySelector('button[title*="Effort"]');
          const promptEl = document.querySelector('textarea[aria-label="Prompt"], [aria-label="Prompt"]');
          const notices = Array.from(document.querySelectorAll('.notice, .note, .toast, .banner, [role="alert"], [role="status"]'))
            .map((e) => (e.innerText || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 10);
          const replies = Array.from(document.querySelectorAll('.prose')).slice(-3).map((e) => (e.innerText || '').trim().slice(0, 800));
          const usageEls = Array.from(document.querySelectorAll('.usage'));
          const usage = usageEls.length ? (usageEls[usageEls.length - 1].innerText || '').trim() : null;
          const openPanels = Array.from(document.querySelectorAll('.paneltab')).map((t) => ({
            name: (t.textContent || '').replace(/\\s+/g, ' ').trim(),
            selected: t.classList.contains('selected'),
          }));
          const scope = sel ? document.querySelector(sel) : document.body;
          const rawText = scope ? (scope.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim() : '';
          const footer = (document.body.innerText || '').replace(/\\s+/g, ' ').trim().slice(-240);
          const permissionMatch = footer.match(/(Full access|Default|Plan|Auto|Ask)/i);
          return {
            runtime: runtimeBtn ? (runtimeBtn.textContent || '').trim() : null,
            model: modelBtn ? (modelBtn.textContent || '').trim() : null,
            effort: effortBtn ? (effortBtn.textContent || '').trim() : null,
            permissionMode: permissionMatch ? permissionMatch[1] : null,
            composerValue: promptEl ? promptEl.value || '' : '',
            notices, replies, usage, openPanels, footer,
            bodyText: rawText.slice(0, 6000),
            truncated: rawText.length > 6000,
          };
        })()`)
        snap.composerValue = redactSensitive(snap.composerValue)
        snap.notices = (snap.notices || []).map(redactSensitive)
        snap.replies = (snap.replies || []).map(redactSensitive)
        snap.footer = redactSensitive(snap.footer)
        snap.bodyText = redactSensitive(snap.bodyText)
        return snap
      }

      if (action === 'screenshot') {
        const annotate = !!req.annotate
        const quality = typeof req.quality === 'number' ? Math.min(Math.max(30, Math.round(req.quality)), 95) : 75
        let annotatedCount = 0
        if (annotate) {
          const ui = await runJs<any>(buildInspectScript({ region: 'all', includeInert: false, limit: 120 }))
          annotatedCount = ui.items.length
          await runJs(`(() => {
            const items = ${JSON.stringify(ui.items)};
            const id = '__cb_live_overlay__';
            document.getElementById(id)?.remove();
            const host = document.createElement('div');
            host.id = id;
            host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
            for (const it of items) {
              const box = document.createElement('div');
              box.style.cssText = 'position:fixed;left:' + it.rect.x + 'px;top:' + it.rect.y + 'px;width:' + it.rect.width + 'px;height:' + it.rect.height + 'px;border:1px solid rgba(255,90,54,0.85);box-sizing:border-box;';
              const tag = document.createElement('span');
              tag.textContent = it.ref;
              tag.style.cssText = 'position:absolute;left:0;top:0;background:rgba(255,90,54,0.92);color:#fff;font:600 9px/1 sans-serif;padding:1px 3px;';
              box.appendChild(tag);
              host.appendChild(box);
            }
            document.body.appendChild(host);
          })()`)
          await delay(80)
        }
        try {
          const pic = await ctx.win.webContents.capturePage()
          if (pic.isEmpty()) return { error: 'Captured image is empty' }
          const size = pic.getSize()
          const targetW = Math.min(1280, size.width)
          const resized = size.width > 1280 ? pic.resize({ width: targetW }) : pic
          const jpg = resized.toJPEG(quality)
          const outSize = resized.getSize()
          return {
            image: jpg.toString('base64'),
            bytes: jpg.length,
            width: outSize.width,
            height: outSize.height,
            annotatedCount,
          }
        } finally {
          if (annotate) {
            await runJs(`document.getElementById('__cb_live_overlay__')?.remove()`).catch(() => {})
          }
        }
      }

      if (action === 'click') {
        const button = (req.button === 'right' || req.button === 'middle' ? req.button : 'left') as 'left' | 'right' | 'middle'
        const doubleClick = !!req.doubleClick
        if (typeof req.x === 'number' && typeof req.y === 'number') {
          const x = Math.round(req.x)
          const y = Math.round(req.y)
          ctx.win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1 })
          ctx.win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1 })
          if (doubleClick) {
            ctx.win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 2 })
            ctx.win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 2 })
          }
          return { ok: true, target: { x, y }, button, doubleClick }
        }
        const selector = typeof req.selector === 'string' ? req.selector : null
        const text = typeof req.text === 'string' ? req.text : null
        if (!selector && !text) return { error: 'Provide selector, text, or x+y' }
        const res = await runJs<any>(`(() => {
          const selector = ${JSON.stringify(selector)};
          const text = ${JSON.stringify(text)};
          let el = selector ? document.querySelector(selector) : null;
          if (!el && text) {
            const q = text.toLowerCase();
            const all = Array.from(document.querySelectorAll('button, summary, a, [role="button"], [role="tab"], [role="menuitem"], label'));
            el = all.find((e) => !e.closest('[inert]') && (e.innerText || '').trim().toLowerCase().includes(q)) || null;
          }
          if (!el) return { ok: false, error: 'Target element not found' };
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const r = el.getBoundingClientRect();
          if (${JSON.stringify(button === 'left' && !doubleClick)}) {
            el.click();
          }
          return { ok: true, cx: Math.round(r.x + r.width / 2), cy: Math.round(r.y + r.height / 2) };
        })()`)
        if (!res?.ok) return res || { ok: false, error: 'Click failed' }
        if (button !== 'left' || doubleClick) {
          ctx.win.webContents.sendInputEvent({ type: 'mouseDown', x: res.cx, y: res.cy, button, clickCount: 1 })
          ctx.win.webContents.sendInputEvent({ type: 'mouseUp', x: res.cx, y: res.cy, button, clickCount: 1 })
          if (doubleClick) {
            ctx.win.webContents.sendInputEvent({ type: 'mouseDown', x: res.cx, y: res.cy, button, clickCount: 2 })
            ctx.win.webContents.sendInputEvent({ type: 'mouseUp', x: res.cx, y: res.cy, button, clickCount: 2 })
          }
        }
        return { ok: true, target: selector || text, cx: res.cx, cy: res.cy, button, doubleClick }
      }

      if (action === 'type') {
        const selector = typeof req.selector === 'string' ? req.selector : null
        const label = typeof req.label === 'string' ? req.label : null
        const text = typeof req.text === 'string' ? req.text : ''
        const clear = req.clear !== false
        const pressEnter = !!req.pressEnter
        const res = await runJs<any>(`(() => {
          const selector = ${JSON.stringify(selector)};
          const label = ${JSON.stringify(label)};
          const text = ${JSON.stringify(text)};
          const clear = ${JSON.stringify(clear)};
          let el = selector ? document.querySelector(selector) : null;
          if (!el && label) {
            const q = label.toLowerCase();
            el = Array.from(document.querySelectorAll('textarea, input')).find((e) => !e.closest('[inert]') && ((e.getAttribute('aria-label') || '').toLowerCase().includes(q) || (e.getAttribute('placeholder') || '').toLowerCase().includes(q))) || null;
          }
          if (!el) el = document.querySelector('textarea[aria-label="Prompt"], [aria-label="Prompt"]');
          if (!el) return { ok: false, error: 'Input element not found' };
          el.focus();
          const next = clear ? text : ((el.value || '') + text);
          const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) setter.call(el, next);
          else el.value = next;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true, length: next.length };
        })()`)
        if (res?.ok && pressEnter) await sendKey(ctx.win, 'Enter')
        return res
      }

      if (action === 'press_key') {
        const key = typeof req.key === 'string' ? req.key : ''
        if (!key) return { error: 'Missing key' }
        await sendKey(ctx.win, key)
        return { ok: true, key }
      }

      if (action === 'send_prompt') {
        const prompt = typeof req.prompt === 'string' ? req.prompt : ''
        if (!prompt) return { error: 'Missing prompt' }
        const runtime = req.runtime === 'agy' ? 'agy' : req.runtime === 'claude-code' ? 'claude-code' : undefined
        const waitForCompletion = req.waitForCompletion !== false
        const timeoutMs = typeof req.timeoutMs === 'number' ? Math.min(Math.max(1000, req.timeoutMs), 180000) : 90000
        const startTime = Date.now()

        if (runtime) {
          const targetLabel = runtime === 'agy' ? 'Antigravity' : 'Claude Code'
          const cur = await runJs<string>(`(document.querySelector('.runtimePicker summary')?.getAttribute('aria-label') || '')`)
          if (!cur.toLowerCase().includes(targetLabel.toLowerCase())) {
            await runJs(`(() => {
              const s = document.querySelector('.runtimePicker summary');
              if (s) s.click();
              const btn = Array.from(document.querySelectorAll('.runtimePicker button')).find((b) => (b.textContent || '').includes(${JSON.stringify(targetLabel)}));
              if (btn) btn.click();
            })()`)
            const swDeadline = Date.now() + 20000
            while (Date.now() < swDeadline) {
              await delay(300)
              const st = await runJs<any>(`(() => {
                const s = document.querySelector('.runtimePicker summary');
                const p = document.querySelector('textarea[aria-label="Prompt"], [aria-label="Prompt"]');
                const notices = Array.from(document.querySelectorAll('.notice, .note, .toast, [role="alert"], [role="status"]')).map((e) => (e.innerText || '').trim());
                return { label: s?.getAttribute('aria-label') || '', disabled: s?.getAttribute('aria-disabled') === 'true', pDisabled: !!p?.disabled, notices };
              })()`)
              if (st.notices.some((t: string) => /unavailable/i.test(t)) && !st.label.toLowerCase().includes(targetLabel.toLowerCase())) {
                return { status: 'runtime-unavailable', elapsedMs: Date.now() - startTime, runtime: st.label, notices: st.notices.map(redactSensitive) }
              }
              if (st.label.toLowerCase().includes(targetLabel.toLowerCase()) && !st.disabled && !st.pDisabled) break
            }
          }
        }

        const counts = await runJs<{ prose: number; note: number }>(`({ prose: document.querySelectorAll('.prose').length, note: document.querySelectorAll('.note.error, .note.notice').length })`)
        await runJs(`(() => {
          const el = document.querySelector('textarea[aria-label="Prompt"], [aria-label="Prompt"]');
          if (!el) throw new Error('Prompt input not found');
          el.focus();
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
          if (setter) setter.call(el, ${JSON.stringify(prompt)});
          else el.value = ${JSON.stringify(prompt)};
          el.dispatchEvent(new Event('input', { bubbles: true }));
          const sendBtn = document.querySelector('button[title*="Send"]');
          if (sendBtn && !sendBtn.disabled) sendBtn.click();
          else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        })()`)

        let status = 'sent'
        if (waitForCompletion) {
          const deadline = Date.now() + timeoutMs
          let sawBusy = false
          while (Date.now() < deadline) {
            await delay(600)
            const health = await ctx.getHealth()
            const dom = await runJs<{ stop: boolean; prose: number; note: number }>(
              `({ stop: !!document.querySelector('button[title*="Stop"]'), prose: document.querySelectorAll('.prose').length, note: document.querySelectorAll('.note.error, .note.notice').length })`,
            )
            const busyNow = (health?.active?.length || 0) > 0 || (health?.agyActive?.length || 0) > 0 || dom.stop
            if (busyNow) sawBusy = true
            if ((sawBusy && !busyNow) || (dom.prose > counts.prose && !busyNow)) {
              await delay(400)
              status = 'completed'
              break
            }
            if (!sawBusy && dom.note > counts.note && Date.now() - startTime > 3000) {
              status = 'error'
              break
            }
            if (!sawBusy && Date.now() - startTime > 12000) {
              status = 'idle-or-failed'
              break
            }
          }
          if (status === 'sent') status = 'timeout'
        }

        const snap = await runJs<any>(`(() => {
          const notices = Array.from(document.querySelectorAll('.notice, .note, .toast, .banner, [role="alert"], [role="status"]')).map((e) => (e.innerText || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 8);
          const proses = Array.from(document.querySelectorAll('.prose'));
          const replySnippet = proses.length ? (proses[proses.length - 1].innerText || '').trim().slice(0, 1500) : '';
          const usageEls = Array.from(document.querySelectorAll('.usage'));
          const usageFooter = usageEls.length ? (usageEls[usageEls.length - 1].innerText || '').trim() : null;
          const rt = document.querySelector('.runtimePicker summary')?.textContent?.trim() || null;
          return { notices, replySnippet, usageFooter, runtime: rt };
        })()`)
        return {
          status,
          elapsedMs: Date.now() - startTime,
          runtime: snap.runtime,
          replySnippet: redactSensitive(snap.replySnippet),
          usageFooter: snap.usageFooter,
          notices: (snap.notices || []).map(redactSensitive),
        }
      }

      if (action === 'console_logs') {
        const severity = typeof req.severity === 'string' ? req.severity : 'all'
        const limit = typeof req.limit === 'number' ? Math.min(Math.max(1, Math.floor(req.limit)), 100) : 40
        const filtered = ctx.consoleLogs
          .filter((c) => {
            if (severity === 'error') return c.level === 'error'
            if (severity === 'warn') return c.level === 'warning' || c.level === 'warn' || c.level === 'error'
            return true
          })
          .slice(-limit)
        return { items: filtered, total: ctx.consoleLogs.length }
      }

      if (action === 'get_bugs') {
        const findings: Array<Record<string, unknown>> = []
        for (const c of ctx.consoleLogs.filter((x) => x.level === 'error').slice(-30)) {
          findings.push({ severity: 'high', category: 'console-error', message: c.text, source: c.source, line: c.line })
        }
        const rawTelemetry = await records(ctx.diagnosticsDir).catch(() => [])
        for (const r of rawTelemetry.filter((x) => x.severity === 'error').slice(0, 20)) {
          findings.push({
            severity: r.component === 'ipc' ? 'medium' : 'high',
            category: r.component === 'ipc' ? 'ipc-failure' : 'telemetry-error',
            message: `${r.component}.${r.event}${r.method ? ' (' + r.method + ')' : ''}${r.errorCode ? ' [' + r.errorCode + ']' : ''}`,
            correlationId: r.correlationId,
          })
        }
        const ui = await runJs<any>(buildInspectScript({ region: 'all', includeInert: false, limit: 250 }))
        if (ui.layout.brokenImages > 0) {
          findings.push({ severity: 'medium', category: 'broken-images', message: `${ui.layout.brokenImages} broken image(s) detected.` })
        }
        if (ui.layout.horizontalOverflow) {
          findings.push({
            severity: 'medium',
            category: 'horizontal-overflow',
            message: `scrollWidth (${ui.layout.scrollWidth}) > clientWidth (${ui.layout.clientWidth})`,
          })
        }
        for (const it of ui.items) {
          if (it.clipped) {
            findings.push({
              severity: 'low',
              category: 'clipped-control',
              message: `${it.ref} <${it.tag}> "${it.text || it.ariaLabel || it.title || it.selector}" extends outside viewport`,
              rect: it.rect,
            })
          }
          if (it.tag === 'button' && !it.text && !it.ariaLabel && !it.title) {
            findings.push({
              severity: 'low',
              category: 'unlabeled-button',
              message: `${it.ref} button has no visible text, aria-label, or title`,
              selector: it.selector,
            })
          }
        }
        return {
          total: findings.length,
          bySeverity: {
            high: findings.filter((f) => f.severity === 'high').length,
            medium: findings.filter((f) => f.severity === 'medium').length,
            low: findings.filter((f) => f.severity === 'low').length,
          },
          findings,
        }
      }

      return { error: `Unknown live control action: ${action}` }
    } catch (err: any) {
      return { error: redactSensitive(String(err?.message || err)) }
    }
  }
}
