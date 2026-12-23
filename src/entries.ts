import type { Entry } from './shared.js'
import { redact } from './redact.js'

const truncation = '\n[Preview shortened. See the original in Claude Code.]'
export function display(value: string, limit = 96 * 1024) {
  return value.length > limit ? redact(value.slice(0, limit)) + truncation : redact(value)
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Search all chat text, independently of preview limits. Never stringify a
// tool invocation, its output or attached binary data to search a conversation.
export function containsText(body: unknown, needle: string) {
  const content = record(body) ? body.content : body
  const matches = (value: unknown) =>
    typeof value === 'string' &&
    value.toLowerCase().includes(needle) &&
    redact(value).toLowerCase().includes(needle)
  return Array.isArray(content)
    ? content.some((block) => record(block) && block.type === 'text' && matches(block.text))
    : matches(content)
}

function resultText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value))
    return value
      .filter(record)
      .map((block) => {
        if (block.type === 'text' && typeof block.text === 'string') return block.text
        return '[Non-text result]'
      })
      .join('\n')
  return ''
}

// The SDK attaches one tool_use_result to a user message. Never distribute
// one patch across multiple result IDs or fall back to a whole-turn Git total.
function delta(value: unknown, result: Entry) {
  if (!record(value) || typeof value.filePath !== 'string') return
  if (value.type === 'create' && typeof value.content === 'string') {
    const text = value.content
    const plus = (text.match(/\n/g)?.length ?? 0) + (text && !text.endsWith('\n') ? 1 : 0)
    if (plus && text.length + plus <= 524288) {
      const lines = text.replace(/\r?\n$/, '').split(/\r?\n/)
      result.patch = redact(
        '@@ -0,0 +1,' +
          plus +
          ' @@\n+' +
          lines.join('\n+') +
          (text.endsWith('\n') ? '\n' : '\n\\ No newline at end of file\n'),
      )
    }
    return { plus, minus: 0 }
  }
  if (!Array.isArray(value.structuredPatch) || !value.structuredPatch.length) return
  let patch = '',
    preview = true
  let plus = 0,
    minus = 0
  for (const hunk of value.structuredPatch) {
    if (!record(hunk) || !Array.isArray(hunk.lines)) return
    const { oldStart, oldLines, newStart, newLines } = hunk
    if (
      ![oldStart, oldLines, newStart, newLines].every(
        (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0,
      )
    )
      preview = false
    if (preview) patch += '@@ -' + oldStart + ',' + oldLines + ' +' + newStart + ',' + newLines + ' @@\n'
    for (const line of hunk.lines) {
      if (typeof line !== 'string') return
      if (patch.length + line.length > 524288) preview = false
      if (preview) patch += line + '\n'
      if (line.startsWith('+')) plus++
      if (line.startsWith('-')) minus++
    }
  }
  if (preview && (plus || minus)) result.patch = redact(patch)
  if (plus || minus) return { plus, minus }
}
export function entries(message: {
  tool_use_result?: unknown
  origin?: unknown
  type: 'user' | 'assistant' | 'system'
  parent_tool_use_id?: unknown
  message: unknown
}): Entry[] {
  const { type, parent_tool_use_id, message: body } = message
  // Native task completion notices can appear as user-role messages in the
  // transcript. The live task events already describe their lifecycle.
  if (
    type === 'user' &&
    record(message.origin) &&
    message.origin.kind === 'task-notification' &&
    message.origin.producer === 'session-task'
  )
    return []
  const parent = typeof parent_tool_use_id === 'string' ? parent_tool_use_id : undefined
  const role = type === 'system' ? 'notice' : type
  const content = record(body) ? body.content : body
  // Claude Code inserts this placeholder when resuming an interrupted turn.
  if (type === 'assistant' && record(body) && body.model === '<synthetic>') {
    const single = Array.isArray(content) && content.length === 1 ? content[0]?.text : content
    if (single === 'No response requested.') return []
  }
  if (typeof content === 'string') return content ? [{ kind: role, text: redact(content), parent }] : []
  const items: Entry[] = []
  if (!Array.isArray(content)) return items
  for (const block of content) {
    if (!record(block)) continue
    let entry: Entry
    if (block.type === 'text' && typeof block.text === 'string') {
      entry = { kind: role, text: redact(block.text) }
    } else if (block.type === 'image' || block.type === 'document') {
      entry = { kind: role, text: block.type === 'image' ? '[Attached image]' : '[Attached document]' }
    } else if (block.type === 'tool_use' && typeof block.name === 'string' && typeof block.id === 'string') {
      entry = {
        kind: 'tool',
        tool: display(block.name, 256),
        toolId: block.id,
        text: redact(JSON.stringify(block.input ?? {}, null, 2)),
      }
    } else if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
      entry = {
        kind: 'result',
        toolId: block.tool_use_id,
        failed: block.is_error === true,
        text: redact(resultText(block.content)),
      }
    } else continue // Do not expose hidden thinking, signatures, or unknown blocks.
    items.push({ ...entry, parent })
  }
  if (message.tool_use_result) {
    const results = items.filter((e) => e.kind === 'result')
    if (results.length === 1 && !results[0].failed)
      results[0].delta = delta(message.tool_use_result, results[0])
  }
  return items
}
