import { expect, test } from 'claude-code/testing'
import { dashRows, matches, mergeUsage, timer, usageLabel } from './dash'

const D = {
  model: 'Opus', effort: 'medium', ctx: '14', cache: '97', cold: false, expiresAt: '4000',
  session: '16', week: '63', dir: 'C:\\Users\\Alyx\\GitHub', git: 'main*',
}

test('dashboard rows, colored like statusline.sh', () => {
  const rows = dashRows(D, 'MCP: Roblox ✗ · Notion ✓', 1000 * 1000)
  const text = rows.map(r => `${r.label} ${r.parts.map(p => p.text).join('')}`)
  expect(text).toEqual([
    'MCP Roblox ✗ · Notion ✓',
    'Model Opus:medium',
    'Context 14%  Cache 97%',
    'Timer 50:00',
    'Usage 16% session · 63% week',
    'PWD GitHub  Git main*',
  ])
  expect(rows[2]?.parts[0]?.tone).toBe('success')
  expect(rows[4]?.parts[3]?.tone).toBe('warning')
})

test('timer: expired, cold, hours, red under 5 minutes', () => {
  expect(timer({ ...D, expiresAt: '10' }, 20_000)?.text).toBe('expired')
  expect(timer({ ...D, cold: true }, 0)?.text).toBe('expired')
  expect(timer({ ...D, expiresAt: '3661' }, 0)?.text).toBe('1:01:01')
  expect(timer({ ...D, expiresAt: '100' }, 0)?.tone).toBe('error')
})

test('no dashboard file yet: only the MCP row; nothing at all: no rows', () => {
  expect(dashRows(null, 'MCP: Notion ✓', 0).map(r => r.label)).toEqual(['MCP'])
  expect(dashRows(null, '', 0)).toEqual([])
})

test('usage label and merge', () => {
  expect(usageLabel(undefined, 0)).toBe('')
  expect(usageLabel({ count: 12, last: 0 }, 0)).toBe('12×')
  expect(usageLabel({ count: 3, last: 0 + 1 }, 2 * 86_400_000)).toBe('3× · 1d')
  expect(mergeUsage({ a: { count: 2, last: 5 } }, { a: { count: 1, last: 9 }, b: { count: 1, last: 1 } })).toEqual({
    a: { count: 3, last: 9 },
    b: { count: 1, last: 1 },
  })
})

test('search matches name or description, ignoring case', () => {
  expect(matches('GRILL', 'grilling', '')).toBe(true)
  expect(matches('stress-test', 'grilling', 'Use to stress-test a plan')).toBe(true)
  expect(matches('xyz', 'grilling', 'plan')).toBe(false)
  expect(matches('  ', 'anything', '')).toBe(true)
})
