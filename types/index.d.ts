export type SkillRow = { name: string; group: string; description: string }
export type Usage = { count: number; last: number }
export type Tab = 'all' | 'fav' | 'recent' | 'most'
/** What statusline.sh writes to ~/.claude/loadout/<session_id>.json (strings as the script has them). */
export type Dash = {
  model: string
  effort: string
  ctx: string
  cache: string
  cold: boolean
  expiresAt: string
  session: string
  week: string
  dir: string
  git: string
}

declare module 'claude-code' {
  interface PluginState {
    'loadout': {
      skills: Shaped<SkillRow[]>
      checked: Shaped<string[]>
      turnedOff: Shaped<string[]>
      expanded: Shaped<string[]>
      favorites: Shaped<string[]>
      collapsed: Shaped<string[]>
      usage: Shaped<Record<string, Usage>>
      tab: Shaped<Tab>
      query: Shaped<string>
      isOpen: Shaped<boolean>
      dash: Shaped<Dash | null>
      mcp: Shaped<string>
      now: Shaped<number>
    }
  }
}
