import { useEffect, useRef, useState } from 'react'
import { ArrowsHorizontal, CaretLeft, CaretRight, MagnifyingGlassMinus, MagnifyingGlassPlus } from '@phosphor-icons/react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const ZOOM_MIN = 0.6
const ZOOM_MAX = 2.4
const ZOOM_STEP = 0.2

export default function PdfPages({ url, title }) {
  const viewportRef = useRef(null)
  const stackRef = useRef(null)
  const pdfRef = useRef(null)

  const [state, setState] = useState({ loading: true, pages: 0, error: '' })
  const [currentPage, setCurrentPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [fitWidth, setFitWidth] = useState(true)
  const [containerWidth, setContainerWidth] = useState(0)

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    let timer = null
    const update = () => {
      const w = Math.max(240, el.clientWidth - 24)
      setContainerWidth((prev) => (Math.abs(prev - w) > 8 ? w : prev))
    }
    update()
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(update, 160)
    })
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const task = getDocument({ url, isEvalSupported: false })
    pdfRef.current = null

    task.promise
      .then((pdf) => {
        if (cancelled) return
        pdfRef.current = pdf
        setCurrentPage(1)
        setState({ loading: false, pages: pdf.numPages, error: '' })
      })
      .catch((err) => {
        if (!cancelled) {
          setState({ loading: false, pages: 0, error: err?.message || 'Could not open this PDF.' })
        }
      })

    return () => {
      cancelled = true
      pdfRef.current = null
      task.destroy()
    }
  }, [url])

  useEffect(() => {
    const pdf = pdfRef.current
    const stack = stackRef.current
    const root = viewportRef.current
    if (!pdf || !stack || !root || !containerWidth) return

    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const rendered = new Map()
    const slots = []
    let cancelled = false

    const sizeFor = (base) => {
      const fitScale = containerWidth / base.width
      const cssScale = fitWidth ? fitScale * zoom : zoom
      return {
        cssScale,
        cssWidth: Math.floor(base.width * cssScale),
        cssHeight: Math.floor(base.height * cssScale),
      }
    }

    const draw = async (slot) => {
      const number = Number(slot.dataset.page)
      if (rendered.has(number)) return
      const token = {}
      rendered.set(number, token)
      try {
        const page = await pdf.getPage(number)
        if (cancelled || rendered.get(number) !== token) return
        const base = page.getViewport({ scale: 1 })
        const { cssScale, cssWidth, cssHeight } = sizeFor(base)
        slot.style.width = `${cssWidth}px`
        slot.style.aspectRatio = `${base.width} / ${base.height}`

        const viewport = page.getViewport({ scale: cssScale * ratio })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = `${cssWidth}px`
        canvas.style.height = `${cssHeight}px`
        canvas.className = 'pdf-page'
        canvas.setAttribute('aria-label', `Page ${number} of ${pdf.numPages}`)
        canvas.setAttribute('role', 'img')

        token.task = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport })
        await token.task.promise
        if (cancelled || rendered.get(number) !== token) return
        slot.replaceChildren(canvas)
      } catch {
        if (rendered.get(number) === token) rendered.delete(number)
      }
    }

    const release = (slot) => {
      const number = Number(slot.dataset.page)
      rendered.get(number)?.task?.cancel()
      rendered.delete(number)
      slot.replaceChildren()
    }

    const near = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) draw(entry.target)
          else release(entry.target)
        }
      },
      { root, rootMargin: '150% 0px' },
    )

    const reading = new IntersectionObserver(
      (entries) => {
        const shown = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (shown) setCurrentPage(Number(shown.target.dataset.page))
      },
      { root, threshold: 0.4 },
    )

    stack.replaceChildren()
    pdf.getPage(1).then((firstPage) => {
      if (cancelled) return
      const first = firstPage.getViewport({ scale: 1 })
      const { cssWidth } = sizeFor(first)
      for (let number = 1; number <= pdf.numPages; number += 1) {
        const slot = document.createElement('div')
        slot.className = 'pdf-page-slot pdf-page'
        slot.dataset.page = String(number)
        slot.style.width = `${cssWidth}px`
        slot.style.aspectRatio = `${first.width} / ${first.height}`
        slot.setAttribute('role', 'img')
        slot.setAttribute('aria-label', `Page ${number} of ${pdf.numPages}`)
        stack.append(slot)
        slots.push(slot)
        near.observe(slot)
        reading.observe(slot)
      }
    }).catch((err) => {
      if (!cancelled) {
        setState((prev) => ({ ...prev, error: err?.message || 'Could not render this PDF.' }))
      }
    })

    return () => {
      cancelled = true
      near.disconnect()
      reading.disconnect()
      rendered.forEach((token) => token.task?.cancel())
      stack.replaceChildren()
    }
  }, [state.pages, containerWidth, zoom, fitWidth])

  const jumpToPage = (target) => {
    const clamped = Math.max(1, Math.min(state.pages || 1, target))
    setCurrentPage(clamped)
    const slot = stackRef.current?.querySelector(`[data-page="${clamped}"]`)
    slot?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const zoomOut = () => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 10) / 10))
  const zoomIn = () => setZoom((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 10) / 10))
  const toggleFitWidth = () => {
    setFitWidth((prev) => !prev)
    setZoom(1)
  }

  return (
    <div className="pdf-pages-shell" aria-label={`PDF: ${title}`}>
      <div className="pdf-toolbar" role="toolbar" aria-label="PDF controls">
        <div className="pdf-toolbar-group">
          <button
            type="button"
            className="pdf-toolbar-btn"
            onClick={() => jumpToPage(currentPage - 1)}
            disabled={!state.pages || currentPage <= 1}
            aria-label="Previous page"
            title="Previous page"
          >
            <CaretLeft size={15} weight="bold" />
          </button>
          <span className="pdf-toolbar-label" aria-live="polite">
            {state.pages ? `${currentPage} / ${state.pages}` : '— / —'}
          </span>
          <button
            type="button"
            className="pdf-toolbar-btn"
            onClick={() => jumpToPage(currentPage + 1)}
            disabled={!state.pages || currentPage >= state.pages}
            aria-label="Next page"
            title="Next page"
          >
            <CaretRight size={15} weight="bold" />
          </button>
        </div>

        <div className="pdf-toolbar-group">
          <button
            type="button"
            className="pdf-toolbar-btn"
            onClick={zoomOut}
            disabled={!state.pages || zoom <= ZOOM_MIN}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <MagnifyingGlassMinus size={15} />
          </button>
          <span className="pdf-toolbar-zoom">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="pdf-toolbar-btn"
            onClick={zoomIn}
            disabled={!state.pages || zoom >= ZOOM_MAX}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <MagnifyingGlassPlus size={15} />
          </button>
          <button
            type="button"
            className={`pdf-toolbar-btn ${fitWidth ? 'active' : ''}`}
            onClick={toggleFitWidth}
            disabled={!state.pages}
            aria-pressed={fitWidth}
            title="Fit to width"
          >
            <ArrowsHorizontal size={15} />
            <span>Fit</span>
          </button>
        </div>
      </div>

      <div ref={viewportRef} className="pdf-pages-viewport">
        {state.loading && (
          <div className="pdf-pages-status" aria-busy="true">
            <span className="pdf-spinner" aria-hidden="true" />
            <p>Opening the PDF…</p>
          </div>
        )}
        {state.error && (
          <div className="pdf-pages-status" role="alert">
            <p>This PDF could not be shown here. Use the download button above to open it.</p>
          </div>
        )}
        <div ref={stackRef} className="pdf-pages-stack" />
      </div>
    </div>
  )
}
