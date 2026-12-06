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
  label: 'FAQ',
  title: 'Questions,',
  soft: 'answered.',
  items: [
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
      // ADR 0045 (influence sliders), 0064, 0079, 0083, 0107
      id: 'control',
      q: 'Can I override it?',
      a: 'All of it. Any figure can be moved, retyped, posed by hand or deleted, and each layer’s say in where people go has its own slider.',
    },
    {
      // Where it stands: Movement and egress; brief §0b (Positioning)
      id: 'egress',
      q: 'Does it replace crowd or egress simulation?',
      a: 'No. It puts plausible people into drawings with a reason for each one; it does not model crowd flow, evacuation or occupant loads. Use it alongside the tools made for life safety, not instead of them.',
    },
    {
      // the story's problem chapter; brief §0b (The concept)
      id: 'cutouts',
      q: 'Why not use a library of cut-out people?',
      a: 'Cut-outs are one body in one pose, placed by hand and blind to the room around them, so every drawing gets the same people. Here they are the brief’s own people at their real sizes, standing where the plan supports a body.',
    },
    {
      // ADR 0001 (IFC from Revit), fixtures/README.md (50 Swiss Dwellings plans), the clinic (BSI test files); Compose,
      // brief §0b (2026-12-05)
      id: 'drawings',
      q: 'What drawings does it read?',
      a: `${NAME} reads the building model where there is one: a Revit plan exported as IFC gives up its rooms, doors, windows and way in with no setup, and it has been run on a clinic’s model and on 50 real apartment plans. Where there is only a picture, Compose takes that instead.`,
    },
    {
      // Compose, brief §0b (2026-12-05): the picture read into near, middle and far, every part of it open to the hand
      id: 'pictures',
      q: 'Does it work on a photo, a render or a sketch?',
      a: 'Yes. It reads the picture’s floor, its horizon and what stands in front of what, and any of it can be repainted by hand. Figures are then placed, posed and drawn as on a plan, each sized to where it stands.',
    },
  ] satisfies Faq[],
}
