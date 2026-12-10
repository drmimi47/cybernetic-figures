import type { PluginId } from '../story/loops'

/** How it works' words (sections/HowItWorks.tsx), in one place so tests/how.test.ts can hold them to what the page may
 *  say. Four steps since 2026-12-09, the whole product's map (the author's choice, "Option B"): Read, Populate,
 *  Perceive and Present, each naming the plugins it runs on, so the story after it reads as one worked example. Until
 *  then three, after Snaptrude's "How it works": Describe the brief, Populate and Choose a style, which read as how
 *  Populate works and went over the story's own ground. Each step is drawn by an icon (HowItWorks.tsx), decorative,
 *  so its words carry it to a screen reader too (the pictures' labels went with the pictures, 2026-12-09). */

export interface Step {
  n: number
  title: string
  body: string
  /** the plugins the step runs on (pluginsCopy.ts PLUGINS), in the order its tag line names them */
  plugins: PluginId[]
}

export const HOW_COPY = {
  title: 'How it works',
  // no subtitle since 2026-12-09, saved with the text editor (2026-12-08's "Your brief, your people, your rooms."; until then "From a brief to a
  // populated drawing.")
  /** the head's button: the opening's own brief box, scrolled back to and written in */
  cta: 'Write a brief',
  /** said before a step's tag line to a screen reader (the tag line itself is the plugins' names) */
  tagLead: 'Plugins:',
  steps: [
    {
      n: 1,
      title: 'Read',
      // the plan is read by the core (v1's Parse: IFC from Revit); a picture by Compose (its floor and horizon)
      body: 'Open a Revit plan or section, or drop in a photo, render or sketch. It reads the rooms and doors, or the picture’s ground and horizon.',
      plugins: ['compose'],
    },
    {
      n: 2,
      title: 'Populate',
      body: 'Say who the space is for, in plain words. Figures are placed where a body fits, at real size, each ready to pose, move or set walking.',
      plugins: ['populate', 'pose', 'animate'],
    },
    {
      n: 3,
      title: 'Perceive',
      body: 'Every figure reports what it can see and what it can’t, with the number behind each line.',
      plugins: ['perceive'],
    },
    {
      n: 4,
      title: 'Present',
      body: 'Draw the same figures as rendered people, a pencil sketch, an outline or a solid poché, to suit the drawing.',
      plugins: ['render'],
    },
  ] satisfies Step[],
}
