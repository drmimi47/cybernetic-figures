/** The page's scale (styles/tokens.css, the scale; README "Scale"): the root's font-size over the 16 px of 1 rem at
 *  100%, so 1 on a phone or a tablet and --ui-scale (0.85) on a desktop. For what is drawn in px from code (Where it
 *  stands' chart), so it scales with the rem the stylesheets are set in. */
export function uiScale(): number {
  if (typeof document === 'undefined') return 1
  const px = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return px > 0 ? px / 16 : 1
}
