/** v1's brief reader, ported line for line for the demo window (sections/Demo.tsx): web/src/brief.ts (v1's, as last
 *  changed in commit 39c2df7), Automatic Populate's reader (ADR 0117). Only its imports differ: v1's type ids are the
 *  demo's `V1Type` (demo/data.ts). tests/demo_live.test.ts reads a set of briefs with both and checks they agree. Keep
 *  it as v1 has it: a change belongs in v1 first. */

import type { V1Type as UserTypeId } from './data'

/** Automatic Populate's brief reader (ADR 0117): who the brief names, as perceptants, by fixed word rules (no
 *  model, the same brief always reads the same). The brief is cut into phrases (at , ; . and "and" / "with" /
 *  "while"); a phrase naming people ("two parents", "a young child", "three to five patients") adds that many,
 *  their type from the noun and its words ("teenage daughter", "elderly man"), their pose from an activity word
 *  in the phrase ("cooking" reaches, "walking" walks; none stands). A phrase naming no one but "one", "both" or
 *  "one of them" with an activity or a wheelchair applies it to the people named just before ("two parents,
 *  one cooking"). The only reading of activity in the pipeline: placement and the layers stay free of it. */

/** The poses Automatic Populate deals (mannequin/poses.ts draws them). */
export type PoseName = 'stand' | 'walk' | 'reach' | 'read' | 'crouch' | 'talk'

export interface BriefPerson {
  type: UserTypeId
  pose: PoseName
  /** Uses a mobility aid (a wheelchair: ADR 0043's clear width); shown in the default posture. */
  aid: boolean
  /** The phrase they were read from. */
  phrase: string
}

export interface BriefReading {
  people: BriefPerson[]
  /** What was read but could not be shown as written (e.g. sitting, with no seats on a furniture-free plan). */
  notes: string[]
}

/** People read from one brief at most (raised from 50 for the demo's hospital ward of 100, ADR 0131). */
export const MAX_PEOPLE = 120

// --- words ------------------------------------------------------------------------------
const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  single: 1,
  two: 2,
  both: 2,
  pair: 2,
  couple: 2,
  three: 3,
  few: 3,
  several: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  fifteen: 15,
  twenty: 20,
}
const NUMBER = `(?:\\d+|${Object.keys(NUMBERS).join('|')})`

// person nouns, singular and plural; the first in a phrase is its people. `couple` is two adults each.
const NOUNS: { re: RegExp; type: UserTypeId; plural: boolean; each?: number }[] = [
  ...(
    [
      ['grand(?:parent|mother|father|ma|pa|mum|mom|dad)|granny|nan|senior|pensioner|retiree', 'elderly'],
      ['teen(?:ager)?|adolescent|youth', 'teenager'],
      ['child|kid|son|daughter|boy|girl|toddler|baby|infant|pupil|grandchild|grandkid', 'child'],
      [
        'adult|parent|mother|father|mum|mom|dad|man|woman|person|husband|wife|partner|friend|guest|visitor|' +
          'resident|tenant|flatmate|roommate|neighbou?r|staff(?: member)?|worker|employee|colleague|patient|' +
          'customer|client|student|nurse|doctor|dentist|teacher|receptionist|clerk|owner|host|chef|waiter|' +
          'waitress|shopper|traveller|traveler|passenger|uncle|aunt|cousin',
        'adult',
      ],
    ] as const
  ).flatMap(([words, type]) => [
    { re: new RegExp(`\\b(?:${words})\\b`), type, plural: false },
    {
      re: new RegExp(`\\b(?:${pluralOf(words)})\\b`),
      type,
      plural: true,
    },
  ]),
  { re: /\bcouples\b/, type: 'adult', plural: true, each: 2 },
  { re: /\bcouple\b(?!\s+of\b)/, type: 'adult', plural: false, each: 2 },
  // not "family": "a family flat" names no one, and a family's members are better named
  { re: /\b(?:people|staff|folks?)\b/, type: 'adult', plural: true },
]

/** The plurals of a `|`-list of nouns (with their irregular ones). */
function pluralOf(words: string): string {
  const irregular: Record<string, string> = {
    child: 'children',
    man: 'men',
    woman: 'women',
    person: 'persons',
    wife: 'wives',
    baby: 'babies',
    granny: 'grannies',
    'staff member': 'staff members',
    youth: 'youths',
  }
  return words
    .split('|')
    .map((w) => {
      if (w.startsWith('grand(')) return `${w}s|grandchildren`
      if (irregular[w]) return irregular[w]
      if (w.endsWith('?r')) return `${w}s` // neighbou?rs
      return w.endsWith('s') ? `${w}es` : `${w}s`
    })
    .join('|')
}

// words that make a person of another type than their noun says
const AS_TEEN = /\b(?:teen(?:age|aged)?)\b/
const AS_ELDERLY = /\b(?:elderly|old|older|aged|senior)\b/
const AS_CHILD = /\b(?:little|small|young)\s+(?:boy|girl|son|daughter)s?\b/

// activity words, by the pose they give; the one earliest in the phrase wins
const ACTIVITIES: [PoseName | 'sit', RegExp][] = [
  [
    'walk',
    /\b(?:walk(?:s|ing)?|going|goes|heading|heads|coming|comes|arriv(?:es|ing)|leav(?:es|ing)|passing|pacing|stroll(?:s|ing)|hurry(?:ing)?|hurries|running|runs|enter(?:s|ing)|moving)\b/,
  ],
  [
    'reach',
    /\b(?:cook(?:s|ing)?|reach(?:es|ing)?|fetch(?:es|ing)?|getting|gets|tidy(?:ing)?|tidies|clean(?:s|ing)?|wash(?:es|ing)?|putting|unpack(?:s|ing)?|stack(?:s|ing)?|shelving|preparing|prepares|making|browsing|grabbing|hanging|storing|serving)\b/,
  ],
  ['crouch', /\b(?:play(?:s|ing)?|crouch(?:es|ing)?|kneel(?:s|ing)?|picking|building|crawl(?:s|ing)?)\b/],
  ['read', /\b(?:read(?:s|ing)?|texting|phones?|scrolling|writ(?:es|ing)|studying|studies|homework)\b/],
  [
    'talk',
    /\b(?:talk(?:s|ing)?|chat(?:s|ting)?|greet(?:s|ing)?|gesturing|explaining|explains|argu(?:es|ing)|discussing|telling|calling|welcoming)\b/,
  ],
  ['sit', /\b(?:sit(?:s|ting)?|seated|sat|lying|sleeping|napping|lounging)\b/],
  ['stand', /\b(?:stand(?:s|ing)?|wait(?:s|ing)?|queu(?:e|es|ing)|watch(?:es|ing)|looking|resting)\b/],
]
const WHEELCHAIR = /\b(?:wheelchairs?|mobility aids?)\b/

/** The pose an activity word in `phrase` gives (the earliest), or null if it names none. */
function activityOf(phrase: string): PoseName | 'sit' | null {
  let best: { at: number; pose: PoseName | 'sit' } | null = null
  for (const [pose, re] of ACTIVITIES) {
    const m = re.exec(phrase)
    if (m && (!best || m.index < best.at)) best = { at: m.index, pose }
  }
  return best?.pose ?? null
}

/** How many a count before a noun says: a number, a range (its mean, rounded), or null if none. */
function countBefore(text: string): number | null {
  const value = (w: string) => (/^\d+$/.test(w) ? Number(w) : NUMBERS[w])
  const range = new RegExp(`\\b(${NUMBER})\\s*(?:to|-|–|or)\\s*(${NUMBER})\\b(?:\\s+\\w+)?\\s*$`).exec(text)
  if (range) return Math.round((value(range[1]) + value(range[2])) / 2)
  // the last count word before the noun, with up to two words between ("a young child", "two elderly")
  const one = new RegExp(`\\b(${NUMBER})\\b(?:\\s+of)?(?:\\s+[a-z'-]+){0,2}\\s*$`).exec(text)
  return one ? value(one[1]) : null
}

/** The people a brief names (ADR 0117). */
export function readBrief(brief: string): BriefReading {
  const people: BriefPerson[] = []
  const notes = new Set<string>()
  let last: BriefPerson[] = [] // the group named just before, for "one of them ..."
  let used = 0 // how many of `last` a "one ..." phrase has already taken
  const phrases = brief
    .toLowerCase()
    .replace(/[“”"()]/g, ' ')
    .split(/[,;.:!?]|\band\b|\bwith\b|\bwhile\b|\bwhilst\b/)
    .map((p) => p.trim())
    .filter(Boolean)
  for (const phrase of phrases) {
    if (people.length >= MAX_PEOPLE) break
    const act = activityOf(phrase)
    const pose: PoseName = act === 'sit' ? 'stand' : (act ?? 'stand')
    if (act === 'sit') notes.add('Sitting is shown standing: a furniture-free plan has no seats.')
    const aid = WHEELCHAIR.test(phrase)
    const noun = NOUNS.map((n) => ({ n, m: n.re.exec(phrase) }))
      .filter((x) => x.m)
      .sort((a, b) => a.m!.index - b.m!.index)[0]
    if (!noun) {
      // "one of them using a wheelchair", "one cooking", "both reading", "the other ...": the group named
      // just before, in turn
      const lead = /^(?:(both|all)|the other|another|(\d+|one|two|three|four|five))\b/.exec(phrase)
      if (!lead || (!act && !aid) || !last.length) continue
      const k = lead[2] ? (countBefore(lead[2]) ?? 1) : 1
      const take = lead[1] ? last.length : Math.min(k, last.length - used)
      for (const p of last.slice(used, used + take)) {
        if (act) p.pose = pose
        if (aid) p.aid = true
      }
      used = Math.min(last.length, used + take)
      continue
    }
    const { n, m } = noun
    const before = phrase.slice(0, m!.index)
    const count = Math.max(1, countBefore(before) ?? (n.plural ? 2 : 1)) * (n.each ?? 1)
    const type: UserTypeId =
      n.type === 'teenager' || AS_TEEN.test(phrase)
        ? 'teenager'
        : n.type === 'elderly' || (n.type === 'adult' && AS_ELDERLY.test(before))
          ? 'elderly'
          : AS_CHILD.test(phrase)
            ? 'child'
            : n.type
    const group = Array.from({ length: Math.min(count, MAX_PEOPLE - people.length) }, () => ({
      type,
      pose,
      aid: false,
      phrase,
    }))
    // "a man in a wheelchair": one of them
    if (aid && group.length) group[0].aid = true
    people.push(...group)
    last = group
    used = 0
  }
  return { people, notes: [...notes] }
}

/** The people read, said briefly: "2 adults, 1 teenager". */
export function summarise(people: BriefPerson[]): string {
  const label: Record<UserTypeId, [string, string]> = {
    adult: ['adult', 'adults'],
    teenager: ['teenager', 'teenagers'],
    child: ['child', 'children'],
    elderly: ['elderly person', 'elderly people'],
  }
  const counts = new Map<UserTypeId, number>()
  for (const p of people) counts.set(p.type, (counts.get(p.type) ?? 0) + 1)
  return [...counts].map(([t, k]) => `${k} ${label[t][k === 1 ? 0 : 1]}`).join(', ')
}
