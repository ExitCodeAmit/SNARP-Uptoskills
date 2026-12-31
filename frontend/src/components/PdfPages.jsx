import { useEffect, useRef, useState } from 'react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export default function PdfPages({ url, title }) {
  const ref = useRef(null)
  const [state, setState] = useState({ pages: 0, error: '' })
  const [current, setCurrent] = useState(1)

  useEffect(() => {
    const box = ref.current
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const rendered = new Map()
    const slots = []
    let cancelled = false
    let pdf = null
    let width = box.clientWidth

    const draw = async (slot) => {
      const number = Number(slot.dataset.page)
      if (!pdf || rendered.has(number)) return
      const token = {}
      rendered.set(number, token)
      try {
        const page = await pdf.getPage(number)
        if (cancelled || rendered.get(number) !== token) return
        const base = page.getViewport({ scale: 1 })
        slot.style.aspectRatio = `${base.width} / ${base.height}`
        const viewport = page.getViewport({ scale: (width / base.width) * ratio })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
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

    const near = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) draw(entry.target)
        else release(entry.target)
      }
    }, { rootMargin: '150% 0px' })

    const reading = new IntersectionObserver((entries) => {
      const shown = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (shown) setCurrent(Number(shown.target.dataset.page))
    }, { threshold: 0.4 })

    const resize = new ResizeObserver(() => {
      const next = box.clientWidth
      if (!next || Math.abs(next - width) < 8) return
      width = next
      near.disconnect()
      slots.forEach(release)
      slots.forEach((slot) => near.observe(slot))
    })

    const task = getDocument({ url, isEvalSupported: false })
    task.promise
      .then(async (doc) => {
        if (cancelled) return
        pdf = doc
        const first = (await doc.getPage(1)).getViewport({ scale: 1 })
        if (cancelled) return
        for (let number = 1; number <= doc.numPages; number += 1) {
          const slot = document.createElement('div')
          slot.className = 'pdf-page'
          slot.dataset.page = String(number)
          slot.style.aspectRatio = `${first.width} / ${first.height}`
          slot.setAttribute('role', 'img')
          slot.setAttribute('aria-label', `Page ${number} of ${doc.numPages}`)
          box.append(slot)
          slots.push(slot)
          near.observe(slot)
          reading.observe(slot)
        }
        resize.observe(box)
        setState({ pages: doc.numPages, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setState({ pages: 0, error: err?.message || 'Could not open this PDF.' })
      })

    return () => {
      cancelled = true
      near.disconnect()
      reading.disconnect()
      resize.disconnect()
      rendered.forEach((token) => token.task?.cancel())
      task.destroy()
      box.replaceChildren()
    }
  }, [url])

  return (
    <div className="pdf-pages-wrap" aria-label={`PDF: ${title}`}>
      {!state.pages && !state.error && <p className="pdf-pages-note">Opening the PDF…</p>}
      {state.error && <p className="pdf-pages-note" role="alert">This PDF could not be shown here. Use the download button above to open it.</p>}
      <div ref={ref} className="pdf-pages" />
      {state.pages > 1 && <p className="pdf-page-count">{current} / {state.pages}</p>}
    </div>
  )
}
