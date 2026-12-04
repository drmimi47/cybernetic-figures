import { buildHuman, packHuman } from './anatomy'

/** Builds the human body (anatomy.ts) at the detail levels it is sent, one after another, and posts each back as
 *  plain arrays (anatomy.ts `prepareHuman`). */
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<number[]>) => void) | null
  postMessage(message: unknown, transfer: Transferable[]): void
}

scope.onmessage = (e) => {
  for (const detail of e.data) {
    const { packed, transfer } = packHuman(detail, buildHuman(detail))
    scope.postMessage(packed, transfer)
  }
}
