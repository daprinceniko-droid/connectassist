import { useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import type { EventRec, GuestRecord } from '../types'
import { newShareToken, uid } from '../lib/dates'
import { useToast } from '../state/ToastProvider'

export default function GuestData({ event, saveGuests, deleteGuest, saveSurveyToken }: {
  event: EventRec
  saveGuests: (guests: GuestRecord[]) => Promise<boolean>
  deleteGuest: (guestId: string) => Promise<boolean>
  saveSurveyToken: (token: string) => Promise<boolean>
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [creatingSurvey, setCreatingSurvey] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const qrContainer = useRef<HTMLDivElement>(null)
  const toast = useToast()
  const surveyUrl = event.guestSurveyToken ? `${window.location.origin}/guest/${event.guestSurveyToken}` : ''
  const surveyedCount = event.guests.filter((guest) => guest.surveyedAt).length

  const ensureSurvey = async () => {
    if (event.guestSurveyToken) return true
    return saveSurveyToken(newShareToken())
  }

  const createSurvey = async () => {
    setCreatingSurvey(true)
    try {
      await ensureSurvey()
    } finally {
      setCreatingSurvey(false)
    }
  }

  const downloadQr = () => {
    const svg = qrContainer.current?.querySelector('svg')
    if (!svg) return
    const contents = new XMLSerializer().serializeToString(svg)
    const url = URL.createObjectURL(new Blob([contents], { type: 'image/svg+xml;charset=utf-8' }))
    const anchor = document.createElement('a')
    const filename = event.name.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event'
    anchor.href = url
    anchor.download = `${filename}-guest-survey-qr.svg`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const addGuest = async (formEvent: React.FormEvent) => {
    formEvent.preventDefault()
    if (!name.trim()) {
      toast('Enter a guest name', 'error')
      return
    }
    const normalizedEmail = email.trim().toLocaleLowerCase()
    const existing = event.guests.find((guest) => guest.email.toLocaleLowerCase() === normalizedEmail)
    if (existing) {
      toast('This email is already on the guest list', 'error')
      return
    }
    const guest: GuestRecord = {
      id: uid(), name: name.trim(), email: normalizedEmail, surveyRating: null,
      meaningfulConnection: null, wouldComeAgain: null, welcomeRating: null,
      firstTshEvent: null, consentToStore: false,
      registeredAt: new Date().toISOString(), surveyedAt: null,
    }
    if (await saveGuests([guest])) {
      setName('')
      setEmail('')
    }
  }

  const importFile = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const { parseGuestWorkbook } = await import('../lib/guestImport')
      const { guests, skipped } = parseGuestWorkbook(await file.arrayBuffer())
      const emails = new Set(event.guests.map((guest) => guest.email.toLocaleLowerCase()))
      const newGuests: GuestRecord[] = []
      let added = 0
      let matched = 0
      for (const imported of guests) {
        if (!emails.has(imported.email)) {
          emails.add(imported.email)
          newGuests.push(imported)
          added += 1
        } else {
          matched += 1
        }
      }
      if (await saveGuests(newGuests)) {
        toast(`Imported ${added} new guests${matched ? `, matched ${matched} existing` : ''}${skipped ? `, skipped ${skipped} invalid rows` : ''}`)
      }
    } catch (error) {
      toast(`Couldn’t import spreadsheet: ${(error as Error).message}`, 'error')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const copySurveyLink = async () => {
    try {
      await navigator.clipboard.writeText(surveyUrl)
      toast('Survey link copied')
    } catch {
      toast('Couldn’t copy the link. Copy it from the address field instead.', 'error')
    }
  }

  const removeGuest = async (guestId: string) => {
    await deleteGuest(guestId)
  }

  return (
    <section className="card guest-data" aria-label="Guest Data">
      <div className="card-head">
        <span className="eyebrow">Guest Data</span>
        <span className="pill">{event.guests.length} guest{event.guests.length === 1 ? '' : 's'} · {surveyedCount} surveyed</span>
      </div>
      <div className="guest-survey-layout">
        <div className="guest-survey-info">
          <h2>Guest feedback survey</h2>
          <p>Guests provide their name and email, answer the event questions, and consent to storing their survey answers.</p>
          {surveyUrl ? (
            <div className="guest-link-row">
              <a href={surveyUrl} target="_blank" rel="noreferrer">{surveyUrl}</a>
              <button type="button" className="btn sm" onClick={() => void copySurveyLink()}>Copy link</button>
            </div>
          ) : <button type="button" className="btn primary" disabled={creatingSurvey} onClick={() => void createSurvey()}>{creatingSurvey ? 'Creating…' : 'Create survey QR code'}</button>}
        </div>
        {surveyUrl && (
          <div className="guest-qr" ref={qrContainer} aria-label="Event survey QR code">
            <QRCodeSVG value={surveyUrl} size={168} level="M" />
            <span>Scan to share</span>
            <button type="button" className="guest-qr-download" onClick={downloadQr}>Download QR</button>
          </div>
        )}
      </div>

      <div className="guest-roster-heading">
        <div><h2>Guest list</h2><p>Imported and survey responses are matched by email address.</p></div>
        <div className="actions">
          <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(inputEvent) => void importFile(inputEvent.target.files?.[0])} />
          <button type="button" className="btn" disabled={busy} onClick={() => fileInput.current?.click()}>{busy ? 'Importing…' : 'Import Excel'}</button>
        </div>
      </div>
      <form className="guest-add-form" onSubmit={(formEvent) => void addGuest(formEvent)}>
        <label className="field"><span className="label">Name</span><input className="input" required maxLength={120} value={name} onChange={(inputEvent) => setName(inputEvent.target.value)} placeholder="Guest name" /></label>
        <label className="field"><span className="label">Email</span><input className="input" type="email" required maxLength={254} value={email} onChange={(inputEvent) => setEmail(inputEvent.target.value)} placeholder="guest@example.com" /></label>
        <button type="submit" className="btn primary">Add guest</button>
      </form>
      <p className="guest-import-note">Excel import supports .xlsx, .xls and .csv files with Name and Email columns (or First Name, Last Name and Email).</p>
      {event.guests.length ? (
        <div className="guest-table-wrap">
          <table className="guest-table">
            <thead><tr><th>Name</th><th>Email</th><th>Rating</th><th>Welcome</th><th>Come again</th><th>First TSH</th><th>Consent</th><th aria-label="Actions" /></tr></thead>
            <tbody>{event.guests.map((guest) => (
              <tr key={guest.id}>
                <td>{guest.name || '—'}</td>
                <td>{guest.email}</td>
                <td>{guest.surveyRating == null ? 'Not completed' : `${guest.surveyRating} / 5`}</td>
                <td>{guest.welcomeRating == null ? 'Not completed' : `${guest.welcomeRating} / 5`}</td>
                <td>{guest.wouldComeAgain == null ? 'Not completed' : guest.wouldComeAgain ? 'Yes' : 'No'}</td>
                <td>{guest.firstTshEvent == null ? 'Not completed' : guest.firstTshEvent ? 'Yes' : 'No'}</td>
                <td>{guest.consentToStore ? 'Yes' : 'No'}</td>
                <td><button type="button" className="guest-remove" aria-label={`Remove ${guest.name || guest.email}`} onClick={() => void removeGuest(guest.id)}>Remove</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="empty-note">No guests yet. Add them here or import your Eventbrite spreadsheet.</p>}
    </section>
  )
}
