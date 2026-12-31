import { Link } from 'react-router-dom'
import Logo from './components/Logo'
import { LEGAL_DOCS, LEGAL_UPDATED } from './legalContent'
import { usePageTitle } from './pageTitle'

export default function Legal({ doc }) {
  const page = LEGAL_DOCS[doc]
  const other = doc === 'privacy' ? 'terms' : 'privacy'
  usePageTitle(page.title)
  return (
    <div className="legal">
      <header className="legal-top">
        <Link to="/" className="legal-logo" aria-label="SNARP home"><Logo /></Link>
        <nav className="legal-tabs" aria-label="Legal">
          <Link to="/privacy" className={doc === 'privacy' ? 'active' : ''} aria-current={doc === 'privacy' ? 'page' : undefined}>Privacy</Link>
          <Link to="/terms" className={doc === 'terms' ? 'active' : ''} aria-current={doc === 'terms' ? 'page' : undefined}>Terms</Link>
        </nav>
      </header>
      <main className="legal-body">
        <h1>{page.title}</h1>
        <p className="legal-date">Updated {LEGAL_UPDATED}</p>
        {page.sections.map((section) => (
          <section key={section.heading} className="legal-section">
            <h2>{section.heading}</h2>
            <ul>
              {section.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        ))}
        <p className="legal-next"><Link to={`/${other}`}>{LEGAL_DOCS[other].title}</Link></p>
      </main>
    </div>
  )
}
