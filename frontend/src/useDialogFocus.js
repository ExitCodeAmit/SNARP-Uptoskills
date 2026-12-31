import { useEffect, useRef } from 'react'

export function useDialogFocus() {
  const ref = useRef(null)
  useEffect(() => {
    const opener = document.activeElement
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [])
  return ref
}
