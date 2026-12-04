import { useSyncExternalStore } from 'react'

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

export function useStory(): State {
  return useSyncExternalStore(story.subscribe, () => state)
}
