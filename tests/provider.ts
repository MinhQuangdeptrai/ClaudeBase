import { randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'

export function respond(
  res: ServerResponse,
  write: string | undefined,
  answer = 'Fixture response ✓ ',
  request?: { name: string; input: object },
) {
  const tool =
    request || (write ? { name: 'Write', input: { file_path: write, content: 'Hello 東京' } } : undefined)
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
  function frame(type: string, payload: object) {
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...payload }) + '\n\n')
  }
  frame('message_start', {
    message: {
      id: 'msg_' + randomUUID(),
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-4-6',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 15, output_tokens: 1 },
    },
  })
  frame('content_block_start', {
    index: 0,
    content_block: tool
      ? { type: 'tool_use', id: 'toolu_' + randomUUID(), name: tool.name, input: {} }
      : { type: 'text', text: '' },
  })
  frame('content_block_delta', {
    index: 0,
    delta: tool
      ? {
          type: 'input_json_delta',
          partial_json: JSON.stringify(tool.input),
        }
      : { type: 'text_delta', text: answer },
  })
  frame('content_block_stop', { index: 0 })
  frame('message_delta', {
    delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null },
    usage: { output_tokens: 12 },
  })
  frame('message_stop', {})
  res.end()
}
