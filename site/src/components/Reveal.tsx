import { useEffect, useRef, type ElementType, type ReactNode } from 'react'

/** Fades and lifts its content in when it first scrolls into view (once). Children can stagger with
 *  `style={{ '--i': n }}`. */
export default function Reveal({
  as: Tag = 'div',
  className = '',
  children,
  threshold = 0.2,
  ...rest
}: {
  as?: ElementType
  className?: string
  children: ReactNode
  threshold?: number
  id?: string
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add('is-in')
          io.disconnect()
        }
      },
      { threshold, rootMargin: '0px 0px -8% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return (
    <Tag ref={ref} className={`reveal ${className}`} {...rest}>
      {children}
    </Tag>
  )
}
