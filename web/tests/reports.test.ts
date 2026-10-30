import { describe, expect, test } from 'vitest'
import type { Report } from '../src/api'
import { participantName, reportTitle, toJson, toMarkdown } from '../src/sense/reports'
import type { UserTypeId } from '../src/userTypes'

const A = 'adult' as UserTypeId

// a perceptant's number counts the seeds with a type, not every seed (ADR 0114)
describe('participantName', () => {
  test('the only perceptant is Perceptant 1, whichever seed it is', () => {
    expect(participantName([null, null, A], 2)).toBe('Perceptant 1')
  })

  test('counts in placement order, skipping plain seeds', () => {
    const types = [A, null, A, null, A]
    expect([0, 2, 4].map((i) => participantName(types, i))).toEqual(['Perceptant 1', 'Perceptant 2', 'Perceptant 3'])
  })

  test('a seed given a type renumbers those after it', () => {
    expect(participantName([null, A], 1)).toBe('Perceptant 1')
    expect(participantName([A, A], 1)).toBe('Perceptant 2')
  })
})

describe('the reports use the name given', () => {
  const report = { id: 2, phrases: [], readings: [], eye_height: 1.6, room: null } as unknown as Report
  const nameOf = (id: number) => participantName([null, null, A], id)
  const typeOf = () => 'Adult'

  test('heading', () => {
    expect(reportTitle(nameOf(2), 'Adult')).toBe('Perceptant 1 (Adult)')
  })

  test('Markdown', () => {
    expect(toMarkdown('Plan', [], [report], nameOf, typeOf)).toContain('## Perceptant 1 (Adult), No room')
  })

  test('JSON', () => {
    const { reports } = JSON.parse(toJson('Plan', [], [report], nameOf, typeOf))
    expect(reports[0]).toMatchObject({ id: 2, name: 'Perceptant 1', type: 'Adult' })
  })
})
