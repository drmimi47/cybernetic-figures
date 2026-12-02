import { useSyncExternalStore } from 'react'

/** Where the reader is in the story, for the parts of the page outside it (the progress pill). The chapter is
 *  published on change; the fine progress is read on demand. */

type State = { chapter: number; dark: boolean; inStory: boolean }
let state: State = { chapter: 0, dark: false, inStory: true }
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

export function useStory(): State {
  return useSyncExternalStore(story.subscribe, () => state)
}
