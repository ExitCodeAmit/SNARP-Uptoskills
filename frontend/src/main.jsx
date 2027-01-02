import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/fraunces/opsz.css'
import './index.css'
import './theme-breeze.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'
import { hasSession } from './api'
import { applyStoredTheme } from './theme'

if (hasSession()) applyStoredTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary variant="full">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

import './post-card-comments-polish.css'
