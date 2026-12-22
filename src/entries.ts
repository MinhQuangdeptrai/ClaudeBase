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

export function entries(message: {
  type: 'user' | 'assistant' | 'system'
  parent_tool_use_id?: unknown
  message: unknown
}): Entry[] {
  const { type, parent_tool_use_id, message: body } = message
  const parent = typeof parent_tool_use_id === 'string' ? parent_tool_use_id : undefined
  const role = type === 'system' ? 'notice' : type
  const content = record(body) ? body.content : body
  if (typeof content === 'string') return content ? [{ kind: role, text: display(content), parent }] : []
  const items: Entry[] = []
  if (!Array.isArray(content)) return items
  let size = 0
  for (const block of content) {
    if (!record(block)) continue
    if (size >= 128 * 1024 || items.length >= 100) {
      items.push({ kind: 'notice', text: truncation })
      break
    }
    let entry: Entry
    if (block.type === 'text' && typeof block.text === 'string') {
      entry = { kind: role, text: display(block.text) }
    } else if (block.type === 'image' || block.type === 'document') {
      entry = { kind: role, text: block.type === 'image' ? '[Attached image]' : '[Attached document]' }
    } else if (
      block.type === 'tool_use' &&
      typeof block.name === 'string' &&
      typeof block.id === 'string'
    ) {
      entry = {
        kind: 'tool',
        tool: display(block.name, 256),
        toolId: block.id,
        text: display(JSON.stringify(block.input ?? {}, null, 2)),
      }
    } else if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
      entry = {
        kind: 'result',
        toolId: block.tool_use_id,
        failed: block.is_error === true,
        text: display(resultText(block.content)),
      }
    } else continue // Do not expose hidden thinking, signatures, or unknown blocks.
    size += entry.text.length
    items.push({ ...entry, parent })
  }
  return items
}
