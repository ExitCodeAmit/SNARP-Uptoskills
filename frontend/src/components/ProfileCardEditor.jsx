import { useEffect, useRef } from 'react'
import { contrastRatio } from '../theme'
import ColorField from './ColorField'
import { CARD_COLORS, CARD_RADIUS_DEFAULT, CARD_RADIUS_MAX, CARD_SHADOWS, CARD_TEMPLATES, cleanCard } from '../profileCard'

export default function ProfileCardEditor({ value, saved, busy, error, onChange, onSave, onCancel }) {
  const set = (change) => onChange(cleanCard({ ...value, ...change }))
  const dirty = JSON.stringify(cleanCard(value)) !== JSON.stringify(cleanCard(saved))
  const radius = Number.isInteger(value.radius) ? value.radius : CARD_RADIUS_DEFAULT
  const panel = useRef(null)
  useEffect(() => {
    panel.current?.querySelector('.pcard-template.active')?.focus({ preventScroll: true })
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return (
    <section ref={panel} className="pcard-editor" aria-label="Customize profile card">
      <div className="pcard-editor-head">
        <h2 className="pd-head">Customize profile card</h2>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="pcard-group">
        <span className="pcard-label">Style</span>
        <div className="pcard-templates" role="radiogroup" aria-label="Card style">
          {CARD_TEMPLATES.map((template) => {
            const active = (value.template ?? 'classic') === template.value
            return (
              <button key={template.value} type="button" role="radio" aria-checked={active} className={`pcard-template ${active ? 'active' : ''}`}
                onClick={() => set({ template: template.value === 'classic' ? '' : template.value })}>
                <span className={`pcard-thumb pcard-thumb-${template.value}`} aria-hidden="true"><i /><b /><em /></span>
                {template.label}
              </button>
            )
          })}
        </div>
      </div>
      <div className="pcard-group">
        <span className="pcard-label">Colours</span>
        <div className="ui-color-grid">
          {CARD_COLORS.map(({ key, label, fallback }) => (
            <ColorField key={key} label={label} value={value[key]} fallback={fallback}
              warning={(key === 'text' || key === 'name') && value[key] && value.background && contrastRatio(value[key], value.background) < 3 ? 'Low contrast' : ''}
              onChange={(color) => set({ [key]: color })} />
          ))}
        </div>
      </div>
      <div className="pcard-row">
        <label className="pcard-group pcard-radius">
          <span className="pcard-label">Corners <small>{radius}px</small></span>
          <input type="range" min="0" max={CARD_RADIUS_MAX} step="1" value={radius} onChange={(event) => set({ radius: Number(event.target.value) })} />
        </label>
        <div className="pcard-group">
          <span className="pcard-label" id="pcard-shadow">Shadow</span>
          <div className="papers-tabs settings-segment" role="radiogroup" aria-labelledby="pcard-shadow">
            {CARD_SHADOWS.map((shadow) => {
              const active = (value.shadow ?? 'none') === shadow.value
              return (
                <button key={shadow.value} type="button" role="radio" aria-checked={active} className={active ? 'active' : ''}
                  onClick={() => set({ shadow: shadow.value === 'none' ? '' : shadow.value })}>{shadow.label}</button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="ui-color-actions">
        <button type="button" className="btn btn-ghost" onClick={() => onChange({})} disabled={busy || !Object.keys(cleanCard(value)).length}>Reset to default</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={onSave} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </section>
  )
}
