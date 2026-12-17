import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useStore } from '../state/StoreProvider'
import { Back } from '../components/ui'
import { EVENT_TYPES } from '../types'
import { fmtShort } from '../lib/dates'
import { repeatEvery } from '../lib/recurrence'
import { byDateAsc, byDateDesc, isUpcoming, needsUpdate, peopleOf } from '../lib/select'

function RepeatIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m17 2 4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" />
      <path d="m7 22-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" />
    </svg>
  )
}

export default function Gallery() {
  const { events, contacts, loadSample } = useStore()
  const thisYear = String(new Date().getFullYear())
  const years = useMemo(() => [...new Set([thisYear, ...events.map((e) => e.date.slice(0, 4))])].sort().reverse(), [events, thisYear])
  const [year, setYear] = useState(thisYear)
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedType = searchParams.get('type')
  const type = EVENT_TYPES.find((eventType) => eventType === selectedType) ?? 'All'
  const [q, setQ] = useState('')
  const [activeOverview, setActiveOverview] = useState<{ id: string; target: HTMLAnchorElement } | null>(null)
  const [overviewVisible, setOverviewVisible] = useState(false)
  const [overviewPosition, setOverviewPosition] = useState<{ top: number; left: number } | null>(null)
  const overviewRef = useRef<HTMLDivElement>(null)
  const hideOverviewTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const inYear = useMemo(() => events.filter((e) => e.date.startsWith(year)), [events, year])
  const term = q.trim().toLowerCase()
  const groupedInYear = useMemo(() => {
    const groups = new Map<string, typeof events>()
    for (const event of inYear) {
      const key = event.seriesId && event.repeat ? `series:${event.seriesId}` : `event:${event.id}`
      groups.set(key, [...(groups.get(key) ?? []), event])
    }
    return [...groups].map(([key, occurrences]) => ({
      key,
      occurrences: occurrences.sort(byDateAsc),
      recurring: key.startsWith('series:'),
      seriesEvents: key.startsWith('series:')
        ? events.filter((event) => `series:${event.seriesId}` === key).sort(byDateAsc)
        : [],
    }))
  }, [events, inYear])
  const shown = useMemo(() => groupedInYear
    .map((group) => {
      const matchingType = group.occurrences.filter((event) => type === 'All' || event.type === type)
      if (!matchingType.length) return null
      const event = matchingType.find(isUpcoming) ?? matchingType[matchingType.length - 1]
      return {
        ...group,
        event,
        nextUpcoming: group.seriesEvents.find(isUpcoming),
      }
    })
    .filter((group): group is NonNullable<typeof group> => !!group)
    .filter((group) => !term || group.occurrences.some((event) =>
      [event.name, event.type, event.room, ...peopleOf(event, contacts).map((person) => person.name)]
        .some((value) => value.toLowerCase().includes(term))))
    .sort((a, b) => byDateDesc(a.event, b.event)), [contacts, groupedInYear, term, type])
  const count = (t: string) => groupedInYear.filter((group) => t === 'All' || group.occurrences.some((event) => event.type === t)).length
  const showOverview = (id: string, target: HTMLAnchorElement) => {
    if (hideOverviewTimer.current) clearTimeout(hideOverviewTimer.current)
    setActiveOverview({ id, target })
    setOverviewVisible(true)
  }
  const hideOverview = () => {
    if (hideOverviewTimer.current) clearTimeout(hideOverviewTimer.current)
    setOverviewVisible(false)
    hideOverviewTimer.current = setTimeout(() => {
      setActiveOverview(null)
      setOverviewPosition(null)
    }, 150)
  }
  useEffect(() => () => {
    if (hideOverviewTimer.current) clearTimeout(hideOverviewTimer.current)
  }, [])
  useLayoutEffect(() => {
    if (!activeOverview || !overviewRef.current) return
    const updatePosition = () => {
      const cardRect = activeOverview.target.getBoundingClientRect()
      const popupRect = overviewRef.current?.getBoundingClientRect()
      if (!popupRect) return
      const margin = 12
      const gap = 8
      const top = cardRect.bottom + gap + popupRect.height <= window.innerHeight - margin
        ? cardRect.bottom + gap
        : cardRect.top - popupRect.height - gap
      setOverviewPosition({
        top: Math.max(margin, Math.min(top, window.innerHeight - popupRect.height - margin)),
        left: Math.max(margin, Math.min(cardRect.left, window.innerWidth - popupRect.width - margin)),
      })
    }
    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [activeOverview])

  return (
    <div className="page with-side">
      <aside className="side">
        <div><Back to="/" label="Home" /></div>
        <span className="eyebrow">Type</span>
        {['All', ...EVENT_TYPES].map((t) => (
          <button key={t} className={`nav-row ${type === t ? 'on' : ''}`} aria-pressed={type === t} onClick={() => setSearchParams((current) => {
            const next = new URLSearchParams(current)
            if (t === 'All') next.delete('type')
            else next.set('type', t)
            return next
          }, { replace: true })}>
            <span>{t === 'All' ? 'All events' : t}</span><span className="n">{count(t)}</span>
          </button>
        ))}
        <span className="eyebrow">Year</span>
        <div className="year-row">{years.map((y) => <button key={y} className={y === year ? 'on' : ''} aria-pressed={y === year} onClick={() => setYear(y)}>{y}</button>)}</div>
      </aside>
      <main className="side-main">
        <div className="head" style={{ marginBottom: 0 }}>
          <div><h1 className="title" style={{ marginTop: 0 }}>Gallery</h1><p className="subtitle">Browse events.</p></div>
          <input className="input pill-input" style={{ maxWidth: 380 }} aria-label="Search events" placeholder="Search events…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="cards">
          <Link to="/events/new" state={{ galleryType: type }} className="ecard new"><span className="plus">+</span>New event</Link>
          {shown.map((group) => {
            const e = group.event
            return (
            <Link
              key={group.key}
              to={`/events/${e.id}`}
              state={{ galleryType: type }}
              className={`ecard ${e.coverUrl ? 'cover' : ''}`}
              style={e.coverUrl ? { backgroundImage: `url(${e.coverUrl})` } : undefined}
              onMouseEnter={(ev) => showOverview(e.id, ev.currentTarget)}
              onMouseLeave={(ev) => { if (document.activeElement !== ev.currentTarget) hideOverview() }}
              onFocus={(ev) => showOverview(e.id, ev.currentTarget)}
              onBlur={hideOverview}
            >
              <div className="top">
                <span className="pill">{e.type}</span>
                {group.recurring && <span className="pill repeat-icon" title={`Repeats ${e.repeat ? repeatEvery(e.repeat) : 'regularly'}`} aria-label={`Recurring event, repeats ${e.repeat ? repeatEvery(e.repeat) : 'regularly'}`}><RepeatIcon /></span>}
                {group.recurring
                  ? group.nextUpcoming ? <span className="pill dark">Upcoming</span> : needsUpdate(e) && <span className="pill dark">Needs update</span>
                  : isUpcoming(e) ? <span className="pill dark">Upcoming</span> : needsUpdate(e) && <span className="pill dark">Needs update</span>}
              </div>
              <div>
                <h3>{e.name}</h3>
                <span className="meta">{group.recurring
                  ? `${group.occurrences.length} date${group.occurrences.length === 1 ? '' : 's'} in ${year} · ${e.repeat ? repeatEvery(e.repeat) : 'Recurring'}${group.nextUpcoming ? ` · Next ${fmtShort(group.nextUpcoming.date)}` : ''}`
                  : `${fmtShort(e.date)} · ${isUpcoming(e) ? 'Upcoming' : e.actualGuests != null ? `${e.actualGuests} show-ups` : e.expectedGuests ? `${e.expectedGuests} capacity` : 'No guest count'}`}</span>
              </div>
            </Link>
          )})}
        </div>
        {activeOverview && (() => {
          const event = events.find((item) => item.id === activeOverview.id)
          if (!event) return null
          const guestRatings = event.guests.map((guest) => guest.surveyRating).filter((rating): rating is number => rating != null)
          const averageRating = guestRatings.length
            ? guestRatings.reduce((total, rating) => total + rating, 0) / guestRatings.length
            : null
          const ratingStars = averageRating == null ? '' : Array.from({ length: 5 }, (_, index) => index < Math.round(averageRating) ? '★' : '☆').join('')
          return createPortal(
            <div
              ref={overviewRef}
              className={`ecard-overview ${overviewVisible && overviewPosition ? 'visible' : ''}`}
              style={overviewPosition ? { top: overviewPosition.top, left: overviewPosition.left } : undefined}
              aria-label={`Overview of ${event.name}`}
            >
              <div className="ecard-overview-counts">
                <span><small>Capacity</small><b>{event.expectedGuests ?? 'Not set'}</b></span>
                <span><small>Sign-ups</small><b>{event.signups ?? 'Not recorded'}</b></span>
                <span><small>Show-ups</small><b>{event.actualGuests ?? 'Not recorded'}</b></span>
                <span>
                  <small>Guest rating</small>
                  {averageRating == null
                    ? <b>Not rated</b>
                    : <b className="ecard-rating"><span className="ecard-rating-stars" aria-label={`${averageRating.toFixed(1)} out of 5 stars`}>{ratingStars}</span>{averageRating.toFixed(1)} / 5</b>}
                  {averageRating != null && <small>{guestRatings.length} response{guestRatings.length === 1 ? '' : 's'}</small>}
                </span>
              </div>
              <div className="ecard-overview-reflection">
                <small>How it went</small>
                <p>{event.reflection.trim() || 'No reflection added yet.'}</p>
              </div>
            </div>,
            document.body,
          )
        })()}
        {shown.length === 0 && (
          <p className="empty-note" style={{ marginTop: 28 }}>
            {events.length === 0 ? <>No events yet. <button className="btn sm" onClick={loadSample}>Load sample events</button></> : 'No events match these filters.'}
          </p>
        )}
      </main>
    </div>
  )
}
