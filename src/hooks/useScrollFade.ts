import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * For a sideways-scrolling row: whether there is more to see on the left / right
 * (to show a soft fade on that edge). Attach `ref` and `onScroll` to the row.
 */
export function useScrollFade<T extends HTMLElement>(deps: unknown[] = []) {
  const ref = useRef<T>(null)
  const [fade, setFade] = useState({ left: false, right: false })
  const onScroll = useCallback(() => {
    const el = ref.current
    if (!el) return
    setFade({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    })
  }, [])
  useEffect(() => {
    onScroll()
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(onScroll)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-measure when the content changes
  }, [onScroll, ...deps])
  return { ref, fade, onScroll }
}
