import { Link, useParams } from 'react-router-dom'
import { useStore } from '../state/StoreProvider'
import { Back } from '../components/ui'
import NotesBox from '../components/NotesBox'
import PlanSvg from '../components/PlanSvg'
import { floorPlanName, floorPlansOf, statLabel } from '../lib/plan'
import { isUpcoming, needsUpdate, pct, peopleOf, whenFull, whenShort } from '../lib/select'
import { repeatEvery } from '../lib/recurrence'
import { fmtFull, todayISO } from '../lib/dates'

export default function EventPage() {
  const { id } = useParams()
  const { events, contacts, patchEvent } = useStore()
  const e = events.find((x) => x.id === id)
  if (!e) return <div className="page"><div className="topbar"><Back to="/" label="Home" /><Back to="/gallery" label="Gallery" /></div><p className="subtitle" style={{ marginTop: 24 }}>That event no longer exists.</p></div>

  const series = e.seriesId && e.repeat ? events.filter((x) => x.seriesId === e.seriesId).sort((a, b) => a.date.localeCompare(b.date)) : []
  const people = peopleOf(e, contacts)
  const floorPlans = floorPlansOf(e)
  const rooms = floorPlans.length ? floorPlans.map(floorPlanName) : [e.room].filter(Boolean)
  const djs = people.filter((p) => p.category === 'DJ')
  const vendors = people.filter((p) => p.category !== 'DJ')
  const logged = e.actualGuests != null
  const share = logged ? pct(e.actualGuests!, e.expectedGuests) : null
  const upcoming = isUpcoming(e)
  const chips = (list: typeof people) => list.length ? list.map((p) => <span key={p.id}>{p.name}</span>) : <span style={{ fontWeight: 400, color: 'var(--muted)' }}>None</span>
  const removeFloorPlan = (index: number) => {
    const remaining = floorPlans.filter((_, planIndex) => planIndex !== index)
    void patchEvent(e.id, { floorPlan: remaining[0] ?? null, floorPlans: remaining, needsFloorPlan: true })
  }

  return (
    <div className="page">
      <div className="topbar"><Back to="/" label="Home" /><Back to="/gallery" label="Gallery" /></div>
      <div className="head" style={{ marginTop: 6 }}>
        <div>
          <h1 className="title" style={{ marginBottom: 8 }}>{e.name}</h1>
          <p className="subtitle">{whenShort(e)} · {rooms.join(', ')} · {e.type}</p>
        </div>
        <div className="actions">
          <Link className="btn" to={`/events/${e.id}/edit`}>Edit</Link>
          <Link className="btn primary" to={`/events/new?from=${e.id}`}>Reuse this event</Link>
        </div>
      </div>

      <div className="event-grid">
        {upcoming ? (
          <section className="card dark" aria-label="To Do List">
            <div className="card-head"><span className="eyebrow">To Do</span>{e.todos.length > 0 && <span className="pill">{e.todos.filter((todo) => todo.done).length}/{e.todos.length} done</span>}</div>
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
          </section>
        ) : (
        <section className="card dark" aria-label="Attendance" style={{ minHeight: 520, display: 'flex', flexDirection: 'column' }}>
          <div className="card-head"><span className="eyebrow">Attendance</span>
            {logged ? <span className="pill">Logged</span> : needsUpdate(e) ? <span className="pill">Needs update</span> : <span className="pill">{upcoming ? 'Upcoming' : 'Today'}</span>}</div>
          {logged ? <div className="big-num">{e.actualGuests}</div> : <div className="big-dash" aria-hidden />}
          <p className="muted" style={{ margin: '0 0 16px', fontSize: 18 }}>
            {logged ? `${share != null ? `${share}% showed up · ` : ''}${e.expectedGuests ?? '—'} expected` : `Actual guests not logged yet · ${e.expectedGuests ?? '—'} expected`}
          </p>
          <div className="bar" role="progressbar" aria-valuenow={Math.min(100, share ?? 0)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, share ?? 0)}%` }} /></div>
          <hr className="rule" />
          <span className="eyebrow" style={{ color: 'var(--main-foreground)', opacity: .78 }}>Post-event update</span>
          {logged ? (
            <>
              <p>{e.rating ? <b style={{ color: '#fff' }}>{e.rating}. </b> : null}{e.reflection || 'No reflection added.'}</p>
              <div style={{ marginTop: 'auto' }}><Link className="btn white" to={`/events/${e.id}/update`}>Edit update</Link></div>
            </>
          ) : (
            <>
              <p>{upcoming ? 'After the event, add the real guest count and a short reflection so the archive stays accurate.' : 'Add the real guest count and a short reflection so the archive stays accurate.'}</p>
              {!upcoming && <div style={{ marginTop: 'auto' }}><Link className="btn white" to={`/events/${e.id}/update`}>Log actual guests</Link></div>}
            </>
          )}
        </section>
        )}

        <div className="stack">
          <section className="card" aria-label="Rundown - BEO">
            <div className="card-head"><span className="eyebrow">Rundown - BEO</span></div>
            <div className="mini-rundown">{e.schedule.length === 0 ? <span style={{ color: 'var(--muted)' }}>No timeline yet</span> : e.schedule.slice(0, 4).map((s) => <div key={s.id}><b>{s.time}</b>{s.title}</div>)}</div>
            <Link className="link-arrow" style={{ marginTop: 14 }} to={`/events/${e.id}/rundown`}>Open rundown ↗</Link>
          </section>

          <section className="card" aria-label="Key details">
            <div className="card-head"><span className="eyebrow">Key details</span></div>
            <div className="kv"><span>Date &amp; time</span><span>{whenFull(e)}</span></div>
            <div className="kv"><span>Booked by</span><span>{e.bookedBy || '—'}</span></div>
            {series.length > 0 && e.repeat && (
              <div className="kv"><span>Repeats</span>
                <span style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <span>{repeatEvery(e.repeat)} · {series.filter((x) => x.date >= todayISO()).length} upcoming, until {fmtFull(series[series.length - 1].date)}</span>
                </span></div>)}
            <div className="kv"><span>Rooms</span><span>{rooms.join(', ')}</span></div>
            <div className="kv"><span>Type</span><span>{e.type}</span></div>
            <div className="kv"><span>DJ</span><span>{chips(djs)}</span></div>
            <div className="kv"><span>Vendors</span><span>{chips(vendors)}</span></div>
            <div className="kv"><span>Staff on shift</span><span>{e.staffCount ?? '—'}</span></div>
          </section>
        </div>

        <div className="stack">
          {(e.needsFloorPlan || floorPlans.length > 0) && (
            <section className="card" aria-label="Floor plans">
              <div className="card-head"><span className="eyebrow">Floor plans</span><span className="pill">{floorPlans.length} room{floorPlans.length === 1 ? '' : 's'}</span></div>
              {floorPlans.length ? floorPlans.map((plan, index) => (
                <div key={floorPlanName(plan, index)} style={{ marginBottom: 18 }}>
                  <Link to={`/events/${e.id}/floorplan?back=event`} className="fp-box" style={{ display: 'block' }}><PlanSvg plan={plan} /></Link>
                  <div className="room-plan-actions" style={{ marginTop: 10 }}>
                    <b>{floorPlanName(plan, index)} · {plan.room} · {plan.basedOn ?? 'Custom layout'} · {statLabel(plan.items).split(' · ')[0]}</b>
                    <div className="room-plan-buttons">
                      <Link className="link-arrow" to={`/events/${e.id}/floorplan?back=event`}>Open ↗</Link>
                      <button type="button" className="icon-button" aria-label={`Delete floor plan for ${floorPlanName(plan, index)}`} title={`Delete ${floorPlanName(plan, index)}`} onClick={() => removeFloorPlan(index)}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14M10 10v6m4-6v6" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              )) : <Link to={`/events/${e.id}/floorplan?back=event`} className="fp-preview fp-preview-link" aria-label="Create a floor plan for this event" style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)', fontSize: 14, aspectRatio: 2.2 }}>No floor plan saved yet</Link>}
              <Link className="link-arrow" to={`/events/${e.id}/floorplan?back=event`}>{floorPlans.length ? 'Manage rooms' : 'Create floor plan'} ↗</Link>
            </section>)}
          <section className="card" aria-label="Notes">
            <span className="eyebrow" style={{ display: 'block', marginBottom: 10 }}>Notes</span>
            <NotesBox white value={e.notes} onSave={(v) => patchEvent(e.id, { notes: v })} />
          </section>
        </div>
      </div>
    </div>
  )
}
