/** How it works' words (sections/HowItWorks.tsx), in one place so tests/how.test.ts can hold them to what the page may
 *  say. Three steps, after Snaptrude's "How it works": a brief in plain words, Populate, and a style for the figures. */

export interface Step {
  n: number
  title: string
  body: string
  /** the step's picture, for a screen reader */
  label: string
}

export const HOW_COPY = {
  title: 'How it works',
  subtitle: 'From a brief to a populated drawing.',
  /** the head's button: the opening's own brief box, scrolled back to and written in */
  cta: 'Write a brief',
  /** the opening's first brief, as its box types it (story/Opening.tsx `DRAWN.clinic.brief`) */
  brief: 'Populate this clinic for a busy weekday morning.',
  /** the box's button, as the opening's */
  go: 'Populate',
  steps: [
    {
      n: 1,
      title: 'Describe the brief',
      body: 'Open a plan you already have and say, in plain words, who uses the space and when.',
      label: 'A brief box reading: Populate this clinic for a busy weekday morning.',
    },
    {
      n: 2,
      title: 'Populate',
      body: 'Figures are placed where the drawing supports a body, each at its real size. Every one can be posed and edited.',
      label: "Part of the clinic's plan, its waiting room and reception, with the figures Populate placed in it, seen from above.",
    },
    {
      n: 3,
      title: 'Choose a style',
      body: 'Draw the same figures as rendered people, a pencil sketch, an outline or a solid poché, to suit the drawing.',
      label: 'One figure from above, three times: rendered, as a pencil sketch and as a solid poché.',
    },
  ] satisfies Step[],
}
