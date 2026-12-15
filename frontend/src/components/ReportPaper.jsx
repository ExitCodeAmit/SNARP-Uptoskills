import { useState } from 'react'
import { Flag, LinkSimple } from '@phosphor-icons/react'
import { api } from '../api'
import ReportSheet, { ReportChips, ReportField } from './ReportSheet'

const REASONS = [
  { value: 'duplicate', short: 'Duplicate', label: 'Duplicate', hint: 'The same paper is already on SNARP or published elsewhere' },
  { value: 'plagiarism', short: 'Plagiarised', label: 'Plagiarised', hint: 'Copied from someone else’s work without credit' },
  { value: 'other', short: 'Other', label: 'Something else', hint: 'Another problem with this paper' },
]

export default function ReportPaper({ paperId }) {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)} disabled={sent}>
        <Flag size={15} /> {sent ? 'Reported' : 'Report'}
      </button>
      {open && <ReportPaperDialog paperId={paperId} onClose={() => setOpen(false)} onSent={() => setSent(true)} />}
    </>
  )
}

export function ReportPaperDialog({ paperId, onClose, onSent }) {
  const [reason, setReason] = useState('duplicate')
  const [original, setOriginal] = useState('')
  const [details, setDetails] = useState('')
  const other = reason === 'other'
  const length = details.trim().length
  const send = async () => {
    try {
      await api(`/papers/${paperId}/report`, { method: 'POST', body: { reason, original, details } })
    } catch (err) {
      if (err.status === 409) { onSent?.(); return false }
      throw err
    }
    onSent?.()
  }
  return (
    <ReportSheet title="Report paper" canSubmit={!other || length >= 10} onSubmit={send} onClose={onClose}>
      <ReportField label="Reason">
        <ReportChips name={`report-paper-${paperId}`} options={REASONS} value={reason} onChange={setReason} />
      </ReportField>
      {!other && (
        <ReportField label="Original" optional htmlFor={`report-original-${paperId}`}>
          <div className="report-input-icon">
            <LinkSimple size={15} aria-hidden="true" />
            <input id={`report-original-${paperId}`} value={original} onChange={(e) => setOriginal(e.target.value)} maxLength={500} placeholder="SNARP, DOI or web link" />
          </div>
        </ReportField>
      )}
      <ReportField label="Details" optional={!other} htmlFor={`report-details-${paperId}`}>
        <textarea id={`report-details-${paperId}`} rows={3} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000}
          placeholder={other ? 'Describe the problem (at least 10 characters)' : 'Which parts are copied?'} />
        <span className="report-field-meta"><span /><span>{length}/1000</span></span>
      </ReportField>
    </ReportSheet>
  )
}
