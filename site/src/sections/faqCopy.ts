import { NAME } from '../brand'

/** The FAQ's words (sections/Faq.tsx), in one place so tests/faq.test.ts can hold them to what the page may say. The
 *  questions a funding panel, an architecture jury, a practitioner and a sceptic ask first; each answer is one to
 *  three sentences, and says only what the project documents (CLAUDE.md, docs/decisions/, docs/v2/review-and-brief.md):
 *  the ADR or brief section behind each is noted beside it, for the talk. */

export interface Faq {
  /** the item's id, for its button and panel */
  id: string
  q: string
  a: string
}

export const FAQ_COPY = {
  // five since 2026-12-08 (the author's ask: "the 5 most critical"): who it is for, how it places people, the image
  // model, what is deterministic, and what it reads; "How do you know it's right?", "What happens to my drawings?",
  // "Can I override it?", the egress question, the cut-outs' and the picture's went (their answers in git history)
  // (the small "FAQ" label over the heading went on 2026-12-07, the author's ask: the heading names the section, and the
  // footer and the ruler still call it FAQ, pages/order.ts)
  // the author's since 2026-12-09, saved with the text editor (until then "Questions," with "answered." soft)
  title: 'FAQs',
  items: [
    {
      // brief §0 and §0b (who the pitch is for); the clinic and the plans the page shows (2026-12-06, the author's ask)
      id: 'who',
      q: 'Who is it for?',
      a: 'Architects, interior designers and students drawing spaces where who can see and reach what matters: clinics, schools, care homes and public buildings. It is made for every drawing that has to show who a space is for, not only that people are in it.',
    },
    {
      // ADR 0003, 0015, 0026, 0045, 0117; Populate's fit test (ADR 0020)
      id: 'placement',
      q: 'How does it decide where people go?',
      a: 'From the drawing alone. Each spot is scored by layers that measure the plan, such as how much movement passes through it between rooms and how much of a view out it has, and a body is placed only where it fits. Every layer can be shown on its own, so you can see why a figure stands where it does.',
    },
    {
      // ADR 0140, 0144: the posed mannequin's references and the prompt are sent, not the plan
      id: 'ai',
      q: 'Isn’t this just AI image generation?',
      a: 'No. The figures are posable 3D bodies, placed by the drawing and posed before any picture is made. An image model comes in only at the end, to draw each posed figure as a person; it is sent that figure, never your drawing.',
    },
    {
      // the author's words, 2026-12-09, in place of "Is it deterministic?" (2026-12-08: "Yes, where it matters. The
      // same drawing and settings give the same placements, poses and readings, and every number traces back to the
      // plan. Only the photoreal picture comes from an image model, and it is kept per figure, so it doesn't change
      // unless you change that figure."). CLAUDE.md: fields deterministic and interpretable, Populate sampled from a
      // seed (ADR 0010, 0021), phrases from fixed templates stating their number (ADR 0087); the CODE branch marks a
      // clause TO CHECK, never compliant (perceive/reports.ts)
      id: 'trust',
      q: 'Can I trust the results?',
      a: 'Trust it the way you trust a measurement. Every figure is placed and every reading is taken from the drawing itself, the same way every time, with the number behind it. Where a call needs a professional, like a code check, it says so and leaves it to you.',
    },
    {
      // ADR 0001 (IFC from Revit), fixtures/README.md (50 Swiss Dwellings plans), the clinic (BSI test files); Compose,
      // brief §0b (2026-12-05)
      id: 'drawings',
      q: 'What drawings does it read?',
      a: `${NAME} reads the building model where there is one: a Revit plan exported as IFC gives up its rooms, doors, windows and way in with no setup. Where there is only a picture, Compose takes that instead.`,
    },
  ] satisfies Faq[],
}
