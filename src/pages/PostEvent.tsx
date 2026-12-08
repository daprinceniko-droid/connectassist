import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useStore } from '../state/StoreProvider'
import { Back } from '../components/ui'
import { fmtShort, todayISO } from '../lib/dates'
import { pct } from '../lib/select'
import type { Rating } from '../types'

export default function PostEvent() {
  const { id } = useParams()
  const { events, patchEventWithStatus } = useStore()
  const e = events.find((x) => x.id === id)
  const [n, setN] = useState<number | null>(e?.actualGuests ?? null)
  const [rating, setRating] = useState<Rating | null>(e?.rating ?? null)
  const [refl, setRefl] = useState(e?.reflection ?? '')
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const dirty = useRef(false)
  const skipAutoSave = useRef(false)
  const saving = useRef(false)
  const saveOnExit = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    if (!e) return
    setN(e.actualGuests ?? null)
    setRating(e.rating ?? null)
    setRefl(e.reflection ?? '')
    dirty.current = false
  }, [e?.id])
  useEffect(() => () => { void saveOnExit.current() }, [])
  if (!e) return <div className="page"><div className="topbar"><Back to="/" label="Home" /><Back to="/gallery" label="Gallery" /></div><p className="subtitle">That event no longer exists.</p></div>

  const year = todayISO().slice(0, 4)
  const logged = events.filter((x) => x.actualGuests != null && x.date.startsWith(year))
  const past = events.filter((x) => x.date < todayISO() && x.date.startsWith(year))
  const total = logged.reduce((a, x) => a + (x.actualGuests ?? 0), 0)
  const rates = logged.map((x) => pct(x.actualGuests ?? 0, x.expectedGuests)).filter((x): x is number => x != null)
  const avg = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null

  const save = async () => {
    if (n == null || !Number.isFinite(n) || !dirty.current || saving.current) return
    saving.current = true
    setSaveStatus('saving')
    try {
      if (await patchEventWithStatus(e.id, { actualGuests: Math.max(0, Math.round(n)), rating, reflection: refl.trim() })) {
        dirty.current = false
        setSaveStatus('saved')
      } else {
        setSaveStatus('idle')
      }
    } finally {
      saving.current = false
    }
  }
  saveOnExit.current = async () => {
    if (!skipAutoSave.current) await save()
  }
  const markDirty = () => { dirty.current = true; setSaveStatus('idle') }
  const updateGuests = (value: number | null) => { markDirty(); setN(value) }
  return (
    <div className="page">
      <div className="topbar"><Back to="/" label="Home" /><Back to={`/events/${e.id}`} label="Event" state={{ skipEventBack: true }} /></div>
      <h1 className="title">Post-event update</h1>
      <p className="subtitle" style={{ marginBottom: 36 }}>{e.name} · {fmtShort(e.date)}.</p>
      <div className="form-grid">
        <div className="card form-card">
          <div className="field"><label htmlFor="a">Actual guests</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="stepper">
                <input id="a" type="number" min={0} value={n ?? ''} onChange={(ev) => updateGuests(ev.target.value === '' ? null : Number(ev.target.value))} />
                <button type="button" aria-label="One fewer" onClick={() => updateGuests(Math.max(0, (n ?? 0) - 1))}>−</button>
                <button type="button" className="plus-b" aria-label="One more" onClick={() => updateGuests((n ?? 0) + 1)}>+</button>
              </div>
              <span style={{ color: 'var(--card-muted)' }}>{e.expectedGuests ?? '—'} expected</span>
            </div></div>
          <div className="field"><span className="label">How did it go?</span>
            <div className="chip-row" role="group" aria-label="Rating">
              {(['Rough', 'Okay', 'Great'] as Rating[]).map((r) => (
                <button type="button" key={r} className={`btn ${rating === r ? 'primary' : 'white'}`} aria-pressed={rating === r} onClick={() => { markDirty(); setRating(rating === r ? null : r) }}>{r}</button>))}
            </div></div>
          <div className="field"><label htmlFor="rf">Reflection</label>
            <textarea id="rf" className="textarea" maxLength={2000} style={{ minHeight: 150, resize: 'none' }} placeholder="What worked, what didn’t, what to do differently next time…" value={refl} onChange={(ev) => { markDirty(); setRefl(ev.target.value) }} /></div>
          <div className="form-foot">
            <div style={{ display: 'flex', gap: 12 }}>
              <Link className="btn outline" to={`/events/${e.id}`} state={{ skipEventBack: true }} onClick={() => { skipAutoSave.current = true }}>Cancel</Link>
              <button className="btn primary" disabled={n == null || !Number.isFinite(n) || !dirty.current || saveStatus === 'saving'} onClick={() => void save()}>{saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? 'Saved' : 'Save'}</button>
            </div>
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <span className="eyebrow">This year so far</span>
            <div className="stat-row" style={{ marginTop: 10 }}>Events logged<b>{logged.length} of {Math.max(past.length, logged.length)}</b></div>
            <div className="stat-row">Guests logged<b>{total}</b></div>
            <div className="stat-row">Average show-up<b>{avg != null ? `${avg}%` : '—'}</b></div>
          </div>
        </div>
      </div>
    </div>
  )
}
