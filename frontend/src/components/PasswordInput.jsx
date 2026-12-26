import { useState } from 'react'
import { Eye, EyeSlash } from '@phosphor-icons/react'

// A password box with a show/hide button. Place it inside a "field password" wrapper.
export default function PasswordInput(props) {
  const [visible, setVisible] = useState(false)
  return (
    <>
      <input {...props} type={visible ? 'text' : 'password'} />
      <button type="button" className="icon-btn" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible((value) => !value)}>
        {visible ? <EyeSlash size={17} /> : <Eye size={17} />}
      </button>
    </>
  )
}
