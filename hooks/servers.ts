// Which MCP servers the status line watches, in display order.
// To turn one on or off, add or remove the `//` at the start of its line, then save.
// `key` is the server part of its tool names (mcp__<key>__<tool>); `label` is what's shown.

export type WatchedServer = { key: string; label: string }

export const WATCHED: WatchedServer[] = [
  { key: 'Roblox_Studio', label: 'Roblox' },
  { key: 'claude_ai_Notion', label: 'Notion' },
  // { key: 'claude_ai_Gmail', label: 'Gmail' },
  // { key: 'claude_ai_Google_Calendar', label: 'Calendar' },
  // { key: 'claude_ai_Google_Drive', label: 'Drive' },
  // { key: 'claude_ai_Claude_Docs', label: 'Claude Docs' },
]
