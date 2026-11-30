import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Dash, SkillRow, Tab, Usage } from '../types'
import { dashRows, matches, mergeUsage, usageLabel } from './dash'
import { classify, summarize } from './mcp'
import { WATCHED } from './servers'

const PANE = 'loadout'
const TITLE = 'Loadout'
const TOP = 10 // rows in Recent and Most used
const MCP_POLL_MS = 10_000

// $.store keys: kept across sessions.
const K = { isOpen: 'isOpen', usage: 'usage', favorites: 'favorites', collapsed: 'collapsed', seeded: 'seeded-2' } // seeded-2: v0.2.0 set "seeded" without reading the seed

// $.state is per session: checks, open descriptions, search and tab reset every session.
const skills = atom({ plugin: 'loadout', key: 'skills' } as const, [], { shape: 'skills-1' })
const checked = atom({ plugin: 'loadout', key: 'checked' } as const, [], { shape: 'checked-1' })
const turnedOff = atom({ plugin: 'loadout', key: 'turnedOff' } as const, [], { shape: 'off-1' })
const expanded = atom({ plugin: 'loadout', key: 'expanded' } as const, [], { shape: 'exp-1' })
const favorites = atom({ plugin: 'loadout', key: 'favorites' } as const, [], { shape: 'fav-1' })
const collapsed = atom({ plugin: 'loadout', key: 'collapsed' } as const, [], { shape: 'col-1' })
const usage = atom({ plugin: 'loadout', key: 'usage' } as const, {}, { shape: 'usage-1' })
const tab = atom({ plugin: 'loadout', key: 'tab' } as const, 'all', { shape: 'tab-1' })
const query = atom({ plugin: 'loadout', key: 'query' } as const, '', { shape: 'q-1' })
const isOpen = atom({ plugin: 'loadout', key: 'isOpen' } as const, false, { shape: 'open-1' })
const dash = atom({ plugin: 'loadout', key: 'dash' } as const, null, { shape: 'dash-1' })
const mcp = atom({ plugin: 'loadout', key: 'mcp' } as const, '', { shape: 'mcp-1' })
const now = atom({ plugin: 'loadout', key: 'now' } as const, 0, { shape: 'now-1' })

const GROUP_LABEL: Record<string, string> = {
  userSettings: 'Personal',
  projectSettings: 'Project',
  policySettings: 'Organization',
  'built-in': 'Built-in',
  syncedSkills: 'Account',
  mcp: 'MCP',
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'fav', label: '★' },
  { id: 'recent', label: 'Recent' },
  { id: 'most', label: 'Most used' },
]

const toggle = (list: string[], name: string) =>
  list.includes(name) ? list.filter(n => n !== name) : [...list, name]

const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])
const asUsage = (v: unknown): Record<string, Usage> => (v && typeof v === 'object' ? (v as Record<string, Usage>) : {})

// Skill names come from the context's skill listing; descriptions from the "/" menu.
async function loadSkills($: EngineInterface) {
  const [report, commands] = await Promise.all([$.session.usage({ breakdown: 'summary' }), $.command.list()])
  const describe = new Map(commands.map(c => [c.name, c.description]))
  const listed = report.context.breakdown?.skills?.skillFrontmatter ?? []
  const rows: SkillRow[] = listed.map(s => ({
    name: s.name,
    group: s.pluginName ?? GROUP_LABEL[s.source] ?? s.source,
    description: describe.get(s.name) || 'No description.',
  }))
  rows.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
  await update($, skills, () => rows)
}

// The folder statusline.sh and backfill.py write to: $HOME/.claude/loadout (bash's $HOME is USERPROFILE on Windows).
async function panelDir($: EngineInterface) {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  return home ? `${home}/.claude/loadout` : undefined
}

// $.store is shared by every open session: change the stored value, never write back a session's old copy.
async function changeStored<T>($: EngineInterface, key: string, parse: (v: unknown) => T, fn: (v: T) => T): Promise<T> {
  const value = fn(parse(await $.store.get(key)))
  await $.store.set(key, value)
  return value
}

// Persisted values into this session's state; past usage from scripts/backfill.py merged once.
async function loadSaved($: EngineInterface) {
  let saved = asUsage(await $.store.get(K.usage))
  const dir = await panelDir($)
  if ((await $.store.get(K.seeded)) !== true && dir) {
    try {
      const seed = asUsage(JSON.parse(await $.fs.read(`${dir}/usage-seed.json`)))
      // shortcut: flag set before the merge; two sessions starting in the same instant could still both merge
      await $.store.set(K.seeded, true)
      saved = await changeStored($, K.usage, asUsage, u => mergeUsage(u, seed))
    } catch {
      // no seed file yet (backfill not run): try again next session
    }
  }
  await update($, usage, () => saved)
  const favs = asList(await $.store.get(K.favorites))
  const cols = asList(await $.store.get(K.collapsed))
  await update($, favorites, () => favs)
  await update($, collapsed, () => cols)
}

async function recordUse($: EngineInterface, name: string) {
  const at = await $.clock.now()
  const u = await changeStored($, K.usage, asUsage, old => mergeUsage(old, { [name]: { count: 1, last: at } }))
  await update($, usage, () => u)
}

// statusline.sh mirrors its fields per session; the session id is the transcript's file name.
async function readDash($: EngineInterface) {
  const id = (await $.session.info()).transcriptPath.split(/[\\/]/).pop()?.replace(/\.jsonl$/, '')
  const dir = await panelDir($)
  if (!dir || !id) return
  try {
    const text = await $.fs.read(`${dir}/${id}.json`)
    if (text === lastDashText) return
    lastDashText = text
    const d = JSON.parse(text) as Dash
    await update($, dash, () => d)
  } catch (err) {
    // status line has not run yet for this session; say why once, so a wrong path is visible
    if (!dashFailLogged) $.ui.log(`loadout: no dashboard file yet (${dir}/${id}.json): ${err}`)
    dashFailLogged = true
  }
}
let dashFailLogged = false
let lastDashText = ''

// A pane opened unasked waits undrawn on a narrow terminal (under 110-144 columns).
async function isDrawn($: EngineInterface) {
  return (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)
}

async function openPane($: EngineInterface) {
  await update($, isOpen, () => true)
  await $.store.set(K.isOpen, true)
  await readDash($)
  const opened = await $.ui.open({ id: PANE, title: TITLE })
  if (opened.isPlaced) $.ui.status(undefined) // MCP line moves into the panel; an undrawn pane keeps it below
  return opened
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({ name: 'loadout', description: 'Show or hide Loadout (dashboard and skills)' })
    void loadSaved($).catch(err => $.ui.log(`loadout: could not load saved data: ${err}`))
    void loadSkills($).catch(err => $.ui.log(`loadout: could not list skills: ${err}`))

    const refreshMcp = async () => {
      const names: string[] = []
      try {
        for (const t of await $.tool.list()) if (t.mcp) names.push(t.name)
      } catch {}
      try {
        const report = await $.session.usage({ breakdown: 'summary' })
        for (const t of report.context.breakdown?.mcpTools ?? []) names.push(t.name)
      } catch {}
      const text = summarize(classify(names, WATCHED)) ?? ''
      await update($, mcp, () => text)
      $.ui.status((await isDrawn($)) ? undefined : text || undefined)
    }
    void refreshMcp()
    $.clock.every(MCP_POLL_MS, () => void refreshMcp())

    // Timer ticks every second, and the dashboard file only matters while the panel shows it.
    $.clock.every(1000, async () => {
      if (!(await read($, isOpen))) return
      const t = await $.clock.now()
      await update($, now, () => t)
      await readDash($)
    })

    if ((await $.store.get(K.isOpen)) === true) await openPane($)

    return result
  })

  on('command.run', { command: 'loadout' }, async $ => {
    if (await isDrawn($)) {
      await $.ui.close({ id: PANE })
      return { text: 'Loadout closed.' }
    }
    await loadSkills($) // refresh: skills installed mid-session show up
    const opened = await openPane($)
    // Say why instead of claiming it opened: the person otherwise sees nothing at all.
    if (!opened.isPlaced) return { text: `Loadout is open but Claude Code did not draw it: ${opened.reason}` }

    return { text: 'Loadout opened.' }
  })

  // Closed by the command, the close mark or Esc: remember it, and give the bar back.
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      await update($, isOpen, () => false)
      if (e.origin.kind !== 'unload') await $.store.set(K.isOpen, false)
      const text = await read($, mcp)
      $.ui.status(text || undefined)
    }

    return next(e)
  })

  // The bar under the prompt hides while the panel shows it; statusline.sh still runs.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (!(await read($, isOpen)) || !(await isDrawn($))) return next(e)
    const { Box } = $.ui.resolve(e)

    return <Box />
  })

  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    void recordUse($, e.skill)

    return next(e)
  })

  // Context rides with each prompt: a system-prompt change would not reach a running thread.
  on('prompt.submit', async ($, e, next) => {
    if (e.command) {
      if (!(await read($, skills)).some(s => s.name === e.command?.name)) return next(e)
      void recordUse($, e.command.name)
    }

    const on_ = await read($, checked)
    const off = await read($, turnedOff)
    if (on_.length === 0 && off.length === 0) return next(e)

    const notes: string[] = []
    if (on_.length > 0) {
      notes.push(
        `The user switched these skills on in the side panel for this session: ${on_.map(n => '/' + n).join(', ')}. ` +
          `If a skill's instructions are not already in this conversation, load it with the Skill tool before answering, then follow it.`,
      )
    }
    if (off.length > 0) {
      // Repeated every prompt like the on-note, so it outlasts long chats and compaction; re-checking removes it.
      notes.push(`The user switched these skills off in the side panel: ${off.map(n => '/' + n).join(', ')}. Stop following them.`)
    }

    return next({ ...e, context: [...(e.context ?? []), notes.join('\n')] })
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const rows = await read($, skills)
    const on_ = await read($, checked)
    const off = await read($, turnedOff)
    const open = await read($, expanded)
    const favs = await read($, favorites)
    const cols = await read($, collapsed)
    const used = await read($, usage)
    const current = await read($, tab)
    const q = await read($, query)
    const t = (await read($, now)) || (await $.clock.now())
    const d = await read($, dash)
    const board = dashRows(d, await read($, mcp), t)

    const check = async (name: string) => {
      const wasOn = (await read($, checked)).includes(name)
      await update($, checked, list => toggle(list, name))
      // Off-note only for a skill that was on; re-checking cancels a pending one.
      await update($, turnedOff, list => (wasOn ? [...list.filter(n => n !== name), name] : list.filter(n => n !== name)))
    }
    const uncheckAll = async () => {
      const was = await read($, checked)
      await update($, turnedOff, list => [...new Set([...list, ...was])])
      await update($, checked, () => [])
    }
    const star = async (name: string) => {
      const f = await changeStored($, K.favorites, asList, list => toggle(list, name))
      await update($, favorites, () => f)
    }
    const fold = async (group: string) => {
      const c = await changeStored($, K.collapsed, asList, list => toggle(list, group))
      await update($, collapsed, () => c)
    }

    const row = (r: SkillRow) => (
      <Box key={'r:' + r.name} flexDirection="column">
        <Box flexDirection="row">
          <Button key={'c:' + r.name} plain label={on_.includes(r.name) ? '[/]' : '[ ]'} onPress={() => check(r.name)} />
          {/* keyed Box: the hover covers the star alone. Hover recolors the glyph instead of painting a
              background: fonts without ★ (Windows Terminal's Cascadia) draw it off its cell, so a cell
              background never lines up with it. */}
          <Box key={'fb:' + r.name}>
            <Button key={'f:' + r.name} plain hover={{ color: 'warning', bold: true }} onPress={() => star(r.name)}>
              {favs.includes(r.name) ? <Text color="warning"> ★ </Text> : <Text dimColor> ☆ </Text>}
            </Button>
          </Box>
          <Text>{r.name} </Text>
          <Button
            key={'d:' + r.name}
            plain
            label={open.includes(r.name) ? '▾' : '▸'}
            onPress={() => update($, expanded, list => toggle(list, r.name))}
          />
          <Text dimColor> {usageLabel(used[r.name], t)}</Text>
        </Box>
        {open.includes(r.name) && (
          <Box paddingLeft={6}>
            <Text dimColor>{r.description}</Text>
          </Box>
        )}
      </Box>
    )

    const found = rows.filter(r => matches(q, r.name, r.description))
    const byCount = (a: SkillRow, b: SkillRow) => (used[b.name]?.count ?? 0) - (used[a.name]?.count ?? 0)
    const byLast = (a: SkillRow, b: SkillRow) => (used[b.name]?.last ?? 0) - (used[a.name]?.last ?? 0)

    let list
    if (rows.length === 0) {
      list = <Text dimColor>Loading skills... (run /loadout again if this stays)</Text>
    } else if (current === 'all') {
      const groups = [...new Set(found.map(r => r.group))]
      list = groups.map(group => {
        const members = found.filter(r => r.group === group)
        const isFolded = q.trim() === '' && cols.includes(group) // a search shows every match
        return (
          <Box key={'g:' + group} flexDirection="column" marginTop={1}>
            <Button key={'h:' + group} plain onPress={() => fold(group)}>
              {isFolded ? '▸ ' : '▾ '}
              <Text bold>{group}</Text> <Text dimColor>({members.length})</Text>
            </Button>
            {!isFolded && members.map(row)}
          </Box>
        )
      })
    } else {
      const picked =
        current === 'fav'
          ? found.filter(r => favs.includes(r.name))
          : current === 'recent'
            ? found.filter(r => (used[r.name]?.last ?? 0) > 0).sort(byLast).slice(0, TOP)
            : found.filter(r => (used[r.name]?.count ?? 0) > 0).sort(byCount).slice(0, TOP)
      const empty =
        current === 'fav' ? 'No favorites yet: press ☆ on a skill.' : q ? 'No matches.' : 'No skill used yet.'
      list = (
        <Box flexDirection="column" marginTop={1}>
          {picked.length === 0 ? <Text dimColor>{empty}</Text> : picked.map(row)}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {board.map(b => (
          <Box key={'b:' + b.label} flexDirection="row">
            <Text dimColor>{b.label.padEnd(9)}</Text>
            {b.parts.map(p => (
              <Text color={p.tone}>{p.text}</Text>
            ))}
          </Box>
        ))}
        {d === null && <Text dimColor>Waiting for the status line's numbers...</Text>}
        <Box marginTop={1}>
          <Input
            key="q"
            placeholder="Search name or description"
            value={q}
            onInput={v => void update($, query, () => v)}
            onSubmit={v => void update($, query, () => v)}
          />
        </Box>
        {/* Enter empties the field but the filter stays: show what is filtering, and a way out. */}
        {q.trim() !== '' && (
          <Box flexDirection="row">
            <Text dimColor>Matches for "{q.trim()}" </Text>
            <Button key="clearq" plain label="· clear search" onPress={() => update($, query, () => '')} />
          </Box>
        )}
        <Box flexDirection="row">
          {TABS.map(x => (
            <Button
              key={'t:' + x.id}
              label={x.label}
              variant={x.id === current ? 'primary' : undefined}
              onPress={() => update($, tab, () => x.id)}
            />
          ))}
        </Box>
        <Box flexDirection="row">
          <Text dimColor>{on_.length} on </Text>
          {on_.length > 0 && <Button key="none" plain label="· uncheck all" onPress={uncheckAll} />}
        </Box>
        {/* Unchecking can't erase what Claude already read: say so where it happens. */}
        {off.length > 0 && (
          <Text dimColor>{`Off: ${off.map(n => '/' + n).join(', ')} · Claude is told to stop. What it already read stays in this chat.`}</Text>
        )}
        {list}
      </Box>
    )
  })
}
