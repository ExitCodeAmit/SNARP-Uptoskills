import { useRef, useState } from 'react'
import { FilePdf, ImageSquare, LinkSimple, Plus, UploadSimple, X } from '@phosphor-icons/react'
import { api } from '../api'
import ReportSheet, { ReportOptions, ReportStep } from './ReportSheet'
import { REPORT_REASONS } from '../reportReasons'

const MAX_FILES = 3
const MAX_LINKS = 3
const MAX_BYTES = 5 * 1024 * 1024
const MIN_DESCRIPTION = 10
const MAX_DESCRIPTION = 1000
const FILE_TYPES = /^(image\/(jpeg|png|gif|webp)|application\/pdf)$/

const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

export default function ReportContentDialog({ contentType, contentId, onClose, onSent }) {
  const noun = contentType === 'reel' ? 'reel' : 'post'
  const [category, setCategory] = useState('copyright')
  const [description, setDescription] = useState('')
  const [originalUrl, setOriginalUrl] = useState('')
  const [links, setLinks] = useState([])
  const [files, setFiles] = useState([])
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [touched, setTouched] = useState(false)
  const inputRef = useRef(null)
  const length = description.trim().length
  const tooShort = length < MIN_DESCRIPTION

  const addFiles = (list) => {
    setFileError('')
    const accepted = []
    for (const file of list) {
      if (!FILE_TYPES.test(file.type)) { setFileError(`${file.name} is not an image or PDF.`); continue }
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
    <ReportSheet
      title={`Report this ${noun}`}
      subtitle="Tell us what is wrong. A moderator reviews every report."
      canSubmit={!tooShort}
      onSubmit={send}
      onClose={onClose}
    >
      <ReportStep number={1} title="What is the issue?">
        <ReportOptions name={`report-${noun}-${contentId}`} options={REPORT_REASONS} value={category} onChange={setCategory} />
      </ReportStep>

      <ReportStep number={2} title="Describe the problem" hint="Explain what was copied and how you know the original is yours.">
        <div className={`report-field ${touched && tooShort ? 'has-error' : ''}`}>
          <label className="sr-only" htmlFor={`report-description-${contentId}`}>Description</label>
          <textarea id={`report-description-${contentId}`} rows={4} value={description} maxLength={MAX_DESCRIPTION}
            onChange={(event) => setDescription(event.target.value)} onBlur={() => setTouched(true)}
            placeholder="For example: this is my lecture PDF from March. The uploader removed my name from the first page."
            aria-invalid={touched && tooShort} aria-describedby={`report-description-help-${contentId}`} />
          <div className="report-field-meta" id={`report-description-help-${contentId}`}>
            <span>{touched && tooShort ? `Write at least ${MIN_DESCRIPTION} characters.` : 'Required'}</span>
            <span>{length} / {MAX_DESCRIPTION}</span>
          </div>
        </div>
      </ReportStep>

      <ReportStep number={3} title="Add evidence" hint="Optional, but it helps moderators decide faster.">
        <div className="report-field">
          <label htmlFor={`report-original-${contentId}`}>Link to your original</label>
          <div className="report-input-icon">
            <LinkSimple size={16} aria-hidden="true" />
            <input id={`report-original-${contentId}`} type="url" inputMode="url" value={originalUrl} maxLength={500}
              onChange={(event) => setOriginalUrl(event.target.value)} placeholder="https://" />
          </div>
        </div>

        {links.map((link, index) => (
          <div className="report-field" key={index}>
            <label htmlFor={`report-link-${contentId}-${index}`}>Supporting link {index + 1}</label>
            <div className="report-input-icon">
              <LinkSimple size={16} aria-hidden="true" />
              <input id={`report-link-${contentId}-${index}`} type="url" inputMode="url" value={link} maxLength={500} placeholder="Screenshot, archive or page link"
                onChange={(event) => setLinks((current) => current.map((item, i) => (i === index ? event.target.value : item)))} />
              <button type="button" className="icon-btn" aria-label={`Remove supporting link ${index + 1}`}
                onClick={() => setLinks((current) => current.filter((_, i) => i !== index))}><X size={14} /></button>
            </div>
          </div>
        ))}
        {links.length < MAX_LINKS && (
          <button type="button" className="report-add-link" onClick={() => setLinks((current) => [...current, ''])}>
            <Plus size={14} weight="bold" /> Add a supporting link
          </button>
        )}

        <div className="report-field">
          <span className="report-field-label">Files</span>
          {files.length < MAX_FILES && (
            <div
              className={`report-drop ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles([...event.dataTransfer.files]) }}
            >
              <UploadSimple size={20} aria-hidden="true" />
              <p>
                Drop screenshots or the original PDF here, or{' '}
                <button type="button" onClick={() => inputRef.current?.click()}>browse files</button>
              </p>
              <small>JPG, PNG, GIF, WebP or PDF · up to {MAX_FILES} files · 5 MB each</small>
              <input ref={inputRef} type="file" className="sr-only" tabIndex={-1} aria-label="Attach evidence files"
                accept="image/jpeg,image/png,image/gif,image/webp,application/pdf" multiple
                onChange={(event) => { addFiles([...event.target.files]); event.target.value = '' }} />
            </div>
          )}
          {files.length > 0 && (
            <ul className="report-files">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  <span className="report-file-icon" aria-hidden="true">{file.type === 'application/pdf' ? <FilePdf size={18} /> : <ImageSquare size={18} />}</span>
                  <span className="report-file-name">{file.name}</span>
                  <small>{sizeLabel(file.size)}</small>
                  <button type="button" className="icon-btn" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}><X size={14} /></button>
                </li>
              ))}
            </ul>
          )}
          {fileError && <p className="report-field-error" role="alert">{fileError}</p>}
        </div>
      </ReportStep>
    </ReportSheet>
  )
}
