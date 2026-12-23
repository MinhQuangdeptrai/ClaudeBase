export const isDesktopTool = (s?: string) => /^mcp__deskdive__/i.test(s || '')
export function deskRegistered(server?: string, tools: string[] = []) {
  return (
    server === 'connected' &&
    ['desktop_act', 'desktop_observe', 'session_status', 'session_stop'].every((name) =>
      tools.includes('mcp__deskdive__' + name),
    )
  )
}
export function deskError(text: string) {
  if (/paused|physical takeover|confirm.action/i.test(text))
    return 'DeskDive paused. Check its local confirmation or resume physically before a new turn.'
  if (/deny rule|no such tool|not available/i.test(text))
    return 'DeskDive tools unavailable for this turn. Authorize a new message and check CLI permission rules.'
  if (/permission|denied|rejected/i.test(text))
    return 'DeskDive permission declined or expired. Review CLI permissions and the local safety prompt.'
  if (/unknown variant|expected|schema|invalid (input|params)/i.test(text))
    return 'DeskDive rejected the arguments. Use the registered tool schema and a fresh observation.'
  if (/auth|401|403/i.test(text))
    return 'DeskDive Authentication failed. Check the CLI account and MCP configuration.'
  if (/closed|transport|not connected|disconnect|timed out/i.test(text))
    return 'DeskDive transport lost. Check the local process before authorizing another turn.'
  return 'DeskDive request failed. Review the tool result in Activity and check the local session before retrying.'
}
export function desktopPhase(
  authorized: boolean,
  running: boolean,
  initialized: boolean,
  verified: boolean,
  calling: boolean,
  failed: boolean,
) {
  if (authorized && !running) return 'Authorized'
  if (failed) return 'Failed'
  if (!authorized) return 'Disconnected'
  if (!initialized) return 'Connecting'
  if (!verified) return 'Failed'
  return calling ? 'Active' : 'Connected'
}
