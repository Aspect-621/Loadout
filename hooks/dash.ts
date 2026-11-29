// Pure helpers for the dashboard rows and the skill list. No `$` here, so tests call them directly.
import type { Dash, Usage } from '../types'

export type Tone = 'success' | 'warning' | 'error' | undefined
export type Part = { text: string; tone?: Tone }
export type DashRow = { label: string; parts: Part[] }

// Same thresholds as statusline.sh: green under 50, yellow 50-80, red above 80.
export const pctTone = (n: number): Tone => (n > 80 ? 'error' : n >= 50 ? 'warning' : 'success')

const pct = (v: string): Part | undefined => (v === '' ? undefined : { text: `${v}%`, tone: pctTone(Number(v)) })

export function timer(d: Dash, nowMs: number): Part | undefined {
  if (d.cold) return { text: 'expired', tone: 'error' }
  if (d.expiresAt === '') return undefined
  const left = Number(d.expiresAt) - Math.floor(nowMs / 1000)
  if (left <= 0) return { text: 'expired', tone: 'error' }
  const two = (n: number) => String(n).padStart(2, '0')
  const text =
    left >= 3600
      ? `${Math.floor(left / 3600)}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`
      : `${two(Math.floor(left / 60))}:${two(left % 60)}`
  return { text, tone: left < 300 ? 'error' : left < 600 ? 'warning' : 'success' }
}

const folder = (dir: string) => dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? ''

/** The dashboard as labelled rows; a row with nothing to show is left out. */
export function dashRows(d: Dash | null, mcp: string, nowMs: number): DashRow[] {
  const rows: DashRow[] = []
  const add = (label: string, parts: (Part | undefined)[]) => {
    const kept = parts.filter((p): p is Part => p !== undefined)
    if (kept.length > 0) rows.push({ label, parts: kept })
  }
  if (mcp !== '') add('MCP', [{ text: mcp.replace(/^MCP: /, ''), tone: mcp.includes('✗') ? 'warning' : undefined }])
  if (d === null) return rows
  add('Model', [d.model === '' ? undefined : { text: d.effort ? `${d.model}:${d.effort}` : d.model }])
  const cache = d.cache === '' ? undefined : { text: `  Cache ${d.cache}%` }
  add('Context', [pct(d.ctx), cache])
  add('Timer', [timer(d, nowMs)])
  const week = pct(d.week)
  add('Usage', [pct(d.session), d.session ? { text: ' session' } : undefined, week && { text: ' · ' }, week, week && { text: ' week' }])
  add('PWD', [d.dir === '' ? undefined : { text: folder(d.dir) }, d.git ? { text: `  Git ${d.git}` } : undefined])
  return rows
}

/** "12× · 2d" for a skill's usage; '' when never used. */
export function usageLabel(u: Usage | undefined, nowMs: number): string {
  if (!u || u.count === 0) return ''
  if (u.last === 0) return `${u.count}×`
  const mins = Math.max(0, Math.floor((nowMs - u.last) / 60000))
  const ago = mins < 60 ? `${mins}m` : mins < 1440 ? `${Math.floor(mins / 60)}h` : `${Math.floor(mins / 1440)}d`
  return `${u.count}× · ${ago}`
}

export const matches = (query: string, name: string, description: string) => {
  const q = query.trim().toLowerCase()
  return q === '' || name.toLowerCase().includes(q) || description.toLowerCase().includes(q)
}

/** Usage counted under a typed or Skill-tool name, merged with a seed; seed is added once. */
export function mergeUsage(a: Record<string, Usage>, b: Record<string, Usage>): Record<string, Usage> {
  const out = { ...a }
  for (const [name, u] of Object.entries(b)) {
    const had = out[name]
    out[name] = { count: (had?.count ?? 0) + u.count, last: Math.max(had?.last ?? 0, u.last) }
  }
  return out
}
