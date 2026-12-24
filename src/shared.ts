export interface Session {
  snippet?: string
  hit?: string

  id: string
  title: string
  time: number
}
export interface Entry {
  runtime?: 'claude' | 'agy'
  origin?: string
  uuid?: string
  buffered?: boolean
  archived?: boolean
  progress?: boolean
  end?: { status: 'done' | 'failed' | 'stopped'; duration?: number }
  kind: 'user' | 'assistant' | 'tool' | 'result' | 'error' | 'notice'
  text: string
  tool?: string
  toolId?: string
  patch?: string
  delta?: { plus: number; minus: number }
  failed?: boolean
  parent?: string
  agentId?: string
  at?: number
  messageId?: string
  ultra?: boolean
  model?: string
  pictures?: Picture[]
}
export interface Picture {
  url?: string
  thumb?: string
  message?: string
  index?: number
  name?: string
}
export interface History {
  swarmRequest?: import('./swarm').SwarmRequestState
  link?: import('./continuity').Link
  entries: Entry[]
  more: boolean
  next: number
  total?: Usage
}
export interface FileBatch {
  cwd: string
  paths: string[]
  reset?: boolean
  index?: boolean
  failed?: boolean
}
export interface Change {
  plus?: number
  minus?: number
  patch?: string
  old?: string
  binary?: boolean
  path: string
  status: string
}
export interface Git {
  base?: string
  head?: string
  branch: string
  changes: Change[]
  note?: string
}
export interface Detection {
  path: string
  version: string
  error?: string
}
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export interface Run {
  contextOptions?: import('./continuity').ContextOptions
  panels?: boolean
  side?: boolean
  manager?: boolean
  cwd: string
  id: string
  resume: boolean
  prompt: string
  model: string
  mode: 'manual' | 'plan' | 'acceptEdits' | 'bypassPermissions' | 'dontAsk' | 'auto'
  thinking?: 'adaptive' | 'disabled'
  effort?: Effort
  ultracode?: boolean
  images?: { media_type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'; data: string }[]
}
export type ContextRow = {
  id?: string
  name: string
  tokens: number
  kind: 'used' | 'free' | 'buffer' | 'deferred'
}
export interface Usage {
  roundTrips?: number
  apiDuration?: number
  models?: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>
  costScope?: 'query estimate' | 'resumed cumulative estimate'
  retries?: number
  observedAgents?: number
  breakdown?: ContextRow[]
  compact?: { trigger: 'manual' | 'auto'; before: number; after?: number; at: number }
  input?: number
  output?: number
  cacheRead?: number
  cacheWrite?: number
  cost?: number
  duration?: number
  context?: number
  limit?: number
}
export interface Approval {
  requestId: string
  tool: string
  input: Record<string, unknown>
  reason?: string
}
export interface AgentInfo {
  id: string
  parentAgent?: string
  toolId?: string
  status: string
  role?: string
  name?: string
  description: string
  prompt?: string
  at: number
  model?: string
  last?: string
  result?: string
  tokens?: number
  calls?: number
  duration?: number
}
export type EventData =
  | {
      type: 'panel'
      token: string
      command: Extract<import('./panel-tools').PanelCommand, { panel: string }>
    }
  | { type: 'agent'; agent: AgentInfo }
  | { type: 'review'; value: Git }
  | { type: 'waiting'; value: boolean }
  | { type: 'permission'; value: string }
  | { type: 'entry'; entry: Entry }
  | { type: 'delta'; text: string }
  | { type: 'approval'; approval: Approval }
  | { type: 'resolved'; requestId: string }
  | {
      type: 'init'
      model: string
      commands: string[]
      mcp: string[]
      skills: string[]
      permission?: string
      effort?: string | null
      ultra?: boolean
    }
  | { type: 'end'; status: 'done' | 'stopped' | 'failed'; usage?: Usage; error?: string }
export type RunEvent = EventData & { id: string }
