import { useSyncExternalStore } from 'react'
import { ORDER } from '../pages/order'

/** Where the reader is in the story, for the parts of the page outside it (the progress pill). The chapter is
 *  published on change; the fine progress is read on demand. */

type State = { chapter: number; inStory: boolean }
let state: State = { chapter: 0, inStory: true }
const listeners = new Set<() => void>()

export const story = {
  /** 0..1 through the story */
  progress: 0,
  get: () => state,
  set(next: Partial<State>) {
    state = { ...state, ...next }
    for (const l of listeners) l()
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
}

/** Settled once the opening card's first play has reached its title (or the card could not be built). Each stage
 *  takes about half a second of the page's main thread to build, so the story's waits for this, or for the reader to
 *  scroll, rather than stall the opening while it plays. */
let settle = () => {}
export const openingSettled = new Promise<void>((done) => (settle = done))
export const settleOpening = () => settle()

/** the opening's root element's id: its first mark in the page's order */
const OPENING_ID = ORDER.find((s) => s.key === 'opening')?.marks[0]?.id
/** s a scene waits at most for the opening's first play */
const OPENING_WAIT_S = 15

/** Settled once a scene may be built without stalling the opening's first play: at once if the opening is not on the
 *  screen (the page was opened further down, or the page's order puts the opening elsewhere) or the reader has gone
 *  half a screen down; else once the opening has played to its title, or the reader scrolls, or OPENING_WAIT_S on.
 *  Every scene's build waits for it (the story's, the library's, and those built as they come near: useNear), so a
 *  scene moved up the page, near the opening, does not take the opening's first seconds; one further down is near only
 *  once the reader has scrolled, when this has settled already. */
export function openingAllows(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  const head = OPENING_ID ? document.getElementById(OPENING_ID)?.getBoundingClientRect() : undefined
  const onScreen = !!head && head.bottom > 0 && head.top < window.innerHeight
  if (!onScreen || window.scrollY > window.innerHeight * 0.5) return Promise.resolve()
  return new Promise((go) => {
    const done = () => {
      window.removeEventListener('scroll', done)
      clearTimeout(late)
      go()
    }
    window.addEventListener('scroll', done, { passive: true })
    // and in any case, not long after the opening's first play
    const late = setTimeout(done, OPENING_WAIT_S * 1000)
    void openingSettled.then(done)
  })
}

export function useStory(): State {
  return useSyncExternalStore(story.subscribe, () => state)
}
