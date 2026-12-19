import { expect, test } from 'claude-code/testing'

test('the full look is accepted, not the colors-only fallback', async ($, on) => {
  const sets: string[][] = []
  const logs: string[] = []
  on('theme.set', (_, e) => {
    sets.push(Object.keys(e).sort())
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  on('ui.log', (_, e) => {
    logs.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/tmp', surface: 'desktop', isInteractive: true })

  expect(logs).toEqual([])
  expect(sets).toEqual([['colors', 'sound', 'style']])
})
