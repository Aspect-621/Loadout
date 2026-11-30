import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'loadout',
  component: 'Pane',
  requestId: 'loadout',
  props: {
    title: 'Loadout',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

const DASH = {
  model: 'Opus', effort: 'medium', ctx: '14', cache: '97', cold: false, expiresAt: '',
  session: '16', week: '63', dir: 'C:/x/GitHub', git: '',
}

// Each hook here stands for the engine: a call on `$` is answered `{ value }`.
// `wide: false` is a narrow terminal, where an unasked pane waits undrawn.
function engine(on: any, store: Record<string, unknown> = {}, wide = true) {
  const panes: any[] = []
  const status: (string | undefined)[] = []
  const placing = { wide }
  on('command.register', () => ({ value: { command: 'loadout' } }))
  on('ui.open', (_: unknown, e: any) => {
    const placed = placing.wide
    panes.splice(0, panes.length, { id: e.id, title: e.title, isShown: placed, isFocused: false, isPlaced: placed })
    return { value: placed ? { isPlaced: true } : { isPlaced: false, reason: 'needs 144 columns, has 90' } }
  })
  on('ui.close', () => (panes.splice(0), {}))
  on('ui.panes', () => ({ value: [...panes] }))
  on('ui.status', (_: unknown, e: any) => (status.push(e.text), { value: undefined }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('clock.every', () => ({ value: undefined }))
  on('store.get', (_: unknown, e: any) => ({ value: store[e.key] }))
  on('store.set', (_: unknown, e: any) => ((store[e.key] = e.value), { value: undefined }))
  on('session.info', () => ({ value: { transcriptPath: '/p/s1.jsonl' } }))
  on('env.get', (_: unknown, e: any) => ({ value: e.name === 'USERPROFILE' ? '/home' : undefined }))
  on('fs.read', (_: unknown, e: any) => {
    const path = String(e.path).split(String.fromCharCode(92)).join('/')
    if (path.endsWith('/loadout/s1.json')) return { value: JSON.stringify(DASH) }
    if (path.endsWith('usage-seed.json')) return { value: JSON.stringify({ planner: { count: 4, last: 1 } }) }
    return { deny: 'no such file' }
  })
  on('tool.list', () => ({ value: [{ name: 'mcp__claude_ai_Notion__notion-search', mcp: true }] }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('command.list', () => ({
    value: [
      { name: 'mattpocock-skills:grilling', description: 'Grill the user about a plan.', source: 'plugin' },
      { name: 'planner', description: 'Writes a plan first.', source: 'user' },
    ],
  }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        window: 1,
        breakdown: {
          mcpTools: [],
          skills: {
            totalSkills: 2,
            includedSkills: 2,
            skillFrontmatter: [
              { name: 'mattpocock-skills:grilling', source: 'plugin', pluginName: 'mattpocock-skills', tokens: 1 },
              { name: 'planner', source: 'userSettings', tokens: 1 },
            ],
          },
        },
      },
    },
  }))
  return { store, status, placing }
}

const text = async (ui: any, pattern: RegExp) => (await ui.find({ type: 'Text', text: pattern }))?.text

test('dashboard, search, favorites, checks and the prompt note', async ($, on) => {
  const { store } = engine(on, { isOpen: true })
  let sent: readonly string[] = []
  on('prompt.submit', (_: unknown, e: any) => ((sent = e.context ?? []), { text: e.text }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await text(ui, /Opus:medium/)).toBe('Opus:medium')
    expect(await text(ui, /^Personal$/)).toBe('Personal')
    expect(await text(ui, /Notion ✓/)).toBe('Roblox ✗ · Notion ✓')
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  // Seed from backfill was merged once.
  expect(await text(ui, /4×/)).toMatch(/4×/)
  expect(store['seeded-2']).toBe(true)

  // Search by description hides the other skill.
  await ui.input({ key: 'q', text: 'plan first', kind: 'change' })
  expect(await text(ui, /^planner $/)).toBe('planner ')
  expect(await text(ui, /grilling/)).toBeUndefined()
  // Enter: the search stays visible beside the list, and clearing it brings everything back.
  await ui.input({ key: 'q', text: 'plan first', kind: 'submit' })
  expect(await text(ui, /Matches for/)).toBe('Matches for "plan first" ')
  await ui.press({ key: 'clearq' })
  expect(await text(ui, /Matches for/)).toBeUndefined()
  expect(await text(ui, /grilling/)).toMatch(/grilling/)

  // Favorite shows in the ★ tab and is saved.
  await ui.press({ key: 'f:mattpocock-skills:grilling' })
  await ui.press({ key: 't:fav' })
  expect(await text(ui, /grilling/)).toMatch(/grilling/)
  expect(await text(ui, /planner/)).toBeUndefined()
  expect(store.favorites).toEqual(['mattpocock-skills:grilling'])
  await ui.press({ key: 't:all' })

  // Check, describe, and the next prompt carries the note.
  await ui.press({ key: 'c:mattpocock-skills:grilling' })
  await ui.press({ key: 'd:mattpocock-skills:grilling' })
  expect(await text(ui, /Grill the user/)).toBe('Grill the user about a plan.')
  await $.prompt.submit({ text: 'hi', asUser: true } as any)
  expect(sent.join('\n')).toMatch(/switched these skills on.*\/mattpocock-skills:grilling/)

  // Uncheck all: the panel says what "off" means, and the off-note rides every prompt.
  await ui.press({ key: 'none' })
  expect(await text(ui, /^Off:/)).toMatch(/\/mattpocock-skills:grilling .*stays in this chat/)
  await $.prompt.submit({ text: 'again', asUser: true } as any)
  expect(sent.join('\n')).toMatch(/switched these skills off.*grilling/)
  await $.prompt.submit({ text: 'third', asUser: true } as any)
  expect(sent.join('\n')).toMatch(/switched these skills off.*grilling/)

  // Re-checking cancels the off-note and the Off line.
  await ui.press({ key: 'c:mattpocock-skills:grilling' })
  expect(await text(ui, /^Off:/)).toBeUndefined()
  await $.prompt.submit({ text: 'fourth', asUser: true } as any)
  expect(sent.join('\n')).not.toMatch(/switched these skills off/)

  // Folding a group is remembered.
  await ui.press({ key: 'h:Personal' })
  expect(await text(ui, /^planner $/)).toBeUndefined()
  expect(store.collapsed).toEqual(['Personal'])
  await ui.unmount()
})

test('a Skill tool call counts toward Most used and Recent', async ($, on) => {
  engine(on, { isOpen: true, 'seeded-2': true })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling' } as any)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 't:most' })
  expect(await text(ui, /1× · 0m/)).toMatch(/1×/)
  expect(await text(ui, /planner/)).toBeUndefined()
  await ui.press({ key: 't:recent' })
  expect(await text(ui, /grilling/)).toMatch(/grilling/)
  await ui.unmount()
})

test('the bar under the prompt hides while the panel is open', async ($, on) => {
  engine(on, { isOpen: true, 'seeded-2': true })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine bar</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const bar = await $.ui.mount({ plugin: 'loadout', component: 'StatusLine', surface: 'terminal', props: { text: 'x', maxRows: 2 } } as any)
  expect(await text(bar, /engine bar/)).toBeUndefined()
  await bar.unmount()
})

test("two sessions sharing the store keep each other's uses and favorites", async ($, on) => {
  const { store } = engine(on, { isOpen: true, 'seeded-2': true })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  // Another session saved these after this one loaded its copy.
  store.usage = { other: { count: 7, last: 5 } }
  store.favorites = ['planner']

  await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling' } as any)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'f:mattpocock-skills:grilling' })
  await ui.unmount()

  expect((store.usage as any).other).toEqual({ count: 7, last: 5 })
  expect((store.usage as any)['mattpocock-skills:grilling'].count).toBe(1)
  expect(store.favorites).toEqual(['planner', 'mattpocock-skills:grilling'])
})

test('narrow terminal: the bar stays until the panel is drawn, and the toggle opens it', async ($, on) => {
  const { status, placing } = engine(on, { isOpen: true, 'seeded-2': true }, false)
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine bar</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const bar = await $.ui.mount({ plugin: 'loadout', component: 'StatusLine', surface: 'terminal', props: { text: 'x', maxRows: 2 } } as any)
  expect(await text(bar, /engine bar/)).toBe('engine bar')
  await bar.unmount()
  expect(status.at(-1)).toBe('MCP: Roblox ✗ · Notion ✓')

  // Asked, the engine places it at any width.
  placing.wide = true
  const ran = await $.command.run({ command: 'loadout' } as any)
  expect((ran as any).text).toBe('Loadout opened.')
})

test('when Claude Code does not draw the panel, /loadout says why instead of "opened"', async ($, on) => {
  engine(on, { 'seeded-2': true }, false)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ran = await $.command.run({ command: 'loadout' } as any)
  expect((ran as any).text).toBe('Loadout is open but Claude Code did not draw it: needs 144 columns, has 90')
})

test('a /command that never reaches Claude keeps the off-note for the next prompt', async ($, on) => {
  engine(on, { isOpen: true, 'seeded-2': true })
  let sent: readonly string[] = []
  on('prompt.submit', (_: unknown, e: any) => ((sent = e.context ?? []), { text: e.text }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'c:planner' })
  await ui.press({ key: 'c:planner' })
  await ui.unmount()

  await $.prompt.submit({ text: '/model', command: { name: 'model', args: '' }, asUser: true } as any)
  expect(sent.length).toBe(0)
  await $.prompt.submit({ text: 'hi', asUser: true } as any)
  expect(sent.join(' ')).toMatch(/switched these skills off.*\/planner/)
})
