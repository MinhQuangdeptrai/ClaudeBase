import type { Chat } from './state'
export function promptText(chat: Chat) {
  return [
    ...(chat.quote
      ? [
          chat.quote.text
            .split('\n')
            .map((line) => '> ' + line)
            .join('\n'),
          '',
        ]
      : []),
    chat.draft.trim(),
    ...chat.files.map((file) => '@' + JSON.stringify(file.replaceAll('\\', '/'))),
  ].join('\n')
}
