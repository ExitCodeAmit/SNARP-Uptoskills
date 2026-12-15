import { useState } from 'react'
import { FilePdf, ImageSquare, Paperclip, Plus, X } from '@phosphor-icons/react'
import { api } from '../api'
import ConfirmDialog from './ConfirmDialog'
import { REPORT_REASONS } from '../reportReasons'

const MAX_FILES = 3
const MAX_LINKS = 3
const MAX_BYTES = 5 * 1024 * 1024
const SUCCESS = 'Your report has been submitted successfully. Our moderation team will review it.'

const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

export default function ReportContentDialog({ contentType, contentId, onClose, onSent }) {
  const [form, setForm] = useState({ category: 'copyright', description: '', originalUrl: '' })
  const [links, setLinks] = useState([''])
  const [files, setFiles] = useState([])
  const [fileError, setFileError] = useState('')
  const [done, setDone] = useState(false)
  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  const noun = contentType === 'reel' ? 'reel' : 'post'

  const addFiles = (event) => {
    const picked = [...event.target.files]
    event.target.value = ''
    setFileError('')
    const accepted = []
    for (const file of picked) {
      if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type) && file.type !== 'application/pdf') { setFileError(`${file.name} is not an image or PDF.`); continue }
      if (file.size > MAX_BYTES) { setFileError(`${file.name} is larger than 5 MB.`); continue }
      accepted.push(file)
    }
    setFiles((current) => {
      const next = [...current, ...accepted]
      if (next.length > MAX_FILES) setFileError(`You can attach up to ${MAX_FILES} files.`)
      return next.slice(0, MAX_FILES)
    })
  }

  const send = async () => {
    const description = form.description.trim()
    if (description.length < 10) throw new Error('Describe the problem in at least 10 characters.')
    const body = new FormData()
    body.append('category', form.category)
    body.append('description', description)
    body.append('originalUrl', form.originalUrl.trim())
    body.append('links', JSON.stringify(links.map((link) => link.trim()).filter(Boolean)))
    files.forEach((file) => body.append('evidence', file))
    try {
      await api(`/${noun}s/${contentId}/report`, { method: 'POST', body })
    } catch (err) {
      if (err.code === 'already_reported') { onSent?.(); onClose(); return }
      throw err
    }
    onSent?.()
    setDone(true)
  }

  if (done) {
    return <ConfirmDialog key="sent" title="Report sent" message={SUCCESS} tone="primary" confirmText="Done" cancelText="" onCancel={onClose} onConfirm={onClose} />
  }

  return (
    <ConfirmDialog
      key="form"
      title={`Report this ${noun}`}
      message="Only SNARP moderators see reports. The person who posted it is not told who reported it."
      confirmText="Submit report" tone="primary" onCancel={onClose} onConfirm={send}
    >
      <div className="report-paper report-content">
        <fieldset className="report-paper-reasons">
          <legend>Report reason</legend>
          {REPORT_REASONS.map((reason) => (
            <label key={reason.value} className={form.category === reason.value ? 'active' : ''}>
              <input type="radio" name={`report-reason-${noun}-${contentId}`} value={reason.value} checked={form.category === reason.value} onChange={set('category')} />
              <span><strong>{reason.label}</strong><small>{reason.hint}</small></span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor={`report-description-${contentId}`}>Description</label>
          <textarea id={`report-description-${contentId}`} rows={3} value={form.description} onChange={set('description')} maxLength={1000}
            placeholder="Explain what was copied and how you know it is yours" required />
          <small className="report-content-count">{form.description.trim().length}/1000 · at least 10 characters</small>
        </div>
        <div className="field">
          <label htmlFor={`report-original-${contentId}`}>Original content link (optional)</label>
          <input id={`report-original-${contentId}`} type="url" value={form.originalUrl} onChange={set('originalUrl')} maxLength={500} placeholder="https://" />
        </div>
        <div className="field">
          <span className="report-content-label">Evidence links (optional)</span>
          {links.map((link, index) => (
            <div className="report-content-link" key={index}>
              <input type="url" aria-label={`Evidence link ${index + 1}`} value={link} maxLength={500} placeholder="Screenshot, archive or page link"
                onChange={(event) => setLinks((current) => current.map((item, i) => (i === index ? event.target.value : item)))} />
              {links.length > 1 && (
                <button type="button" className="icon-btn" aria-label={`Remove link ${index + 1}`} onClick={() => setLinks((current) => current.filter((_, i) => i !== index))}><X size={14} /></button>
              )}
            </div>
          ))}
          {links.length < MAX_LINKS && (
            <button type="button" className="btn btn-ghost btn-sm report-content-add" onClick={() => setLinks((current) => [...current, ''])}><Plus size={14} /> Add another link</button>
          )}
        </div>
        <div className="field">
          <span className="report-content-label">Evidence files (optional)</span>
          {files.length > 0 && (
            <ul className="report-content-files">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  {file.type === 'application/pdf' ? <FilePdf size={16} /> : <ImageSquare size={16} />}
                  <span>{file.name}</span>
                  <small>{sizeLabel(file.size)}</small>
                  <button type="button" className="icon-btn" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}><X size={14} /></button>
                </li>
              ))}
            </ul>
          )}
          {files.length < MAX_FILES && (
            <label className="btn btn-ghost btn-sm report-content-add">
              <Paperclip size={14} /> Attach screenshots or the original PDF
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/gif,image/webp,application/pdf" multiple onChange={addFiles} />
            </label>
          )}
          <small className="report-content-count">Up to {MAX_FILES} images or PDFs, 5 MB each</small>
          {fileError && <p className="field-error" role="alert">{fileError}</p>}
        </div>
      </div>
    </ConfirmDialog>
  )
}
