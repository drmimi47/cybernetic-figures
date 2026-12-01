import { describe, expect, test } from 'vitest'
import { pool, specKey, type RenderSpec } from '../src/render/api'
import { PIPELINE, STAGE_LABEL } from '../src/stages'
import { STEPS } from '../src/demo/script'

const spec = (over: Partial<RenderSpec> = {}): RenderSpec => ({
  type: 'adult',
  aid: false,
  height: 1.68,
  pose: [[1, 2, 3]],
  style: 'casual',
  note: '',
  ...over,
})

describe('the Render stage (ADR 0140)', () => {
  test('sits between Populate and Umwelt', () => {
    expect(PIPELINE.map((s) => STAGE_LABEL[s])).toEqual(['Parse', 'Syntax', 'Populate', 'Render', 'Umwelt'])
  })

  test('a figure keys by what shapes its render', () => {
    expect(specKey(spec())).toBe(specKey(spec({ style: '  casual ' })))
    expect(specKey(spec())).not.toBe(specKey(spec({ type: 'child' })))
    expect(specKey(spec())).not.toBe(specKey(spec({ aid: true })))
    expect(specKey(spec())).not.toBe(specKey(spec({ pose: null })))
    expect(specKey(spec())).not.toBe(specKey(spec({ style: 'formal' })))
    // a figure's own note (ADR 0143)
    expect(specKey(spec())).not.toBe(specKey(spec({ note: 'red coat' })))
  })

  test('renders run a few at a time, every one even when some fail', async () => {
    let running = 0,
      most = 0
    const done: number[] = []
    await pool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++
      most = Math.max(most, running)
      await new Promise((r) => setTimeout(r, 5))
      running--
      if (n === 4) throw new Error('refused')
      done.push(n)
    })
    expect(most).toBe(3)
    expect(done.sort()).toEqual([1, 2, 3, 5, 6, 7])
  })

  test('the demo renders right before Umwelt, in one step', () => {
    const ids = STEPS.map((s) => s.id)
    expect(ids.filter((id) => id === 'render')).toHaveLength(1)
    expect(ids[ids.indexOf('render') + 1]).toBe('umwelt')
  })
})
