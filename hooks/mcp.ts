// Pure helpers: turn MCP tool names into a one-line connection summary.
import type { WatchedServer } from './servers'

export type ServerState = 'connected' | 'auth' | 'off'

// A server whose only tools are authenticate/complete_authentication is waiting for sign-in
const AUTH_TOOL = /^(authenticate|complete_authentication)$/

// `mcp__claude_ai_Notion__notion-search` -> { key: 'claude_ai_Notion', tool: 'notion-search' }
export function splitWireName(name: string): { key: string; tool: string } | undefined {
  if (!name.startsWith('mcp__')) return undefined
  const rest = name.slice(5)
  const i = rest.indexOf('__')
  if (i <= 0) return undefined
  return { key: rest.slice(0, i), tool: rest.slice(i + 2) }
}

// Status of each watched server, given the MCP tool names currently available
export function classify(
  toolNames: readonly string[],
  watched: readonly WatchedServer[],
): { label: string; state: ServerState }[] {
  const toolsByServer = new Map<string, Set<string>>()
  for (const name of toolNames) {
    const parts = splitWireName(name)
    if (!parts) continue
    const key = parts.key.toLowerCase()
    const set = toolsByServer.get(key) ?? new Set<string>()
    set.add(parts.tool)
    toolsByServer.set(key, set)
  }

  return watched.map(({ key, label }) => {
    const tools = toolsByServer.get(key.toLowerCase())
    if (!tools || tools.size === 0) return { label, state: 'off' }
    const authOnly = [...tools].every(t => AUTH_TOOL.test(t))
    return { label, state: authOnly ? 'auth' : 'connected' }
  })
}

const MARK: Record<ServerState, string> = { connected: '✓', auth: '⚠ sign in', off: '✗' }

export function summarize(states: readonly { label: string; state: ServerState }[]): string | undefined {
  if (states.length === 0) return undefined
  return `MCP: ${states.map(s => `${s.label} ${MARK[s.state]}`).join(' · ')}`
}
