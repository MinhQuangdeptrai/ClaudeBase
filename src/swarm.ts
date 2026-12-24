export type SwarmRequestState = 'running' | 'done' | 'stopped' | 'failed' | 'interrupted'

export function hasSwarmCommand(commands: unknown): boolean {
  return Array.isArray(commands) && commands.some((entry) => entry?.name === 'swarm')
}

export function swarmComposerCommand(draft: string) {
  const command = /^\/swarm(?:\s+([\s\S]*))?$/i.exec(draft.trim())
  if (!command) return
  const task = command[1]?.trim() || ''
  return task.toLowerCase() === 'board' || !task
    ? { kind: 'board' as const }
    : { kind: 'task' as const, task }
}

export function swarmPrompt(task: string) {
  return '/swarm ' + task
}

export const NATIVE_SWARM_BOARD_KEY = '\x1bs'

// Antigravity 1.6.3 advertises the local shortcut in the native Swarm status row
// after attaching to a board. The general editor footer can appear earlier.
export function nativeAgyBoardHint(line: string | undefined) {
  return /\bSwarm\(.+\)\s+.* · alt\+s board(?:\s|$)/i.test(line || '')
}
