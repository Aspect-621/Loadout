import { test, expect } from 'claude-code/testing'
import { classify, summarize, splitWireName } from './mcp'

const watch = [
  { key: 'Roblox_Studio', label: 'Roblox' },
  { key: 'claude_ai_Notion', label: 'Notion' },
  { key: 'claude_ai_Gmail', label: 'Gmail' },
]

test('splits MCP wire names', () => {
  expect(splitWireName('mcp__claude_ai_Notion__notion-search')).toEqual({ key: 'claude_ai_Notion', tool: 'notion-search' })
  expect(splitWireName('Bash')).toBeUndefined()
})

test('connected, needs sign-in, and missing servers, in watch order; unwatched ignored', () => {
  const states = classify(
    [
      'mcp__claude_ai_Notion__notion-search',
      'mcp__claude_ai_Gmail__authenticate',
      'mcp__claude_ai_Gmail__complete_authentication',
      'mcp__claude_ai_Google_Drive__search',
    ],
    watch,
  )
  expect(summarize(states)).toBe('MCP: Roblox ✗ · Notion ✓ · Gmail ⚠ sign in')
})

test('Roblox connected', () => {
  expect(summarize(classify(['mcp__Roblox_Studio__run_code'], watch.slice(0, 1)))).toBe('MCP: Roblox ✓')
})

test('empty watch list hides the line', () => {
  expect(summarize(classify(['mcp__x__y'], []))).toBeUndefined()
})
