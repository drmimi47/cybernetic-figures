/** The product's name and lines, in one place: the name is a working choice (docs/v2/review-and-brief.md §4.3). */
export const NAME = 'Figurant'
/** the page's one h1, over the opening's picture (Opening.tsx), as a screen reader reads it: the author's line of the
 *  night of 2026-12-08 ("Figures fitted to your project" earlier that day, "Figures fit for your project" for an hour
 *  before it; until then "Let us populate your drawings. Figures that see the drawing they stand in.") */
export const PROMISE = 'Figures designed for your projects'
/** as it is drawn: these words on the first line, then "your" and one that flips with the drawing on screen ("projects" first, as the page loads;
 *  then the drawing's own: Opening.tsx `DRAWN[id].word`, and the loft's `last` once its figures stand) */
export const PROMISE_LEAD = 'Figures designed for'
/** the second line's fixed word, before the one that flips (the author's ask, 2026-12-08: "your" on the next line) */
export const PROMISE_YOUR = 'your'
export const PROMISE_FIRST = 'projects'
export const THESIS = 'Cybernetic Figures: Perceptants in an Architecture of Intention'
export const YEAR = 2026

/** The call to action and the contact (the author's, 2026-12-08: "Try the demo" and the author's own address; "Join
 *  the pilot" and a placeholder address from 2026-12-06 until then). Swap these lines only:
 *  the nav, the closing and the footer all read them (site/README.md, "Call to action"). `PILOT_HREF` points at the
 *  demo window (sections/Demo.tsx, since 2026-12-09; the footer until then, where the contact address stands); a real
 *  sign-up page ('https://...') or `PILOT_MAIL` can take its place as it is. */
export const CONTACT_EMAIL = 'pdr2117@columbia.edu'
/** the author, named in the footer over the contact address (the author's ask, 2026-12-09) */
export const AUTHOR = 'Patrick Rodriguez'
export const PILOT = 'Try the demo'
export const PILOT_HREF: string = '/#demo'
/** the demo asked for by mail, with a subject: the footer's own call to action if `PILOT_HREF` is ever the footer */
export const PILOT_MAIL = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${NAME} demo`)}`
