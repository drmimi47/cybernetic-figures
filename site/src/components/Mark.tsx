/** The mark: a figurant seen in plan, as the product draws them. Shoulders, a head, and the visor that marks
 *  where it is looking. */
export default function Mark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <rect x="1" y="1" width="30" height="30" rx="9" fill="currentColor" />
      <ellipse cx="16" cy="17.5" rx="10" ry="5.2" fill="var(--paper)" />
      <circle cx="16" cy="16.2" r="4.6" fill="var(--paper)" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12.2 13.4 A4.9 4.9 0 0 1 19.8 13.4" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
