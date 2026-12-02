import { useEffect, useRef, useState } from 'react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export default function PdfPages({ url, title }) {
  const ref = useRef(null)
  const [state, setState] = useState({ pages: 0, error: '' })

  useEffect(() => {
    const box = ref.current
    let cancelled = false
    const task = getDocument({ url, isEvalSupported: false })
    task.promise.then(async (pdf) => {
      if (cancelled) return
      setState({ pages: pdf.numPages, error: '' })
      const width = box.clientWidth
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      for (let number = 1; number <= pdf.numPages && !cancelled; number += 1) {
        const page = await pdf.getPage(number)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: (width / base.width) * ratio })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.className = 'pdf-page'
        canvas.setAttribute('aria-label', `Page ${number} of ${pdf.numPages}`)
        canvas.setAttribute('role', 'img')
        box.append(canvas)
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise
      }
    }).catch((err) => {
      if (!cancelled) setState({ pages: 0, error: err?.message || 'Could not open this PDF.' })
    })
    return () => {
      cancelled = true
      task.destroy()
      box.replaceChildren()
    }
  }, [url])

  return (
    <div className="pdf-pages-wrap" aria-label={`PDF: ${title}`}>
      {!state.pages && !state.error && <p className="pdf-pages-note">Opening the PDF…</p>}
      {state.error && <p className="pdf-pages-note" role="alert">This PDF could not be shown here. Use the download button above to open it.</p>}
      <div ref={ref} className="pdf-pages" />
    </div>
  )
}
