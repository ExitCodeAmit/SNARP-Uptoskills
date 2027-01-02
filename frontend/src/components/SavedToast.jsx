import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from '@phosphor-icons/react'

// Short success pop-up for changes that apply at once. Give it a new key to show it again.
export default function SavedToast({ message = 'Saved' }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 3000)
    return () => clearTimeout(timer)
  }, [])
  if (!visible) return null
  return createPortal(
    <div className="save-toast" role="status"><Check size={16} weight="bold" /> {message}</div>,
    document.body,
  )
}
