import { useEffect, type RefObject } from 'react'

/**
 * Publishes an element's height as a CSS variable on <html> (e.g. --bottomnav-h), kept up to date
 * with a ResizeObserver, and resets it to 0px when the element goes away. Lets fixed bars stack
 * exactly on each other and lets the page pad its content by exactly their height.
 */
export function useMeasuredVar(ref: RefObject<HTMLElement | null>, name: string) {
  useEffect(() => {
    const el = ref.current
    const root = document.documentElement
    if (!el) return
    const set = () => root.style.setProperty(name, `${el.getBoundingClientRect().height}px`)
    set()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    ro?.observe(el)
    window.addEventListener('resize', set)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', set)
      root.style.setProperty(name, '0px')
    }
  }, [ref, name])
}
