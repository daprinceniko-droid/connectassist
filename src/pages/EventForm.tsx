import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../state/StoreProvider'
import { useToast } from '../state/ToastProvider'
import { Back, Modal } from '../components/ui'
import ContactFormModal from '../components/ContactFormModal'
import { ROOMS } from '../config'
import { useAuth } from '../state/AuthProvider'
import { EVENT_TYPES, type ContactCategory, type EventRec, type EventType, type FloorPlan, type Repeat, type Todo } from '../types'
import { addDays, daysBetween, fmtFull, todayISO, uid } from '../lib/dates'
import { MAX_OCCURRENCES, REPEAT_OPTIONS, cloneOccurrence, defaultUntil, repeatEvery, seriesDates } from '../lib/recurrence'
import { reuseSchedule } from '../lib/schedule'
import { byDateDesc, lastDay } from '../lib/select'
import { clonePlan, floorPlansOf } from '../lib/plan'

/** The checks Pawl can switch on for an event. They are what shows up under "To Do" on the home page. */
const CHECK_PRESETS = ['Make posters', 'Confirm DJ', 'Confirm caterer', 'Confirm instructor']
/** Adding a contact of this category suggests the matching check (so a DJ, a caterer and an instructor can all be on one event). */
const CHECK_FOR_CATEGORY: Partial<Record<ContactCategory, string>> = { DJ: 'Confirm DJ', Food: 'Confirm caterer', Instructor: 'Confirm instructor' }

async function resizeImage(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file)
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  URL.revokeObjectURL(url)
  return c.toDataURL('image/jpeg', 0.8)
}

function normalizeTime(value: string) {
  const input = value.trim()
  let hour: number
  let minute: number
  const colonTime = /^(\d+):(\d+)$/.exec(input)
  if (colonTime) {
    hour = Number(colonTime[1].slice(0, 2))
    minute = Number(colonTime[2].slice(0, 2))
  } else if (/^\d{1,2}$/.test(input)) {
    hour = Number(input)
    minute = 0
  } else if (/^\d{3,}$/.test(input)) {
    const digits = input.slice(0, 4).padStart(4, '0')
    hour = Number(digits.slice(0, 2))
    minute = Number(digits.slice(2))
  } else {
    return null
  }
  hour = Math.min(hour, 23)
  minute = Math.min(minute, 59)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function EventTimeInput({ id, value, invalid, onChange }: { id: string; value: string; invalid: boolean; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => setDraft(value), [value])
  const openPicker = () => {
    if (typeof picker.current?.showPicker === 'function') picker.current.showPicker()
  }
  const commit = () => {
    const normalized = normalizeTime(draft)
    if (normalized) {
      setDraft(normalized)
      onChange(normalized)
    } else if (!draft.trim()) {
      onChange('')
    } else {
      setDraft('')
      onChange('')
    }
  }
  return (
    <div className="time-input">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        className="input"
        placeholder="--:--"
        value={draft}
        aria-invalid={invalid}
        onChange={(event) => {
          const next = event.target.value
          setDraft(next)
          if (/^\d{2}:\d{2}$/.test(next)) {
            const normalized = normalizeTime(next)
            if (normalized) onChange(normalized)
          }
        }}
        onBlur={commit}
      />
      <button type="button" className="time-picker-button" aria-label="Choose time" onClick={openPicker}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </button>
      <input
        ref={picker}
        className="time-picker-native"
        type="time"
        value={value}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => { setDraft(event.target.value); onChange(event.target.value) }}
      />
    </div>
  )
}

export default function EventForm() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const location = useLocation()
  const { events, contacts, saveEventWithStatus, saveEventsWithStatus, saveContactWithStatus, deleteEventWithStatus, deleteEventsWithStatus } = useStore()
  const toast = useToast()
  const selectedGalleryType = (location.state as { galleryType?: string } | null)?.galleryType
  const galleryType = EVENT_TYPES.find((eventType) => eventType === selectedGalleryType)
  const galleryPath = galleryType ? `/gallery?type=${encodeURIComponent(galleryType)}` : '/gallery'
  const nav = useNavigate()
  const { user } = useAuth()
  const editing = id ? events.find((e) => e.id === id) : undefined

  const [name, setName] = useState(editing?.name ?? '')
  const [date, setDate] = useState(editing?.date ?? sp.get('date') ?? '')
  const [time, setTime] = useState(editing?.time ?? '')
  const [endDate, setEndDate] = useState(editing?.endDate ?? '')
  const [endTime, setEndTime] = useState(editing?.endTime ?? '')
  const [room, setRoom] = useState(editing?.room ?? ROOMS[2])
  const [type, setType] = useState<EventType>(editing?.type ?? 'Events')
  const [guests, setGuests] = useState(editing?.expectedGuests?.toString() ?? '')
  const [staffCount, setStaffCount] = useState(editing?.staffCount?.toString() ?? '')
  const [needsFP, setNeedsFP] = useState(editing?.needsFloorPlan ?? true)
  const [todos, setTodos] = useState<Todo[]>(editing?.todos ?? [])
  const [custom, setCustom] = useState('')
  const [bookedBy, setBookedBy] = useState(editing?.bookedBy ?? user?.name ?? 'Pawl')
  const [usedFrom, setUsedFrom] = useState<string | null>(null)
  const [repeat, setRepeat] = useState<Repeat | ''>('')
  const [until, setUntil] = useState('')
  const [contactIds, setContactIds] = useState<string[]>(editing?.contactIds ?? [])
  const [cover, setCover] = useState<string | null>(editing?.coverUrl ?? null)
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [addContactOpen, setAddContactOpen] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [galleryQuery, setGalleryQuery] = useState('')
  const [srcPlans, setSrcPlans] = useState<FloorPlan[]>([])
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [confirmDel, setConfirmDel] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const dirty = useRef(false)
  const skipAutoSave = useRef(false)
  const saving = useRef(false)
  const saveOnExit = useRef<() => Promise<void>>(async () => {})

  const today = todayISO()
  const pastEvents = useMemo(() => events.filter((event) => lastDay(event) < today).sort(byDateDesc), [events, today])
  const matchingPastEvents = useMemo(() => {
    const term = galleryQuery.trim().toLowerCase()
    return pastEvents.filter((event) => !term || `${event.name} ${event.room} ${event.type}`.toLowerCase().includes(term))
  }, [pastEvents, galleryQuery])
  const applyFrom = (srcId: string) => {
    const s = events.find((e) => e.id === srcId); if (!s) return
    dirty.current = true
    setName(s.name); setDate(s.date); setTime(s.time); setEndDate(s.endDate ?? ''); setEndTime(s.endTime ?? '')
    setType(s.type); setRoom(s.room); setGuests(s.expectedGuests?.toString() ?? ''); setNeedsFP(s.needsFloorPlan)
    setStaffCount(s.staffCount?.toString() ?? '')
    setContactIds(s.contactIds); setTodos(s.todos.map((todo) => ({ ...todo, id: uid(), done: false })))
    setBookedBy(s.bookedBy); setCover(s.coverUrl); setNotes(s.notes)
    setUsedFrom(srcId); setSrcPlans(floorPlansOf(s)); setGalleryOpen(false); setErrs({})
    toast(`Started from ${s.name}`)
  }
  useEffect(() => { const f = sp.get('from'); if (f && !editing) applyFrom(f) /* eslint-disable-next-line */ }, [])

  if (id && !editing) return <div className="page"><div className="topbar"><Back to="/" label="Home" /><Back to="/gallery" label="Gallery" /></div><p className="subtitle" style={{ marginTop: 24 }}>That event no longer exists.</p></div>

  const selected = contacts.filter((c) => contactIds.includes(c.id))
  const matches = contacts.filter((c) => !contactIds.includes(c.id) && (!q || `${c.name} ${c.category} ${c.speciality}`.toLowerCase().includes(q.toLowerCase())))
  const hasCheck = (text: string) => todos.some((t) => t.text === text)
  const toggleCheck = (text: string) => { dirty.current = true; setTodos(hasCheck(text) ? todos.filter((t) => t.text !== text) : [...todos, { id: uid(), text, done: false }]) }
  const addCustom = () => { const t = custom.trim(); if (t && !hasCheck(t)) { dirty.current = true; setTodos([...todos, { id: uid(), text: t, done: false }]) } setCustom('') }
  const clearErrors = (...fields: string[]) => setErrs((current) => {
    if (!fields.some((field) => field in current)) return current
    const next = { ...current }
    fields.forEach((field) => { delete next[field] })
    return next
  })
  const changeDate = (nextDate: string) => {
    if (!nextDate) {
      setDate('')
      setEndDate('')
    } else if (date && endDate) {
      const shift = daysBetween(date, nextDate)
      const shiftedEnd = addDays(endDate, shift)
      setEndDate(shiftedEnd < nextDate ? nextDate : shiftedEnd)
      setDate(nextDate)
    } else {
      setDate(nextDate)
    }
    clearErrors('date', 'endDate', 'endTime', 'until', 'conflict')
  }
  const addContact = (c: (typeof contacts)[number]) => {
    dirty.current = true
    setContactIds((list) => list.includes(c.id) ? list : [...list, c.id]); setQ(''); setOpen(false)
    const check = CHECK_FOR_CATEGORY[c.category]
    if (check) setTodos((list) => list.some((t) => t.text === check) ? list : [...list, { id: uid(), text: check, done: false }])
  }
  const endDateValue = endDate || date
  // Recurring: the series is created in one go, one event per date, so each night keeps its own guest count and reflection.
  const untilValue = until || (repeat && date ? defaultUntil(date, repeat) : '')
  const dates = repeat && date && untilValue ? seriesDates(date, repeat, untilValue) : []
  const upcomingInSeries = editing?.seriesId ? events.filter((x) => x.seriesId === editing.seriesId && x.id !== editing.id && x.date >= todayISO()) : []
  const otherInSeries = editing?.seriesId ? events.filter((x) => x.seriesId === editing.seriesId && x.id !== editing.id) : []

  const saveForm = async (applyToAll = false, options: { navigateAfter?: boolean; showErrors?: boolean } = {}) => {
    const er: Record<string, string> = {}
    if (!name.trim()) er.name = 'Give the event a name.'
    if (!date) er.date = 'Pick a date.'
    if (!time) er.time = 'Add the start time.'
    if (date && endDateValue < date) er.endDate = 'The end date can’t be before the start date.'
    else if (date && time && endTime && `${endDateValue} ${endTime}` <= `${date} ${time}`) er.endTime = 'The end has to be after the start.'
    if (guests && (!/^\d+$/.test(guests))) er.guests = 'Use a whole number.'
    if (staffCount && (!/^\d+$/.test(staffCount))) er.staffCount = 'Use a whole number of 0 or more.'
    if (!editing && repeat) {
      if (!untilValue || untilValue < date) er.until = 'Pick an end date on or after the start date.'
      else if (dates.length > MAX_OCCURRENCES) er.until = `That makes more than ${MAX_OCCURRENCES} events. Pick an earlier end date; you can add more later.`
    }
    if (date && time) {
      const applyingSeries = !!(applyToAll && editing?.seriesId)
      const candidateDates = applyingSeries
        ? [date, ...otherInSeries.map((event) => event.date)]
        : editing ? [date] : repeat ? dates : [date]
      const ignoredEventIds = new Set([
        ...(editing ? [editing.id] : []),
        ...(applyingSeries ? otherInSeries.map((event) => event.id) : []),
      ])
      const conflict = events.find((event) =>
        !ignoredEventIds.has(event.id) &&
        candidateDates.includes(event.date) &&
        event.time === time &&
        event.room === room
      )
      if (conflict) {
        er.conflict = `“${conflict.name}” already uses this room at ${fmtFull(conflict.date)} ${conflict.time}. Choose a different date, time, or room.`
      }
    }
    if (Object.keys(er).length) {
      if (options.showErrors !== false) {
        setErrs(er)
        requestAnimationFrame(() => {
          const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
          firstInvalid?.focus({ preventScroll: true })
          firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        })
      } else {
        toast('Updates not saved: some event details are missing or invalid.', 'error')
      }
      return false
    }
    if (saving.current) return false
    saving.current = true
    try {
    const base = {
      name: name.trim(), date, time, endDate: endDateValue > date ? endDateValue : null, endTime: endTime || null, room, type,
      expectedGuests: guests ? Number(guests) : null, staffCount: staffCount ? Number(staffCount) : null,
      needsFloorPlan: needsFP, contactIds, coverUrl: cover, notes, bookedBy: bookedBy.trim(), todos,
    }
    if (editing) {
      const mine = { ...editing, ...base }
      let success: boolean
      if (applyToAll && otherInSeries.length) {
        const shared = {
          name: base.name, time: base.time, endTime: base.endTime, room: base.room, type: base.type,
          expectedGuests: base.expectedGuests, staffCount: base.staffCount, needsFloorPlan: base.needsFloorPlan,
          contactIds: base.contactIds, bookedBy: base.bookedBy, coverUrl: base.coverUrl,
          schedule: editing.schedule, foodBeverage: editing.foodBeverage, todos: base.todos,
        }
        success = await saveEventsWithStatus([mine, ...otherInSeries.map((x) => ({
          ...x, ...shared,
          schedule: shared.schedule.map((item) => ({ ...item, id: uid() })),
          todos: shared.todos.map((todo) => ({ ...todo, id: uid(), done: false })),
        }))])
      } else {
        success = await saveEventWithStatus(mine)
      }
      if (!success) return false
      dirty.current = false
      if (options.navigateAfter) nav(`/events/${editing.id}`, { state: location.state })
    } else {
      const src = usedFrom ? events.find((x) => x.id === usedFrom) : undefined
      const copiedPlans = srcPlans.length && srcPlans[0].room === room ? srcPlans.map(clonePlan) : []
      const rec: EventRec = {
        id: uid(), ...base, signups: null, actualGuests: null, rating: null, reflection: '', floorPlan: copiedPlans[0] ?? null, floorPlans: copiedPlans,
        // Keep the new event's timeline aligned with its copied start time.
        schedule: src ? reuseSchedule(src.schedule, src.time, time) : [], foodBeverage: src?.foodBeverage ?? '',
        shareToken: null, guestSurveyToken: null, guests: [], isSample: false, createdAt: new Date().toISOString(), seriesId: null, repeat: null,
      }
      if (repeat) {
        const sid = uid()
        const first: EventRec = { ...rec, seriesId: sid, repeat }
        const all = [first, ...dates.slice(1).map((d) => cloneOccurrence(first, d, sid, repeat))]
        const success = await saveEventsWithStatus(all)
        if (!success) return false
      } else {
        const success = await saveEventWithStatus(rec)
        if (!success) return false
      }
      dirty.current = false
      if (options.navigateAfter !== false) {
        nav(`/events/${rec.id}`, { state: { skipEventBack: true, ...(galleryType ? { galleryType } : {}) } })
        requestAnimationFrame(() => window.scrollTo(0, 0))
      }
    }
    return true
    } finally {
      saving.current = false
    }
  }

  saveOnExit.current = async () => {
    if (dirty.current && !skipAutoSave.current) await saveForm(false, { navigateAfter: false, showErrors: false })
  }
  useEffect(() => () => {
    if (dirty.current && !skipAutoSave.current) void saveOnExit.current()
  }, [])

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    await saveForm(false, { navigateAfter: !editing, showErrors: true })
  }
  const deleteFromForm = async (allUpcoming: boolean) => {
    if (!editing) return
    skipAutoSave.current = true
    const success = allUpcoming
      ? await deleteEventsWithStatus([editing.id, ...upcomingInSeries.map((event) => event.id)])
      : await deleteEventWithStatus(editing.id)
    if (!success) {
      skipAutoSave.current = false
      return
    }
    toast(allUpcoming ? `${upcomingInSeries.length + 1} events deleted` : 'Event deleted')
    nav(galleryPath)
  }

  return (
    <div className="page">
      <div className="topbar">
        <Back to="/" label="Home" />
        {editing && <Back to={`/events/${editing.id}`} label="Event" state={{ skipEventBack: true }} />}
      </div>
      <h1 className="title">{editing ? 'Edit event' : 'New event'}</h1>
      <p className="subtitle" style={{ marginBottom: 36 }}>
        {editing ? 'Change the basics of this event.' : 'The basics for this event. You build the timeline yourself in the rundown, or start from a past event to reuse its details.'}
      </p>
      <form ref={formRef} className="form-grid" onSubmit={submit} onChange={(event) => {
        const target = event.target as HTMLElement
        if (target.id !== 'v' && target.getAttribute('aria-label') !== 'Add your own check') dirty.current = true
      }} noValidate>
        <div className="card form-card">
          <div className="field"><label htmlFor="n">Event name</label>
            <input id="n" className="input" placeholder="e.g. Founders Coworking Night" value={name} onChange={(e) => { setName(e.target.value); clearErrors('name') }} aria-invalid={!!errs.name} />
            {errs.name && <p className="error-text" role="alert">{errs.name}</p>}</div>
          <div className="grid-2">
            <div className="field"><label htmlFor="d">Start date</label>
              <input id="d" type="date" className="input" value={date} onChange={(e) => changeDate(e.target.value)} aria-invalid={!!errs.date} />
              {errs.date && <p className="error-text" role="alert">{errs.date}</p>}</div>
            <div className="field"><label htmlFor="t">Start time</label>
              <EventTimeInput id="t" value={time} invalid={!!errs.time} onChange={(value) => { setTime(value); clearErrors('time', 'endTime', 'conflict') }} />
              {errs.time && <p className="error-text" role="alert">{errs.time}</p>}</div>
          </div>
          <div className="grid-2">
            <div className="field"><label htmlFor="ed">End date</label>
              <input id="ed" type="date" className="input" value={endDateValue} min={date || undefined} onChange={(e) => { setEndDate(e.target.value); clearErrors('endDate', 'endTime') }} aria-invalid={!!errs.endDate} />
              {errs.endDate && <p className="error-text" role="alert">{errs.endDate}</p>}</div>
            <div className="field"><label htmlFor="et">End time</label>
              <EventTimeInput id="et" value={endTime} invalid={!!errs.endTime} onChange={(value) => { setEndTime(value); clearErrors('endTime') }} />
              {errs.endTime && <p className="error-text" role="alert">{errs.endTime}</p>}</div>
          </div>
          {!editing && (
            <div className="grid-2">
              <div className="field"><label htmlFor="rp">Repeats</label>
                <select id="rp" className="select" value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat | '')}>
                  <option value="">Does not repeat</option>
                  {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
              {repeat && (
                <div className="field"><label htmlFor="ru">Repeat until</label>
                  <input id="ru" type="date" className="input" value={untilValue} min={date || undefined} onChange={(e) => { setUntil(e.target.value); clearErrors('until') }} aria-invalid={!!errs.until} />
                  {errs.until && <p className="error-text" role="alert">{errs.until}</p>}</div>)}
            </div>)}
          {!editing && repeat && dates.length > 0 && !errs.until && (
            <p className="hint" style={{ marginTop: -6 }}>
              Creates <b>{dates.length > MAX_OCCURRENCES ? `more than ${MAX_OCCURRENCES}` : dates.length} event{dates.length === 1 ? '' : 's'}</b>: {dates.slice(0, 3).map(fmtFull).join(', ')}{dates.length > 3 ? ` … ${fmtFull(dates[dates.length - 1])}` : ''}. Each one keeps its own guest count and reflection.
            </p>)}
          <div className="grid-2">
            <div className="field"><label htmlFor="r">Room / layout</label>
              <select id="r" className="select" value={room} onChange={(e) => { setRoom(e.target.value); clearErrors('conflict') }} aria-invalid={!!errs.conflict}>
                {[...new Set([...ROOMS, room])].map((r) => <option key={r}>{r}</option>)}</select>
              {errs.conflict && <p className="error-text" role="alert">{errs.conflict}</p>}</div>
            <div className="field"><label htmlFor="ty">Type</label>
              <select id="ty" className="select" value={type} onChange={(e) => setType(e.target.value as EventType)}>
                {EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
          </div>
          <div className="grid-2">
            <div className="field"><label htmlFor="g">Guest capacity</label>
              <input id="g" inputMode="numeric" className="input" placeholder="e.g. 40" value={guests} onChange={(e) => { setGuests(e.target.value); clearErrors('guests') }} aria-invalid={!!errs.guests} />
              {errs.guests && <p className="error-text" role="alert">{errs.guests}</p>}</div>
            <div className="field"><label htmlFor="fp">Floor plan</label>
              <select id="fp" className="select" value={needsFP ? 'yes' : 'no'} onChange={(e) => setNeedsFP(e.target.value === 'yes')}>
                <option value="yes">Needed</option><option value="no">Not needed</option></select></div>
          </div>
          <div className="field"><label htmlFor="sc">Staff on shift</label>
            <input id="sc" type="number" min={0} step={1} className="input" value={staffCount} onChange={(e) => { setStaffCount(e.target.value); clearErrors('staffCount') }} aria-invalid={!!errs.staffCount} />
            {errs.staffCount && <p className="error-text" role="alert">{errs.staffCount}</p>}</div>
          <div className="field picker"><label htmlFor="v">External</label>
            <input id="v" className="input" autoComplete="off" placeholder="Search the vendor directory…" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }}
              onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
            {open && (
              <div className="picker-list">
                {matches.slice(0, 8).map((c) => (
                  <button type="button" key={c.id} onMouseDown={(e) => e.preventDefault()} onClick={() => addContact(c)}>
                    <span>{c.name}</span><small>{c.category}</small></button>))}
                {matches.length === 0 && <div className="empty-note" style={{ padding: 12 }}>No match. <button type="button" className="link-arrow" onClick={() => { setOpen(false); setAddContactOpen(true) }}>+ Add contact</button></div>}
              </div>)}
            {selected.length > 0 && (
              <div className="chip-row" style={{ marginTop: 6 }}>
                {selected.map((c) => <span className="tag" key={c.id}>{c.name}<button type="button" aria-label={`Remove ${c.name}`} onClick={() => { dirty.current = true; setContactIds(contactIds.filter((x) => x !== c.id)) }}>×</button></span>)}
              </div>)}
          </div>
          <div className="field"><label htmlFor="bb">Booked by</label>
            <input id="bb" className="input" value={bookedBy} onChange={(e) => setBookedBy(e.target.value)} autoComplete="off" /></div>
          <div className="field"><span className="label">Checks for the home page “To Do”</span>
            <div className="chip-row" role="group" aria-label="Checks">
              {CHECK_PRESETS.map((c) => <button type="button" key={c} className={`btn sm ${hasCheck(c) ? 'primary' : 'white'}`} aria-pressed={hasCheck(c)} onClick={() => toggleCheck(c)}>{hasCheck(c) ? '✓ ' : '+ '}{c}</button>)}
              {todos.filter((t) => !CHECK_PRESETS.includes(t.text)).map((t) => <span className="tag" key={t.id}>{t.text}<button type="button" aria-label={`Remove ${t.text}`} onClick={() => { dirty.current = true; setTodos(todos.filter((x) => x.id !== t.id)) }}>×</button></span>)}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <input className="input" aria-label="Add your own check" placeholder="Your own check, e.g. Order flowers" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom() } }} />
              <button type="button" className="btn" disabled={!custom.trim()} onClick={addCustom}>Add</button>
            </div>
          </div>
          <div className="form-foot">
            {!editing ? <div className="auto-note"><span className="tick">✓</span>{usedFrom ? 'Details and timeline will be copied from the past event' : 'You build the timeline in the rundown next'}</div>
              : <button type="button" className="btn outline" onClick={() => setConfirmDel(true)}>Delete event</button>}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button type="button" className="btn outline" onClick={() => { skipAutoSave.current = true; nav(-1) }}>Cancel</button>
              <button type="submit" className="btn primary" disabled={saving.current}>{editing ? 'Save' : 'Create event'}</button>
              {editing?.seriesId && editing.repeat && otherInSeries.length > 0 && (
                <button type="button" className="btn outline" disabled={!dirty.current || saving.current} onClick={() => void saveForm(true)}>Save for all events</button>
              )}
            </div>
          </div>
        </div>

        <div className="stack">
          {!editing && (
            <div className="card dark" style={{ padding: 24 }}>
              <h3 style={{ margin: 0, fontSize: 22 }}>Start from a past event</h3>
              <p className="muted" style={{ margin: '4px 0 16px', color: 'var(--main-foreground)', fontSize: 14 }}>Reuse its details, cover picture, floor plan and vendors</p>
              <button type="button" className="btn white" onClick={() => { setGalleryQuery(''); setGalleryOpen(true) }}>View gallery</button>
            </div>)}
          <div className="card" style={{ padding: 24 }}>
            <span className="label">Cover picture</span>
            <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { dirty.current = true; setCover(await resizeImage(f)); toast('Cover photo added') } }} />
            <button type="button" className="cover-drop" style={{ marginTop: 8, backgroundImage: cover ? `url(${cover})` : undefined }} onClick={() => file.current?.click()}>
              {!cover && <><span className="plus">+</span>Tap to add a photo</>}</button>
            {cover && <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => { dirty.current = true; setCover(null) }}>Remove photo</button>}
          </div>
          <div className="card" style={{ padding: 24 }}>
            <label className="label" htmlFor="nt">Notes</label>
            <textarea id="nt" className="textarea" style={{ marginTop: 8 }} placeholder="Anything important to remember for this event…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
      </form>
      {galleryOpen && (
        <Modal title="Choose a past event" lead="Select an event to reuse its details, dates, schedule, notes and cover picture." className="reuse-gallery-modal" onClose={() => setGalleryOpen(false)}>
          <div className="field reuse-gallery-search">
            <label htmlFor="past-event-search">Search past events</label>
            <input id="past-event-search" className="input" value={galleryQuery} onChange={(e) => setGalleryQuery(e.target.value)} placeholder="Search by name, room or type…" />
          </div>
          {matchingPastEvents.length > 0 ? (
            <div className="reuse-gallery-grid">
              {matchingPastEvents.map((event) => (
                <button
                  type="button"
                  key={event.id}
                  className={`ecard reuse-event-card ${event.coverUrl ? 'cover' : ''}`}
                  style={event.coverUrl ? { backgroundImage: `url(${event.coverUrl})` } : undefined}
                  aria-label={`Reuse ${event.name}, ${fmtFull(event.date)}`}
                  onClick={() => applyFrom(event.id)}
                >
                  <div className="top"><span className="pill">{event.type}</span><span className="pill">Past event</span></div>
                  <div>
                    <h3>{event.name}</h3>
                    <span className="meta">{fmtFull(event.date)}{lastDay(event) > event.date ? ` – ${fmtFull(lastDay(event))}` : ''}</span>
                    <span className="meta">{event.room}</span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="empty-note reuse-gallery-empty">{pastEvents.length ? 'No past events match your search.' : 'There are no past events to reuse yet.'}</p>
          )}
        </Modal>
      )}
      {confirmDel && editing && (
        <Modal title={editing.seriesId ? 'Delete from the series?' : 'Delete this event?'} lead={editing.seriesId
          ? `“${editing.name}” repeats ${editing.repeat ? repeatEvery(editing.repeat) : ''}. Delete only this one, or this one and the ${upcomingInSeries.length} upcoming after it. Past events are never touched. This can’t be undone.`
          : `“${editing.name}” and its rundown will be removed from the archive. This can’t be undone.`} onClose={() => setConfirmDel(false)}>
          <div className="foot"><button className="btn outline" onClick={() => setConfirmDel(false)}>Keep event</button>
            {editing.seriesId && upcomingInSeries.length > 0 && (
             <button className="btn outline" onClick={() => void deleteFromForm(true)}>This and all upcoming</button>)}
            <button className="btn primary" onClick={() => void deleteFromForm(false)}>{editing.seriesId ? 'Only this event' : 'Delete event'}</button></div>
        </Modal>)}
      {addContactOpen && <ContactFormModal initial={null} onClose={() => setAddContactOpen(false)} onSave={async (c) => {
        const saved = await saveContactWithStatus(c)
        if (!saved) return false
        addContact(c)
        setAddContactOpen(false)
        return true
      }} />}
    </div>
  )
}
