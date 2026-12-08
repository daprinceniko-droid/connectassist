import { useEffect, useRef, useState } from 'react'
import { Modal } from './ui'
import { CONTACT_CATEGORIES, type Contact, type ContactCategory } from '../types'
import { uid } from '../lib/dates'

function normalizePhone(value: string) {
  const prefix = value.startsWith('+') ? '+' : ''
  return prefix + value.replace(/\D/g, '')
}

export default function ContactFormModal({ initial, onSave, onClose, categories = CONTACT_CATEGORIES }: { initial: Contact | null; onSave: (contact: Contact) => void | boolean | Promise<void | boolean>; onClose: () => void; categories?: readonly string[] }) {
  const defaultCategory = categories.includes('Other') ? 'Other' : categories.find((category) => category !== 'DJ') ?? categories[0] ?? 'Other'
  const [f, setF] = useState({ name: initial?.name ?? '', category: (initial?.category ?? defaultCategory) as ContactCategory, speciality: initial?.speciality ?? '', email: initial?.email ?? '', phone: initial?.phone ?? '', website: initial?.website ?? '', notes: initial?.notes ?? '' })
  const [hasConsent, setHasConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const cancelled = useRef(false)
  const saved = useRef(false)
  const baseline = useRef(f)
  const latest = useRef({ f, hasConsent, onSave }); latest.current = { f, hasConsent, onSave }
  const requiresConsent = !initial
  const consentText = f.category === 'DJ'
    ? 'by ticking this box you affirm that you have consent from the contact to save their relevant data'
    : 'by ticking this box you affirm that you have consent from the vendor to save their relevant data'
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v })
  const close = () => { cancelled.current = true; onClose() }
  useEffect(() => () => {
    const current = latest.current
    const valid = current.f.name.trim() && (!requiresConsent || current.hasConsent)
    if (!cancelled.current && !saved.current && !savingRef.current && valid && JSON.stringify(current.f) !== JSON.stringify(baseline.current)) {
      void current.onSave({ id: initial?.id ?? uid(), isSample: initial?.isSample ?? false, createdAt: initial?.createdAt ?? new Date().toISOString(), ...current.f, name: current.f.name.trim() })
    }
  }, [])
  const submit = async () => {
    savingRef.current = true
    setSaving(true)
    try {
      const result = await onSave({ id: initial?.id ?? uid(), isSample: initial?.isSample ?? false, createdAt: initial?.createdAt ?? new Date().toISOString(), ...f, name: f.name.trim() })
      if (result !== false) saved.current = true
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <Modal className={!initial ? 'contact-form' : undefined} title={initial ? 'Edit contact' : 'Add contact'} lead="We only store name, category and contact details." onClose={close}>
      <div className="field"><label htmlFor="cn">Name</label><input id="cn" className="input" value={f.name} onChange={(e) => set('name', e.target.value)} autoComplete="off" /></div>
      <div className="grid-2">
        <div className="field"><label htmlFor="cc">Category</label>
          <select id="cc" className="select" value={f.category} onChange={(e) => { set('category', e.target.value); setHasConsent(false) }}>{categories.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="field"><label htmlFor="cs">What they do</label><input id="cs" className="input" placeholder="e.g. House & disco" value={f.speciality} onChange={(e) => set('speciality', e.target.value)} /></div>
      </div>
      <div className="grid-2">
        <div className="field"><label htmlFor="ce">Email</label><input id="ce" type="email" className="input" value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="field"><label htmlFor="cp">Phone</label><input id="cp" type="tel" className="input" value={f.phone} onChange={(e) => set('phone', requiresConsent ? normalizePhone(e.target.value) : e.target.value)} /></div>
      </div>
      <div className="field"><label htmlFor="cw">Website</label><input id="cw" type="url" className="input" placeholder="https://example.com" value={f.website} onChange={(e) => set('website', e.target.value)} /></div>
      <div className="field"><label htmlFor="cno">Notes about working together</label><textarea id="cno" className="textarea" style={{ minHeight: 80 }} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></div>
      {requiresConsent && <label className="vendor-consent" htmlFor="cconsent">
        <input id="cconsent" type="checkbox" required checked={hasConsent} onChange={(e) => setHasConsent(e.target.checked)} />
        <span>{consentText}</span>
      </label>}
      <div className="foot"><button className="btn outline" onClick={close}>Cancel</button>
        <button className="btn primary" disabled={!f.name.trim() || (requiresConsent && !hasConsent) || saving} onClick={() => void submit()}>{saving ? 'Saving…' : 'Save'}</button></div>
    </Modal>
  )
}
