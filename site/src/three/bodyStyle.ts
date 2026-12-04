/** Which mannequin the site draws: the one switch (docs/v2/mannequin-body.md).
 *
 *  - `lay`: the lay figure, an artist's jointed mannequin in porcelain: an egg for a head, the trunk in three blocks,
 *    flat-ended limbs with a ball at each joint, half-heart hands, shoe feet (lay.ts). The site's since 2026-12-03.
 *  - `classic`: the porcelain parts the site was built with until then, one rigid surface per bone (sculpt.ts), fitted
 *    to the lay figure's skeleton.
 *
 *  Both pose on the same rig, joints and poses, so every contact, keypoint and exported view is the same either way.
 *  To change the site's mannequin, change `BODY`. To compare without changing it, add `?body=classic` or `?body=lay`
 *  to the page's address: it holds for the rest of that page's session.
 *
 *  (From 2026-12-03 until the lay figure, a third, `human`, drew one continuous skinned body; it was made for the
 *  skeleton before this one and is kept, not drawn, in site/attic/human-body/.) */
export type BodyStyle = 'lay' | 'classic'

/** the site's mannequin: `lay` since 2026-12-03 (docs/v2/mannequin-body.md); `classic` puts the earlier one back */
export const BODY: BodyStyle = 'lay'

/** the address's choice, read once when the page loads (the site's own links drop the query) */
const FROM_URL: BodyStyle | null = (() => {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('body')
    return q === 'classic' || q === 'lay' ? q : null
  } catch {
    return null
  }
})()

/** The mannequin this page draws: the address's `?body=` if it names one, else `BODY`. */
export function bodyStyle(): BodyStyle {
  return FROM_URL ?? BODY
}
