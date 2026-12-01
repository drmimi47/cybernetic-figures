import { describe, expect, it } from 'vitest'
import { MAX_PEOPLE, readBrief, summarise } from '../src/brief'
import { BRIEF } from '../src/demo/script'

const who = (brief: string) => readBrief(brief).people.map((p) => `${p.type}:${p.pose}${p.aid ? '+aid' : ''}`)

describe('readBrief', () => {
  it('reads the demo household, typed and posed', () => {
    expect(who(BRIEF)).toEqual(['adult:reach', 'adult:talk', 'teenager:walk', 'child:crouch', 'elderly:read'])
  })

  it('counts numbers, words and ranges', () => {
    expect(who('two staff, three to five patients waiting')).toEqual([
      'adult:stand',
      'adult:stand',
      ...Array(4).fill('adult:stand'),
    ])
    expect(who('3 visitors')).toHaveLength(3)
    expect(who('a couple')).toHaveLength(2)
    expect(who('children playing')).toEqual(['child:crouch', 'child:crouch'])
  })

  it('gives "one of them" a wheelchair from the group before', () => {
    expect(who('three patients waiting, one of them using a wheelchair')).toEqual([
      'adult:stand+aid',
      'adult:stand',
      'adult:stand',
    ])
  })

  it('applies "one ..." phrases to the people just named, in turn', () => {
    expect(who('two parents, one cooking, one reading')).toEqual(['adult:reach', 'adult:read'])
  })

  it('takes the type from the words around the noun', () => {
    expect(who('an elderly man, a teenage daughter, a young boy, a grandmother')).toEqual([
      'elderly:stand',
      'teenager:stand',
      'child:stand',
      'elderly:stand',
    ])
  })

  it('shows sitting standing and says so', () => {
    const r = readBrief('a man sitting')
    expect(r.people.map((p) => p.pose)).toEqual(['stand'])
    expect(r.notes).toHaveLength(1)
  })

  it('reads no one from a brief that names no one, and the same brief always alike', () => {
    expect(who('A quiet flat on a Sunday.')).toEqual([])
    expect(readBrief(BRIEF)).toEqual(readBrief(BRIEF))
  })

  it('reads at most MAX_PEOPLE', () => {
    expect(who('a hundred people').length).toBeLessThanOrEqual(MAX_PEOPLE)
    expect(who('200 people')).toHaveLength(MAX_PEOPLE)
  })

  it('summarises by type', () => {
    expect(summarise(readBrief(BRIEF).people)).toBe('2 adults, 1 teenager, 1 child, 1 elderly person')
  })
})
