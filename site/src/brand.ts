/** The product's name and lines, in one place: the name is a working choice (docs/v2/review-and-brief.md §4.3). */
export const NAME = 'Figurant'
/** the page's one h1, over the opening's picture (Opening.tsx) */
export const PROMISE = 'Let us populate your drawings.'
/** the title band's line under the picture; its words from `PROMISE_2_SOFT` on are drawn in the inks */
export const PROMISE_2 = 'Figures that see the drawing they stand in.'
export const PROMISE_2_SOFT = 'the drawing they stand in.'
export const THESIS = 'Cybernetic Figures: Perceptants in an Architecture of Intention'
export const YEAR = 2026

/** PLACEHOLDER (2026-12-06): the call to action and the contact, until the author has real ones. Swap these lines only:
 *  the nav, the closing and the footer all read them (site/README.md, "Call to action"). `PILOT_HREF` points at the
 *  footer, where the contact address stands, so the placeholder goes nowhere surprising; a real sign-up page
 *  ('https://...') or `PILOT_MAIL` can take its place as it is. */
export const CONTACT_EMAIL = 'hello@example.com'
export const PILOT = 'Join the pilot'
export const PILOT_HREF = '/#footer'
/** the pilot asked for by mail, with a subject: the footer's own call to action while `PILOT_HREF` is the footer */
export const PILOT_MAIL = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${NAME} pilot`)}`
