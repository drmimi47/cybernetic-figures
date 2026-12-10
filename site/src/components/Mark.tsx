import { MARK_PATH as PATH } from './markPath'

/** The mark: an eye that is also a figurant seen from above, the oval head its pupil and the arms its lids (04O Oval,
 *  from the logo options' third round; chosen 2026-12-03, before it a figurant in plan on a tile with its visor). One
 *  shape on a 24-unit grid in the text's colour, so it is ink on the paper and the night's ink on the dark. The favicon
 *  (public/favicon.svg) is the same path. */
export default function Mark({ size = 28, title }: { size?: number; title?: string }) {
  // `size` in px at 100%, drawn in rem so it scales with the page (styles/tokens.css, the scale)
  const rem = `${size / 16}rem`
  return (
    <svg
      width={size}
      height={size}
      style={{ width: rem, height: rem }}
      viewBox="0 0 24 24"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <path d={PATH} fill="currentColor" />
    </svg>
  )
}
