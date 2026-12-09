import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../state/StoreProvider'
import { useAuth } from '../state/AuthProvider'
import { useToast } from '../state/ToastProvider'
import { loadPalettePreference, savePalettePreference } from '../data/palettePreferences'
import { applyPalette, getPaletteId, PALETTES, PALETTE_STORAGE_KEY, PALETTE_USER_STORAGE_KEY, type PaletteId } from '../lib/palettes'
import { addDays, fmtCal, fmtFull, monthGrid, monthName, parseISO, todayISO, weekdayLetters } from '../lib/dates'
import { byDateAsc, lastDay, nextUp, whenShort } from '../lib/select'

export default function Dashboard() {
  const { events, contacts, patchEvent, hasSample, removeSample, loadSample } = useStore()
  const { user, teamName, demo, signOut } = useAuth()
  const userId = user?.id
  const toast = useToast()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const palettePickerRef = useRef<HTMLDivElement>(null)
  const [palette, setPalette] = useState<PaletteId>(() => {
    const cachedUserId = window.localStorage.getItem(PALETTE_USER_STORAGE_KEY)
    const cachedPalette = !userId || cachedUserId === userId ? window.localStorage.getItem(PALETTE_STORAGE_KEY) : null
    return getPaletteId(cachedPalette)
  })
  const [paletteReady, setPaletteReady] = useState(false)
  const paletteRef = useRef(palette); paletteRef.current = palette
  const savedPaletteRef = useRef(palette)
  const persistPaletteRef = useRef<(selected: PaletteId) => Promise<void>>(async () => {})
  const paletteSavePromise = useRef<Promise<void> | null>(null)
  const savePaletteRef = useRef<() => Promise<void>>(async () => {})
  useLayoutEffect(() => {
    applyPalette(palette)
  }, [palette])
  persistPaletteRef.current = async (selected) => {
    if (demo) {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, selected)
      window.localStorage.removeItem(PALETTE_USER_STORAGE_KEY)
    }
    else if (userId) {
      await savePalettePreference(userId, selected)
      window.localStorage.setItem(PALETTE_STORAGE_KEY, selected)
      window.localStorage.setItem(PALETTE_USER_STORAGE_KEY, userId)
    }
    else throw new Error('No account is available to save this color scheme.')
  }
  useEffect(() => {
    let active = true
    if (!userId) {
      setPaletteReady(true)
      return () => { active = false }
    }

    setPaletteReady(false)
    const load = async () => {
      try {
        const saved = await loadPalettePreference(userId)
        if (!active) return
        const cachedPalette = window.localStorage.getItem(PALETTE_USER_STORAGE_KEY) === userId
          ? window.localStorage.getItem(PALETTE_STORAGE_KEY)
          : null
        const selected = getPaletteId(saved ?? cachedPalette)
        window.localStorage.setItem(PALETTE_STORAGE_KEY, selected)
        window.localStorage.setItem(PALETTE_USER_STORAGE_KEY, userId)
        setPalette(selected)
        paletteRef.current = selected
        savedPaletteRef.current = selected
        if (!saved) {
          try {
            await savePalettePreference(userId, selected)
          } catch (error) {
            if (active) toast(`Couldn’t save your color palette: ${(error as Error).message}`, 'error')
          }
        }
        if (active) setPaletteReady(true)
      } catch (error) {
        if (active) {
          setPaletteReady(true)
          toast(`Couldn’t load your color palette: ${(error as Error).message}`, 'error')
        }
      }
    }
    void load()
    return () => { active = false }
  }, [toast, userId])

  const choosePalette = (selected: PaletteId) => {
    applyPalette(selected)
    setPalette(selected)
    paletteRef.current = selected
    window.localStorage.setItem(PALETTE_STORAGE_KEY, selected)
    if (userId) window.localStorage.setItem(PALETTE_USER_STORAGE_KEY, userId)
    else window.localStorage.removeItem(PALETTE_USER_STORAGE_KEY)
    void savePaletteRef.current()
  }
  const savePalette = async () => {
    if (paletteSavePromise.current) return paletteSavePromise.current
    const pending = (async () => {
      while (paletteRef.current !== savedPaletteRef.current) {
        const selected = paletteRef.current
        try {
          await persistPaletteRef.current(selected)
          savedPaletteRef.current = selected
          toast('Color scheme saved')
        } catch (error) {
          toast(`Couldn’t save your color palette: ${(error as Error).message}`, 'error')
          if (paletteRef.current === selected) return
        }
      }
    })()
    paletteSavePromise.current = pending
    try {
      await pending
    } finally {
      if (paletteSavePromise.current === pending) paletteSavePromise.current = null
    }
  }
  savePaletteRef.current = savePalette
  useEffect(() => () => {
    const selected = paletteRef.current
    if (selected !== savedPaletteRef.current) void savePaletteRef.current()
  }, [toast])
  useEffect(() => {
    if (!paletteOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!palettePickerRef.current?.contains(event.target as Node)) setPaletteOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPaletteOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [paletteOpen])
  const suggestionQuery = q.trim().toLowerCase()
  const suggestions = useMemo(() => {
    if (!suggestionQuery) return { events: [], vendors: [] }
    const eventSuggestions = events
      .filter((event) => [event.name, event.type, event.room, event.notes].some((value) => value.toLowerCase().includes(suggestionQuery)))
      .slice(0, 4)
      .map((event) => ({ id: `event-${event.id}`, label: event.name, detail: fmtFull(event.date), to: `/events/${event.id}` }))
    const vendorSuggestions = contacts
      .filter((contact) => `${contact.name} ${contact.speciality} ${contact.category}`.toLowerCase().includes(suggestionQuery))
      .slice(0, 4)
      .map((contact) => ({ id: `contact-${contact.id}`, label: contact.name, detail: contact.speciality || contact.category, to: `/contacts?c=${contact.id}` }))
    const limited = [...eventSuggestions, ...vendorSuggestions].slice(0, 6)
    return {
      events: limited.filter((suggestion) => suggestion.id.startsWith('event-')),
      vendors: limited.filter((suggestion) => suggestion.id.startsWith('contact-')),
    }
  }, [contacts, events, suggestionQuery])
  const suggestionGroups = [
    { label: 'Events', items: suggestions.events },
    { label: 'Vendors', items: suggestions.vendors },
  ].filter((group) => group.items.length > 0)
  const today = todayISO()
  const [sel, setSel] = useState(today)
  const [view, setView] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const next = nextUp(events)
  const missingPlan = !!next && next.needsFloorPlan && !next.floorPlan && !next.floorPlans?.length
  const eventYears = events.flatMap((event) => [Number(event.date.slice(0, 4)), ...(event.endDate ? [Number(event.endDate.slice(0, 4))] : [])])
  const currentYear = new Date().getFullYear()
  const firstYear = Math.min(currentYear - 10, view.y, ...eventYears)
  const lastYear = Math.max(currentYear + 10, view.y, ...eventYears)
  const calendarYears = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index)
  const byDay = useMemo(() => {
    const m = new Map<string, typeof events>()
    for (const e of events) {
      const end = lastDay(e)
      for (let d = e.date, n = 0; d <= end && n < 31; d = addDays(d, 1), n++) m.set(d, [...(m.get(d) ?? []), e])
    }
    return m
  }, [events])
  const dayEvents = [...(byDay.get(sel) ?? [])].sort(byDateAsc)
  const shift = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const todos = next?.todos ?? []
  const openNext = () => next && nav(`/events/${next.id}`)

  return (
    <div className="page">
      <div className="dash-top">
        <div className="dash-greeting">
          <h1>Hi {user?.name ?? 'Pawl'}!</h1>
          {teamName && <p className="dash-team">{teamName} Team</p>}
        </div>
        <div role="search">
          <div className="search-suggest">
            <input
              className="input pill-input"
              aria-label="Search events, DJs, vendors"
              aria-autocomplete="list"
              aria-expanded={suggestionsOpen && suggestionQuery.length > 0}
              role="combobox"
              placeholder="Search events, DJs, vendors…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setSuggestionsOpen(true) }}
              onFocus={() => setSuggestionsOpen(true)}
              onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)}
            />
            {suggestionsOpen && suggestionQuery && (
              <div className="search-suggestions" role="listbox">
                {suggestionGroups.length === 0
                  ? <div className="search-empty" role="status">Nothing found</div>
                  : suggestionGroups.map((group) => (
                    <div key={group.label} role="group" aria-label={group.label}>
                      <div className="search-suggestion-heading">{group.label}</div>
                      {group.items.map((suggestion) => (
                        <button
                          type="button"
                          role="option"
                          key={suggestion.id}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => nav(suggestion.to)}
                        >
                          <span>{suggestion.label}</span>
                          <small>{suggestion.detail}</small>
                        </button>
                      ))}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
        <div className="who">
          <div className="theme-picker" ref={palettePickerRef}>
            <button className="btn sm theme-toggle" aria-label="Change color scheme" title="Change color scheme" aria-expanded={paletteOpen} disabled={!paletteReady} onClick={() => setPaletteOpen((open) => !open)}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 10.5 13.5 4l6.5 6.5-6.5 6.5H7a3 3 0 0 1 0-6h5" />
                <path d="m13.5 4 6.5 6.5M7 17v3h12v-3" />
              </svg>
            </button>
            {paletteOpen && (
              <div className="theme-menu" aria-label="Color palettes">
                <span className="theme-menu-title">Color scheme</span>
                <div className="theme-options" role="group" aria-label="Color palettes">
                  {PALETTES.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={`theme-option ${palette === option.id ? 'selected' : ''}`}
                      aria-pressed={palette === option.id}
                      disabled={!paletteReady}
                      onClick={() => choosePalette(option.id)}
                    >
                      <span className="theme-swatches" aria-hidden="true">
                        {option.colors.map((color, index) => <i key={index} style={{ backgroundColor: color }} />)}
                      </span>
                      <span>{option.name}{palette === option.id ? ' · Selected' : ''}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {!demo && <button className="btn sm" onClick={signOut}>Sign out</button>}
        </div>
      </div>

      <div className="dash-grid">
        <section className={`nextup ${next ? 'clickable' : ''}`} aria-label="Next up"
          {...(next ? { role: 'link', tabIndex: 0, onClick: openNext, onKeyDown: (ev: React.KeyboardEvent) => { if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openNext() } } } : {})}>
          {next ? (
            <>
              <div className="nextup-top"><span className="eyebrow">Next up</span><span className="arrow sm" aria-hidden>↗</span></div>
              <h2>{next.name}</h2>
              <p className="date">{whenShort(next)}</p>
              <hr />
              <span style={{ fontSize: 20 }}>To Do:</span>
              <ul className="todo">
                {missingPlan && (
                  <li className="todo-fp">
                    <span>No floor plan yet</span>
                    <Link className="btn white sm" to={`/events/${next.id}/floorplan?back=home`} onClick={(ev) => ev.stopPropagation()}>Add floor plan</Link>
                  </li>
                )}
                {todos.length === 0 && !missingPlan && <li style={{ color: 'var(--main-foreground)' }}>Nothing to do.</li>}
                {todos.map((t) => (
                  <li key={t.id}>
                    <button aria-pressed={t.done} className={t.done ? 'done' : ''} onClick={(ev) => { ev.stopPropagation(); patchEvent(next.id, { todos: next.todos.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)) }) }}>
                      <span className="box">{t.done ? '✓' : ''}</span>{t.text}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <span className="eyebrow">Next up</span>
              <h2>Nothing planned yet</h2>
              <p className="date">Create your next event to see it here.</p>
              <div className="shortcuts"><Link className="btn white sm" to="/events/new">New event</Link></div>
            </>
          )}
        </section>

        <div className="mid">
          <Link to="/events/new" className="tile span">New Event <span className="arrow" aria-hidden>↗</span></Link>
          <Link to="/gallery" className="tile span">Gallery <span className="arrow" aria-hidden>↗</span></Link>
          <Link to="/contacts" className="tile small">Contacts</Link>
          <div className="tile small soon" aria-disabled>Guest Stats <span className="pill grey" style={{ fontSize: 12 }}>Soon</span></div>
        </div>

        <section className="cal" aria-label="Calendar">
          <div className="cal-head">
            <div className="cal-selects">
              <select className="cal-select" aria-label="Calendar month" value={view.m} onChange={(e) => setView((current) => ({ ...current, m: Number(e.target.value) }))}>
                {Array.from({ length: 12 }, (_, month) => <option key={month} value={month}>{monthName(month)}</option>)}
              </select>
              <select className="cal-select" aria-label="Calendar year" value={view.y} onChange={(e) => setView((current) => ({ ...current, y: Number(e.target.value) }))}>
                {calendarYears.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </div>
            <div className="ctl">
              <button aria-label="Previous month" onClick={() => shift(-1)}>‹</button>
              <button aria-label="Next month" onClick={() => shift(1)}>›</button>
            </div>
          </div>
          <div className="cal-grid" role="grid">
            {weekdayLetters().map((l, i) => <span className="wd" key={i}>{l}</span>)}
            {monthGrid(view.y, view.m).flat().map((c) => (
              <button key={c.iso} aria-label={fmtCal(c.iso)} aria-pressed={c.iso === sel}
                className={['cal-day', !c.inMonth && 'out', c.iso === today && 'today', c.iso === sel && 'sel', byDay.has(c.iso) && 'has'].filter(Boolean).join(' ')}
                onClick={() => { setSel(c.iso); if (!c.inMonth) { const d = parseISO(c.iso); setView({ y: d.getFullYear(), m: d.getMonth() }) } }}>
                {parseISO(c.iso).getDate()}
              </button>
            ))}
          </div>
          <div className="cal-foot">
            <span>{fmtCal(sel)}</span>
            <div className="cal-day-actions">
              {dayEvents.length > 0 && <span className="pill dark">{dayEvents.length} event{dayEvents.length > 1 ? 's' : ''}</span>}
              <Link className="cal-add" to={`/events/new?date=${sel}`} aria-label={`Create event on ${fmtCal(sel)} ${parseISO(sel).getFullYear()}`} title="Create event on this day">+</Link>
            </div>
          </div>
          {dayEvents.length === 0 && <p className="empty-note">No events on this day.</p>}
          {dayEvents.map((e) => (
            <Link key={e.id} to={`/events/${e.id}`} className="cal-ev"><span className="dot" />{e.name}<small>{e.time}</small><span className="cal-ev-arrow" aria-hidden="true">↗</span></Link>
          ))}
        </section>
      </div>

      {(demo || hasSample || events.length === 0) && (
        <div className="demo-banner">
          {demo && <span><b>Demo mode.</b> No database connected, so data stays in this browser only.</span>}
          {hasSample ? <button className="btn sm" onClick={removeSample}>Remove sample data</button>
            : events.length === 0 && <button className="btn sm primary" onClick={loadSample}>Load sample events</button>}
        </div>
      )}
    </div>
  )
}
