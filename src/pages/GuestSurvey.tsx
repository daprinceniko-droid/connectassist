import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { db } from '../data/db'
import type { GuestSurveyEvent } from '../types'
import { fmtFull } from '../lib/dates'
import { Splash } from '../components/ui'

export default function GuestSurvey() {
  const { token = '' } = useParams()
  const [event, setEvent] = useState<GuestSurveyEvent | null | undefined>(undefined)
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [meaningfulConnection, setMeaningfulConnection] = useState<boolean | null>(null)
  const [wouldComeAgain, setWouldComeAgain] = useState<boolean | null>(null)
  const [welcomeRating, setWelcomeRating] = useState<number | null>(null)
  const [firstTshEvent, setFirstTshEvent] = useState<boolean | null>(null)
  const [consentToStore, setConsentToStore] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [complete, setComplete] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let active = true
    db.getGuestSurvey(token).then((result) => { if (active) setEvent(result) }).catch((loadFailure: Error) => {
      if (active) {
        setLoadError(loadFailure.message)
        setEvent(null)
      }
    })
    return () => { active = false }
  }, [token])

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault()
    if (rating == null || meaningfulConnection == null || wouldComeAgain == null || welcomeRating == null || firstTshEvent == null || !consentToStore) return
    setSubmitting(true)
    setError('')
    try {
      await db.submitGuestSurvey(token, email.trim(), fullName.trim(), rating, meaningfulConnection, wouldComeAgain, welcomeRating, firstTshEvent, consentToStore)
      setComplete(true)
    } catch (submitError) {
      setError((submitError as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  if (event === undefined) return <Splash text="Loading survey…" />
  if (!event) return <div className="center"><div className="login"><h1>{loadError ? 'Couldn’t load survey' : 'Survey unavailable'}</h1><p className={loadError ? 'error-text' : 'subtitle'}>{loadError || 'This event survey link is no longer available.'}</p></div></div>
  return (
    <main className="guest-survey-page">
      <span className="eyebrow">ConnectAssist · Guest feedback</span>
      <h1>{event.name}</h1>
      <p className="subtitle">{fmtFull(event.date)}</p>
      {complete ? (
        <section className="card guest-survey-card"><h2>Thank you!</h2><p>Your feedback has been recorded. You can close this page now.</p></section>
      ) : (
        <form className="card guest-survey-card" onSubmit={(formEvent) => void submit(formEvent)}>
          <label className="field"><span className="label">Your email</span><input className="input" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(inputEvent) => setEmail(inputEvent.target.value)} /></label>
          <label className="field"><span className="label">What's your full name?</span><input className="input" type="text" autoComplete="name" required maxLength={120} value={fullName} onChange={(inputEvent) => setFullName(inputEvent.target.value)} /></label>
          <fieldset className="guest-question">
            <legend>What did you think of the event?</legend>
            <div className="star-options" role="radiogroup" aria-label="Event rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} star${value === 1 ? '' : 's'}`} className={rating != null && value <= rating ? 'selected' : ''} onClick={() => setRating(value)}>★</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="guest-question">
            <legend>Did you make a meaningful connection?</legend>
            <div className="guest-choice-row">
              <button type="button" aria-pressed={meaningfulConnection === true} className={meaningfulConnection === true ? 'selected' : ''} onClick={() => setMeaningfulConnection(true)}>Yes</button>
              <button type="button" aria-pressed={meaningfulConnection === false} className={meaningfulConnection === false ? 'selected' : ''} onClick={() => setMeaningfulConnection(false)}>No</button>
            </div>
          </fieldset>
          <fieldset className="guest-question">
            <legend>Would you come to an event like this again?</legend>
            <div className="guest-choice-row">
              <button type="button" aria-pressed={wouldComeAgain === true} className={wouldComeAgain === true ? 'selected' : ''} onClick={() => setWouldComeAgain(true)}>Yes</button>
              <button type="button" aria-pressed={wouldComeAgain === false} className={wouldComeAgain === false ? 'selected' : ''} onClick={() => setWouldComeAgain(false)}>No</button>
            </div>
          </fieldset>
          <fieldset className="guest-question">
            <legend>Did you feel welcome tonight? <span className="guest-score-label">(1–5)</span></legend>
            <div className="guest-score-row" role="radiogroup" aria-label="Welcome score">
              {[1, 2, 3, 4, 5].map((value) => (
                <button key={value} type="button" role="radio" aria-checked={welcomeRating === value} className={welcomeRating === value ? 'selected' : ''} onClick={() => setWelcomeRating(value)}>{value}</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="guest-question">
            <legend>Is this your first TSH event?</legend>
            <div className="guest-choice-row">
              <button type="button" aria-pressed={firstTshEvent === true} className={firstTshEvent === true ? 'selected' : ''} onClick={() => setFirstTshEvent(true)}>Yes</button>
              <button type="button" aria-pressed={firstTshEvent === false} className={firstTshEvent === false ? 'selected' : ''} onClick={() => setFirstTshEvent(false)}>No</button>
            </div>
          </fieldset>
          <label className="guest-consent">
            <input type="checkbox" required checked={consentToStore} onChange={(inputEvent) => setConsentToStore(inputEvent.target.checked)} />
            <span>I'm ok with The Social Hub storing my answers to improve future events.</span>
          </label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={submitting || rating == null || meaningfulConnection == null || wouldComeAgain == null || welcomeRating == null || firstTshEvent == null || !consentToStore}>{submitting ? 'Sending…' : 'Submit feedback'}</button>
        </form>
      )}
    </main>
  )
}
