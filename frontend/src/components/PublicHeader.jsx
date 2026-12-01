import { Link, useLocation } from 'react-router-dom'
import { Compass, SignIn, UserPlus } from '@phosphor-icons/react'
import logo from '../assets/logo.png'
import '../Explore.css'

// Top bar for public pages (Explore, shared posts): logo, Explore, Log in and Sign up.
// Logging in from here brings the visitor back to the same page.
export default function PublicHeader() {
  const location = useLocation()
  const next = encodeURIComponent(`${location.pathname}${location.search}`)
  return (
    <header className="explore-top">
      <Link to="/" className="explore-logo" aria-label="SNARP home"><img src={logo} alt="UptoSkills" /></Link>
      <Link to="/explore" className="explore-badge"><Compass size={16} weight="bold" /> Explore</Link>
      <nav className="explore-auth" aria-label="Account">
        <Link to={`/login?next=${next}`} className="btn btn-ghost btn-sm"><SignIn size={16} /> Log in</Link>
        <Link to={`/signup?next=${next}`} className="btn btn-primary btn-sm"><UserPlus size={16} /> Sign up</Link>
      </nav>
    </header>
  )
}
