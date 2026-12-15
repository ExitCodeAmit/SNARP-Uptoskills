import { useState } from 'react'
import { Flag } from '@phosphor-icons/react'
import { api } from '../api'
import ConfirmDialog from './ConfirmDialog'

const REASONS = [
  { value: 'duplicate', label: 'Duplicate', hint: 'The same paper is already on SNARP or published elsewhere' },
  { value: 'plagiarism', label: 'Plagiarised', hint: 'Copied from someone else’s work without credit' },
  { value: 'other', label: 'Something else', hint: 'Another problem with this paper' },
]

export default function ReportPaper({ paperId }) {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const [form, setForm] = useState({ reason: 'duplicate', original: '', details: '' })
  const set = (field) => (e) => setForm((current) => ({ ...current, [field]: e.target.value }))
  const send = async () => {
    await api(`/papers/${paperId}/report`, { method: 'POST', body: form })
    setSent(true)
    setOpen(false)
  }
  const other = form.reason === 'other'
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)} disabled={sent}>
        <Flag size={15} /> {sent ? 'Reported' : 'Report'}
      </button>
      {open && (
        <ConfirmDialog title="Report this paper" message="Only the SNARP admin sees reports. The authors are not told who reported." confirmText="Send report" tone="primary" onCancel={() => setOpen(false)} onConfirm={send}>
          <div className="report-paper">
            <fieldset className="report-paper-reasons">
              <legend>What is wrong?</legend>
              {REASONS.map((reason) => (
                <label key={reason.value} className={form.reason === reason.value ? 'active' : ''}>
                  <input type="radio" name="report-reason" value={reason.value} checked={form.reason === reason.value} onChange={set('reason')} />
                  <span><strong>{reason.label}</strong><small>{reason.hint}</small></span>
                </label>
              ))}
            </fieldset>
            {!other && (
              <div className="field">
                <label htmlFor="report-original">Link to the original</label>
                <input id="report-original" value={form.original} onChange={set('original')} maxLength={500} placeholder="SNARP paper link, DOI link or web address" />
              </div>
            )}
            <div className="field">
              <label htmlFor="report-details">{other ? 'What is the problem?' : 'Anything else? (optional)'}</label>
              <textarea id="report-details" rows={3} value={form.details} onChange={set('details')} maxLength={1000}
                placeholder={other ? 'Describe the problem' : 'For example, which sections are copied'} />
            </div>
          </div>
        </ConfirmDialog>
      )}
    </>
  )
}
