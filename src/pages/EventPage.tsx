import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { useStore } from '../state/StoreProvider'
import { Back, Modal } from '../components/ui'
import NotesBox from '../components/NotesBox'
import PlanSvg from '../components/PlanSvg'
import { floorPlanName, floorPlansOf } from '../lib/plan'
import { isUpcoming, needsUpdate, pct, peopleOf, whenFull, whenShort } from '../lib/select'
import { repeatEvery } from '../lib/recurrence'
import { fmtFull, todayISO, uid } from '../lib/dates'
import { useToast } from '../state/ToastProvider'
import { EVENT_TYPES } from '../types'
import { previousNonEventOverviewIndex, previousNonEventWorkflowIndex } from '../lib/navigationHistory'

export default function EventPage() {
  const { id } = useParams()
  const { events, contacts, patchEvent, patchEventWithStatus, saveEventsWithStatus, deleteEventWithStatus, deleteEventsWithStatus } = useStore()
  const [confirmDel, setConfirmDel] = useState(false)
  const [newTodoText, setNewTodoText] = useState('')
  const nav = useNavigate()
  const location = useLocation()
  const skipEventBack = (location.state as { skipEventBack?: boolean } | null)?.skipEventBack
  const selectedGalleryType = (location.state as { galleryType?: string } | null)?.galleryType
  const galleryType = EVENT_TYPES.find((eventType) => eventType === selectedGalleryType)
  const galleryPath = galleryType ? `/gallery?type=${encodeURIComponent(galleryType)}` : '/gallery'
  const toast = useToast()
  const historyIndex = typeof window.history.state?.idx === 'number' ? window.history.state.idx : 0
  const previousIndex = id && skipEventBack
    ? previousNonEventWorkflowIndex(historyIndex, id)
    : previousNonEventOverviewIndex(historyIndex)
  const canGoBack = historyIndex > 0
  const goBack = () => {
    if (previousIndex == null) nav(galleryPath, { replace: true })
    else nav(previousIndex - historyIndex)
  }
  const e = events.find((x) => x.id === id)
  if (!e) return <div className="page"><div className="topbar"><Back to="/" label="Home" />{canGoBack && <button type="button" className="btn back" onClick={goBack}>← Back</button>}</div><p className="subtitle" style={{ marginTop: 24 }}>That event no longer exists.</p></div>

  const series = e.seriesId && e.repeat ? events.filter((x) => x.seriesId === e.seriesId).sort((a, b) => a.date.localeCompare(b.date)) : []
  const upcomingInSeries = series.filter((event) => event.id !== e.id && event.date >= todayISO())
  const people = peopleOf(e, contacts)
  const floorPlans = floorPlansOf(e)
  const rooms = floorPlans.length ? floorPlans.map((plan, index) => `${floorPlanName(plan, index)} - ${plan.room}`) : [e.room].filter(Boolean)
  const djs = people.filter((p) => p.category === 'DJ')
  const vendors = people.filter((p) => p.category !== 'DJ')
  const logged = e.actualGuests != null || e.signups != null
  const share = e.actualGuests != null && e.signups != null ? pct(e.actualGuests, e.signups) : null
  const upcoming = isUpcoming(e)
  const chips = (list: typeof people, emptyLabel = 'None') => list.length ? list.map((p) => <span key={p.id}>{p.name}</span>) : <span style={{ color: 'var(--muted)' }}>{emptyLabel}</span>
  const removeFloorPlan = (index: number) => {
    const remaining = floorPlans.filter((_, planIndex) => planIndex !== index)
    void patchEvent(e.id, { floorPlan: remaining[0] ?? null, floorPlans: remaining, needsFloorPlan: true })
  }
  const deleteCurrentEvent = async () => {
    if (!await deleteEventWithStatus(e.id)) return
    toast('Event deleted')
    nav(galleryPath)
  }
  const deleteUpcomingEvents = async () => {
    const ids = [e.id, ...upcomingInSeries.map((event) => event.id)]
    if (!await deleteEventsWithStatus(ids)) return
    toast(`${ids.length} events deleted`)
    nav(galleryPath)
  }
  const addTodo = () => {
    const text = newTodoText.trim()
    if (!text) return
    void patchEvent(e.id, { todos: [...e.todos, { id: uid(), text, done: false }] })
    setNewTodoText('')
  }
  const copyTodosToSeries = async () => {
    const updates = series.map((occurrence) => ({
      ...occurrence,
      todos: occurrence.id === e.id
        ? e.todos
        : e.todos.map((todo) => ({ ...todo, id: uid(), done: false })),
    }))
    await saveEventsWithStatus(updates)
  }

  return (
    <div className="page">
      <div className="topbar"><Back to="/" label="Home" />{canGoBack && <button type="button" className="btn back" onClick={goBack}>← Back</button>}</div>
      {e.coverUrl ? (
        <section className="event-hero" aria-label="Event overview">
          <div className="event-hero-art" aria-hidden="true"><img src={e.coverUrl} alt="" /></div>
          <div className="event-hero-content">
            <span className="eyebrow">Event overview</span>
            <h1 className="title">{e.name}</h1>
            <p className="subtitle">{whenShort(e)} · {rooms.join(', ')} · {e.type}</p>
            <div className="actions">
              <Link className="btn primary" to={`/events/${e.id}/edit`} state={galleryType ? { galleryType } : undefined}>Edit</Link>
              <Link className="btn" to={`/events/${e.id}/guests`}>Guest Data</Link>
              <Link className="btn" to={`/events/new?from=${e.id}`} state={galleryType ? { galleryType } : undefined}>Reuse this event</Link>
              <button type="button" className="btn" onClick={() => setConfirmDel(true)}>Delete event</button>
            </div>
          </div>
        </section>
      ) : (
        <div className="head" style={{ marginTop: 6 }}>
          <div>
            <h1 className="title" style={{ marginBottom: 8 }}>{e.name}</h1>
            <p className="subtitle">{whenShort(e)} · {rooms.join(', ')} · {e.type}</p>
          </div>
          <div className="actions">
            <Link className="btn primary" to={`/events/${e.id}/edit`} state={galleryType ? { galleryType } : undefined}>Edit</Link>
            <Link className="btn" to={`/events/${e.id}/guests`}>Guest Data</Link>
            <Link className="btn" to={`/events/new?from=${e.id}`} state={galleryType ? { galleryType } : undefined}>Reuse this event</Link>
            <button type="button" className="btn" onClick={() => setConfirmDel(true)}>Delete event</button>
          </div>
        </div>
      )}

      <div className="event-grid">
        {upcoming ? (
          <section className="card dark" aria-label="To Do List">
            <div className="card-head"><span className="eyebrow">To Do</span>
              <div className="actions">
                {series.length > 1 && <button type="button" className="btn white sm" onClick={() => void copyTodosToSeries()}>Copy list to all dates</button>}
                {e.todos.length > 0 && <span className="pill">{e.todos.filter((todo) => todo.done).length}/{e.todos.length} done</span>}
              </div></div>
            {e.todos.length ? (
              <ul className="todo">
                {e.todos.map((todo) => (
                  <li key={todo.id}>
                    <button aria-pressed={todo.done} className={todo.done ? 'done' : ''} onClick={() => patchEvent(e.id, { todos: e.todos.map((item) => item.id === todo.id ? { ...item, done: !item.done } : item) })}>
                      <span className="box">{todo.done ? '✓' : ''}</span>{todo.text}
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted" style={{ margin: 0 }}>No to-dos added for this event.</p>}
            {e.needsFloorPlan && floorPlans.length === 0 && (
              <div className="todo-fp">
                <span>Floor plan needed</span>
                <Link className="btn white sm" to={`/events/${e.id}/floorplan?back=event`}>Create floor plan</Link>
              </div>
            )}
            <form className="todo-add" onSubmit={(event) => { event.preventDefault(); addTodo() }}>
              <input className="input" aria-label="Add a to-do task" placeholder="Add a to-do task…" value={newTodoText} onChange={(event) => setNewTodoText(event.target.value)} />
              <button type="submit" className="btn white sm" disabled={!newTodoText.trim()}>Add</button>
            </form>
          </section>
        ) : (
        <section className="card dark" aria-label="Attendance" style={{ minHeight: 520, display: 'flex', flexDirection: 'column' }}>
          <div className="card-head"><span className="eyebrow">Attendance</span>
            {e.actualGuests != null ? <span className="pill">Logged</span> : needsUpdate(e) ? <span className="pill">Needs update</span> : <span className="pill">{upcoming ? 'Upcoming' : 'Today'}</span>}</div>
          {logged ? <div className="big-num">{e.actualGuests ?? e.signups}</div> : <div className="big-dash" aria-hidden />}
          {e.actualGuests != null && <p className="muted" style={{ margin: '-8px 0 16px' }}>Sign-ups: {e.signups ?? 'Not logged'}</p>}
          <p className="muted" style={{ margin: '0 0 16px', fontSize: 18 }}>
            {e.actualGuests != null
              ? `${share != null ? `${share}% of sign-ups showed up · ` : ''}${e.actualGuests} show-ups${e.signups != null ? ` · ${e.signups} sign-ups` : ''}`
              : e.signups != null ? `${e.signups} sign-ups · show-ups not logged yet` : 'Sign-ups and show-ups not logged yet'}
          </p>
          <p className="muted" style={{ margin: '0 0 16px' }}>Guest capacity: {e.expectedGuests ?? 'Not set'}</p>
          <div className="bar" role="progressbar" aria-valuenow={Math.min(100, share ?? 0)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, share ?? 0)}%` }} /></div>
          <hr className="rule" />
          <span className="eyebrow" style={{ color: 'var(--main-foreground)' }}>Post-event update</span>
          {logged ? (
            <>
              <p>{e.rating ? <b style={{ color: 'var(--main-foreground)' }}>{e.rating}. </b> : null}{e.reflection || 'No reflection added.'}</p>
              <div style={{ marginTop: 'auto' }}><Link className="btn white" to={`/events/${e.id}/update`}>Edit update</Link></div>
            </>
          ) : (
            <>
              <p>{upcoming ? 'After the event, add sign-ups, show-ups, and a short reflection so the archive stays accurate.' : 'Add sign-ups, show-ups, and a short reflection so the archive stays accurate.'}</p>
              {!upcoming && <div style={{ marginTop: 'auto' }}><Link className="btn white" to={`/events/${e.id}/update`}>{logged ? 'Edit attendance' : 'Log sign-ups / show-ups'}</Link></div>}
            </>
          )}
        </section>
        )}

        <div className="stack event-grid-rundown">
          <section className="card" aria-label="Rundown - BEO">
            <div className="card-head"><span className="eyebrow">Rundown - BEO</span></div>
            <div className="mini-rundown">{e.schedule.length === 0 ? <span style={{ color: 'var(--muted)' }}>No timeline yet</span> : e.schedule.slice(0, 4).map((s) => <div key={s.id}><b>{s.time}</b>{s.title}</div>)}</div>
            <Link className="link-arrow" style={{ marginTop: 14 }} to={`/events/${e.id}/rundown`}>Open rundown ↗</Link>
          </section>

          <section className="card" aria-label="Key details">
            <div className="card-head"><span className="eyebrow">Key details</span></div>
            <div className="kv"><span>Date &amp; time</span><span>{whenFull(e)}</span></div>
            <div className="kv"><span>Guest capacity</span><span>{e.expectedGuests ?? 'To be confirmed'}</span></div>
            <div className="kv"><span>Booked by</span><span>{e.bookedBy || '—'}</span></div>
            {series.length > 0 && e.repeat && (
              <div className="kv"><span>Repeats</span>
                <span style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <span>{repeatEvery(e.repeat)} · {series.filter((x) => x.date >= todayISO()).length} upcoming, until {fmtFull(series[series.length - 1].date)}</span>
                </span></div>)}
            {series.length > 0 && e.repeat && (
              <div className="series-dates" aria-label="Recurring event dates">
                <div className="series-dates-heading"><span className="eyebrow">All dates · edit separately</span><span className="pill">{series.length}</span></div>
                <ul>
                  {series.map((occurrence) => (
                    <li key={occurrence.id} className={occurrence.id === e.id ? 'current' : ''}>
                      <Link className="series-date-main" to={`/events/${occurrence.id}`} replace state={location.state} aria-current={occurrence.id === e.id ? 'page' : undefined}>
                        <span>{fmtFull(occurrence.date)}</span>
                        <small>{occurrence.time}{occurrence.endTime ? ` – ${occurrence.endTime}` : ''}{occurrence.id === e.id ? ' · Current' : ''}</small>
                      </Link>
                      <Link className="series-date-edit" to={`/events/${occurrence.id}/edit`} state={galleryType ? { galleryType } : undefined} aria-label={`Edit event on ${fmtFull(occurrence.date)}`}>Edit</Link>
                    </li>
                  ))}
                </ul>
              </div>)}
            <div className="kv"><span>Rooms</span><span>{rooms.join(', ')}</span></div>
            <div className="kv"><span>Type</span><span>{e.type}</span></div>
            <div className="kv"><span>DJ</span><span>{chips(djs, 'To be confirmed')}</span></div>
            <div className="kv"><span>Vendors</span><span>{chips(vendors)}</span></div>
            <div className="kv"><span>Staff on shift</span><span>{e.staffCount ?? '—'}</span></div>
          </section>
        </div>

        <div className="stack event-grid-plans">
          {(e.needsFloorPlan || floorPlans.length > 0) && (
            <section className="card" aria-label="Floor plans">
              <div className="card-head"><span className="eyebrow">Floor plans</span><span className="pill">{floorPlans.length} room{floorPlans.length === 1 ? '' : 's'}</span></div>
              {floorPlans.length ? floorPlans.map((plan, index) => (
                <div key={`${plan.room}-${index}`} className="event-floor-plan">
                  <Link to={`/events/${e.id}/floorplan?back=event&plan=${index}`} className="fp-box" style={{ display: 'block' }} aria-label={`Open floor plan for ${plan.room}`}>
                    <PlanSvg plan={plan} />
                  </Link>
                  <div className="event-floor-plan-footer">
                    <Link to={`/events/${e.id}/floorplan?back=event&plan=${index}`} className="event-floor-plan-label">
                      {floorPlanName(plan, index)} - {plan.room}
                    </Link>
                    <button type="button" className="icon-button event-floor-plan-delete" aria-label={`Delete floor plan for ${plan.room}`} title={`Delete ${plan.room}`} onClick={() => removeFloorPlan(index)}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14M10 10v6m4-6v6" />
                      </svg>
                    </button>
                  </div>
                </div>
              )) : <Link to={`/events/${e.id}/floorplan?back=event`} className="fp-preview fp-preview-link" aria-label="Create a floor plan for this event" style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)', fontSize: 14, aspectRatio: 2.2 }}>No floor plan saved yet</Link>}
              {!floorPlans.length && <Link className="link-arrow" to={`/events/${e.id}/floorplan?back=event`}>Create floor plan ↗</Link>}
            </section>)}
          <section className="card" aria-label="Notes">
            <span className="eyebrow" style={{ display: 'block', marginBottom: 10 }}>Notes</span>
            <NotesBox white value={e.notes} onSave={(v) => patchEventWithStatus(e.id, { notes: v })} />
          </section>
        </div>
      </div>
      {confirmDel && (
        <Modal
          title={series.length ? 'Delete from the series?' : 'Delete this event?'}
          lead={series.length
            ? `“${e.name}” repeats ${e.repeat ? repeatEvery(e.repeat) : ''}. Delete only this one, or this one and the ${upcomingInSeries.length} upcoming after it. Past events are never touched. This can’t be undone.`
            : `“${e.name}” and its rundown will be removed from the archive. This can’t be undone.`}
          onClose={() => setConfirmDel(false)}
        >
          <div className="foot">
            <button type="button" className="btn outline" onClick={() => setConfirmDel(false)}>Keep event</button>
            {series.length > 0 && upcomingInSeries.length > 0 && (
              <button type="button" className="btn outline" onClick={deleteUpcomingEvents}>This and all upcoming</button>
            )}
            <button type="button" className="btn primary" onClick={deleteCurrentEvent}>{series.length ? 'Only this event' : 'Delete event'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
