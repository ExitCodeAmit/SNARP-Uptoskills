import { useState } from 'react'
import { Flag, LinkSimple } from '@phosphor-icons/react'
import { api } from '../api'
import ReportSheet, { ReportOptions, ReportStep } from './ReportSheet'

const REASONS = [
  { value: 'duplicate', label: 'Duplicate', hint: 'The same paper is already on SNARP or published elsewhere' },
  { value: 'plagiarism', label: 'Plagiarised', hint: 'Copied from someone else’s work without credit' },
  { value: 'other', label: 'Something else', hint: 'Another problem with this paper' },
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
    <ReportSheet
      title="Report this paper"
      subtitle="Only the SNARP admin sees paper reports. The authors are not told who reported."
      canSubmit={!other || length >= 10}
      onSubmit={send}
      onClose={onClose}
    >
      <ReportStep number={1} title="What is the issue?">
        <ReportOptions name={`report-paper-${paperId}`} options={REASONS} value={reason} onChange={setReason} />
      </ReportStep>
      {!other && (
        <ReportStep number={2} title="Where is the original?" hint="A SNARP paper link, DOI link or any web address.">
          <div className="report-field">
            <label className="sr-only" htmlFor={`report-original-${paperId}`}>Link to the original</label>
            <div className="report-input-icon">
              <LinkSimple size={16} aria-hidden="true" />
              <input id={`report-original-${paperId}`} value={original} onChange={(e) => setOriginal(e.target.value)} maxLength={500} placeholder="https://" />
            </div>
          </div>
        </ReportStep>
      )}
      <ReportStep number={other ? 2 : 3} title={other ? 'Describe the problem' : 'Anything else?'} hint={other ? 'Required. At least 10 characters.' : 'Optional. For example, which sections are copied.'}>
        <div className="report-field">
          <label className="sr-only" htmlFor={`report-details-${paperId}`}>Details</label>
          <textarea id={`report-details-${paperId}`} rows={4} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000}
            placeholder={other ? 'Describe the problem' : 'Add any detail that helps the admin check it'} />
          <div className="report-field-meta"><span>{other ? 'Required' : 'Optional'}</span><span>{length} / 1000</span></div>
        </div>
      </ReportStep>
    </ReportSheet>
  )
}
