import { X } from '@phosphor-icons/react'
import { AuthForm } from '../Auth'
import { Overlay } from './Overlay'
import logo from '../assets/logo.png'

export default function AuthModal({ mode, reason, onModeChange, onAuth, onClose }) {
  return (
    <Overlay className="auth-modal" labelledBy="auth-modal-title" onClose={onClose}>
      <div className="auth-modal-head">
        <div className="auth-modal-brand">
          <img src={logo} alt="SNARP" />
          <p id="auth-modal-title">{reason || 'Log in or create an account to interact with posts on SNARP.'}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close login popup">
          <X size={18} />
        </button>
      </div>

      <div className="auth-modal-tabs" role="tablist" aria-label="Authentication options">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          className={mode === 'login' ? 'active' : ''}
          onClick={() => onModeChange('login')}
        >
          Log in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          className={mode === 'signup' ? 'active' : ''}
          onClick={() => onModeChange('signup')}
        >
          Sign up
        </button>
      </div>

      <div className="auth-modal-body">
        <AuthForm key={mode} mode={mode} onAuth={onAuth} inModal onSwitchMode={onModeChange} />
      </div>

      <div className="auth-modal-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Continue browsing as guest
        </button>
      </div>
    </Overlay>
  )
}
