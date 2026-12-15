import { useRef, useState } from 'react'
import { FilePdf, ImageSquare, LinkSimple, Paperclip, Plus, X } from '@phosphor-icons/react'
import { api } from '../api'
import ReportSheet, { ReportChips, ReportField } from './ReportSheet'
import { REPORT_REASONS } from '../reportReasons'

const MAX_FILES = 3
const MAX_LINKS = 3
const MAX_BYTES = 5 * 1024 * 1024
const MIN_DESCRIPTION = 10
const MAX_DESCRIPTION = 1000
const FILE_TYPES = /^(image\/(jpeg|png|gif|webp)|application\/pdf)$/

export default function ReportContentDialog({ contentType, contentId, onClose, onSent }) {
  const noun = contentType === 'reel' ? 'reel' : 'post'
  const [category, setCategory] = useState('copyright')
  const [description, setDescription] = useState('')
  const [originalUrl, setOriginalUrl] = useState('')
  const [links, setLinks] = useState([])
  const [files, setFiles] = useState([])
  const [fileError, setFileError] = useState('')
  const [touched, setTouched] = useState(false)
  const inputRef = useRef(null)
  const length = description.trim().length
  const tooShort = length < MIN_DESCRIPTION

  const addFiles = (list) => {
    setFileError('')
    const accepted = []
    for (const file of list) {
      if (!FILE_TYPES.test(file.type)) { setFileError('Only images or PDFs.'); continue }
      if (file.size > MAX_BYTES) { setFileError('Max 5 MB per file.'); continue }
      accepted.push(file)
    }
    setFiles((current) => [...current, ...accepted].slice(0, MAX_FILES))
  }

  const send = async () => {
    const body = new FormData()
    body.append('category', category)
    body.append('description', description.trim())
    body.append('originalUrl', originalUrl.trim())
    body.append('links', JSON.stringify(links.map((link) => link.trim()).filter(Boolean)))
    files.forEach((file) => body.append('evidence', file))
    try {
      await api(`/${noun}s/${contentId}/report`, { method: 'POST', body })
    } catch (err) {
      if (err.code === 'already_reported') { onSent?.(); return false }
      throw err
    }
    onSent?.()
  }

  return (
    <ReportSheet title={`Report ${noun}`} canSubmit={!tooShort} onSubmit={send} onClose={onClose}>
      <ReportField label="Reason">
        <ReportChips name={`report-${noun}-${contentId}`} options={REPORT_REASONS} value={category} onChange={setCategory} />
      </ReportField>

      <ReportField label="Details" htmlFor={`report-description-${contentId}`}>
        <textarea id={`report-description-${contentId}`} rows={3} value={description} maxLength={MAX_DESCRIPTION}
          className={touched && tooShort ? 'has-error' : ''}
          onChange={(event) => setDescription(event.target.value)} onBlur={() => setTouched(true)}
          placeholder="What was copied, and how do you know it is yours?" aria-invalid={touched && tooShort} />
        <span className="report-field-meta">
          <span>{touched && tooShort ? `At least ${MIN_DESCRIPTION} characters` : ''}</span>
          <span>{length}/{MAX_DESCRIPTION}</span>
        </span>
      </ReportField>

      <ReportField label="Evidence" optional>
        <div className="report-input-icon">
          <LinkSimple size={15} aria-hidden="true" />
          <input type="url" inputMode="url" value={originalUrl} maxLength={500} aria-label="Link to the original"
            onChange={(event) => setOriginalUrl(event.target.value)} placeholder="Link to the original" />
        </div>
        {links.map((link, index) => (
          <div className="report-input-icon" key={index}>
            <LinkSimple size={15} aria-hidden="true" />
            <input type="url" inputMode="url" value={link} maxLength={500} aria-label={`Extra link ${index + 1}`} placeholder="Another link"
              onChange={(event) => setLinks((current) => current.map((item, i) => (i === index ? event.target.value : item)))} />
            <button type="button" className="icon-btn" aria-label="Remove link" onClick={() => setLinks((current) => current.filter((_, i) => i !== index))}><X size={13} /></button>
          </div>
        ))}
        <div className="report-evidence-row">
          {links.length < MAX_LINKS && (
            <button type="button" className="report-text-btn" onClick={() => setLinks((current) => [...current, ''])}><Plus size={13} weight="bold" /> Link</button>
          )}
          {files.length < MAX_FILES && (
            <button type="button" className="report-text-btn" onClick={() => inputRef.current?.click()}><Paperclip size={13} weight="bold" /> Image or PDF</button>
          )}
          <input ref={inputRef} type="file" className="sr-only" tabIndex={-1} aria-label="Attach files" multiple
            accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
            onChange={(event) => { addFiles([...event.target.files]); event.target.value = '' }} />
          {files.map((file, index) => (
            <span className="report-file" key={`${file.name}-${index}`}>
              {file.type === 'application/pdf' ? <FilePdf size={14} aria-hidden="true" /> : <ImageSquare size={14} aria-hidden="true" />}
              <span>{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}><X size={12} /></button>
            </span>
          ))}
        </div>
        {fileError && <p className="report-field-error" role="alert">{fileError}</p>}
      </ReportField>
    </ReportSheet>
  )
}
