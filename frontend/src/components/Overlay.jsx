import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowSquareOut, CornersIn, CornersOut, DownloadSimple, FilePdf, X } from '@phosphor-icons/react'

let openCount = 0

const PdfPages = lazy(() => import('./PdfPages'))

const canShowPdfInline = () => typeof navigator !== 'undefined' && navigator.pdfViewerEnabled === true
  && !window.matchMedia('(pointer: coarse)').matches

// A modal layer rendered inside the app shell so it keeps the theme. Closes on Escape or a click on the backdrop,
// locks page scrolling while open and gives focus back to whatever opened it.
export function Overlay({ className = '', panelClassName = '', label, labelledBy, onClose, children }) {
  const panelRef = useRef(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])

  useEffect(() => {
    const opener = document.activeElement
    openCount += 1
    document.documentElement.classList.add('overlay-open')
    const key = (event) => { if (event.key === 'Escape') { event.stopPropagation(); closeRef.current() } }
    document.addEventListener('keydown', key)
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', key)
      openCount -= 1
      if (openCount === 0 && !document.querySelector('.story-overlay')) document.documentElement.classList.remove('overlay-open')
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div className={`overlay ${className}`} onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div ref={panelRef} className={`overlay-panel ${panelClassName}`} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={labelledBy} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.querySelector('.shell') ?? document.body,
  )
}

export function PdfReader({ url, title, filename = 'paper.pdf', onClose }) {
  const [fullscreen, setFullscreen] = useState(false)

  const toggleFullscreen = async () => {
    const panel = document.querySelector('.pdf-reader .overlay-panel')
    try {
      if (!document.fullscreenElement && panel?.requestFullscreen) {
        await panel.requestFullscreen()
        setFullscreen(true)
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen()
        setFullscreen(false)
      } else {
        setFullscreen((value) => !value)
      }
    } catch {
      setFullscreen((value) => !value)
    }
  }

  useEffect(() => {
    const onFsChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  return (
    <Overlay
      className="pdf-reader"
      panelClassName={fullscreen ? 'pdf-reader-fullscreen' : ''}
      label={`PDF: ${title ?? filename}`}
      onClose={onClose}
    >
      <header className="pdf-reader-head">
        <span className="pdf-reader-icon" aria-hidden="true"><FilePdf size={20} weight="duotone" /></span>
        <span className="pdf-reader-title">
          <strong title={title ?? filename}>{title ?? filename}</strong>
          {title && <small>{filename}</small>}
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {fullscreen ? <CornersIn size={18} /> : <CornersOut size={18} />}
        </button>
        <a className="icon-btn" href={url} target="_blank" rel="noreferrer" title="Open in a new tab" aria-label="Open in a new tab"><ArrowSquareOut size={18} /></a>
        <a className="icon-btn" href={url} download={filename} title="Download" aria-label={`Download ${filename}`}><DownloadSimple size={18} /></a>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close PDF" title="Close"><X size={18} /></button>
      </header>
      {canShowPdfInline()
        ? <iframe className="pdf-reader-frame" title={`PDF: ${title ?? filename}`} src={url} />
        : <Suspense fallback={<div className="pdf-pages-shell"><div className="pdf-pages-status"><span className="pdf-spinner" aria-hidden="true" /><p>Opening the PDF…</p></div></div>}><PdfPages url={url} title={title ?? filename} /></Suspense>}
    </Overlay>
  )
}
