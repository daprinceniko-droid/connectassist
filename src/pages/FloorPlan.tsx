import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent as RPE } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../state/StoreProvider'
import { useToast } from '../state/ToastProvider'
import { Back, Modal } from '../components/ui'
import PlanSvg, { type PlanHandlers } from '../components/PlanSvg'
import { fmtFull, fmtShort, todayISO, uid } from '../lib/dates'
import { ROOM_NAMES, roomLayout } from '../lib/rooms'
import { ARROW_COLORS, KIND_META, PALETTE, WINTERGARDEN_GEOMETRY_VERSION, clampItem, cloneItems, floorPlanName, floorPlansOf, itemName, newItem, normalizeFloorPlanGeometry, snap, statLabel } from '../lib/plan'
import { lastDay } from '../lib/select'
import type { FloorPlan, PlanItem, PlanKind } from '../types'

const INK = '#0a0a0a'
const MAX_ITEMS_PER_KIND = 50

function firstKindOverLimit(items: PlanItem[]) {
  const counts = new Map<PlanKind, number>()
  for (const item of items) {
    const count = (counts.get(item.kind) ?? 0) + 1
    counts.set(item.kind, count)
    if (count > MAX_ITEMS_PER_KIND) return item.kind
  }
  return null
}

function PalIcon({ kind }: { kind: PlanKind }) {
  const s = { fill: '#fff', stroke: INK, strokeWidth: 1.6 }
  return (
    <svg width="46" height="28" viewBox="0 0 46 28" aria-hidden>
      {kind === 'round' && <circle cx="23" cy="14" r="10" {...s} />}
      {kind === 'long' && <rect x="5" y="6" width="36" height="16" rx="5" {...s} />}
      {kind === 'sofa' && <rect x="6" y="8" width="34" height="12" rx="6" fill="#d0d0d0" />}
      {kind === 'stage' && <rect x="6" y="6" width="34" height="16" rx="5" fill={INK} />}
      {kind === 'bar' && <rect x="6" y="10" width="34" height="8" rx="4" fill={INK} />}
      {kind === 'plant' && <><circle cx="23" cy="14" r="9" fill="#d0d0d0" /><circle cx="23" cy="14" r="3.5" fill="#444" /></>}
      {kind === 'dj' && <rect x="13" y="3" width="20" height="22" rx="6" {...s} />}
      {kind === 'door' && <rect x="6" y="12" width="34" height="3" fill={INK} />}
      {kind === 'arrow' && <path d="M5 14h25m-8-7 8 7-8 7" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
      {kind === 'seating' && [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <circle key={`${r}${c}`} cx={12 + c * 7.5} cy={6 + r * 8} r="2.8" {...s} strokeWidth="1.1" />))}
    </svg>
  )
}

export default function FloorPlanPage() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const { events, patchEventWithStatus } = useStore()
  const toast = useToast()
  const e = events.find((x) => x.id === id)
  const eRef = useRef(e); eRef.current = e

  const wintergardenMigrated = useRef(false)
  const [floorPlans, setFloorPlans] = useState<FloorPlan[]>(() => {
    const source = e?.floorPlans?.length ? e.floorPlans : e?.floorPlan ? [e.floorPlan] : [{ room: ROOM_NAMES.includes(e?.room ?? '') ? e!.room : ROOM_NAMES[0], items: [] }]
    return source.map((p, index) => {
      const normalized = normalizeFloorPlanGeometry(p)
      if (normalized !== p) wintergardenMigrated.current = true
      return { ...normalized, name: floorPlanName(normalized, index), items: normalized.items }
    })
  })
  const floorPlansRef = useRef(floorPlans); floorPlansRef.current = floorPlans
  const [planIndex, setPlanIndex] = useState(() => {
    const requestedIndex = Number(sp.get('plan') ?? 0)
    return Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < floorPlans.length ? requestedIndex : 0
  })
  const planIndexRef = useRef(planIndex); planIndexRef.current = planIndex
  const [plan, setPlan] = useState<FloorPlan>(() => floorPlans[planIndex])
  const planRef = useRef(plan); planRef.current = plan
  const [past, setPast] = useState<FloorPlan[]>([])
  const [future, setFuture] = useState<FloorPlan[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [arrowColorOpen, setArrowColorOpen] = useState(false)
  const [saved, setSaved] = useState<'idle' | 'dirty' | 'saved'>(() => wintergardenMigrated.current ? 'dirty' : 'idle')
  const [modal, setModal] = useState<'reuse' | 'custom' | null>(null)
  const [reuseQuery, setReuseQuery] = useState('')
  const dirty = useRef(wintergardenMigrated.current)
  const svgEl = useRef<SVGSVGElement>(null)
  const fpScrollRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null)
  const rotationDrag = useRef<{ id: string; lastAngle: number; moved: boolean } | null>(null)
  const arrowDrag = useRef<{ id: string; endpoint: 'start' | 'end'; fixedX: number; fixedY: number; offsetX: number; offsetY: number; moved: boolean } | null>(null)
  const room = roomLayout(plan.room)

  /** Writes the plan to the event. Only does something if there are changes, unless `force` is set (the Save button). */
  const flush = async (force = false) => {
    const cur = eRef.current
    if (!cur || (!dirty.current && !force)) return false
    dirty.current = false
    const p = planRef.current
    const activeIndex = planIndexRef.current
    const updated = floorPlansRef.current.map((item, index) => index === activeIndex ? p : item)
    floorPlansRef.current = updated
    setFloorPlans(updated)
    const success = await patchEventWithStatus(cur.id, { floorPlan: updated[0] ?? null, floorPlans: updated, needsFloorPlan: true })
    dirty.current = !success
    setSaved(success ? 'saved' : 'dirty')
    return success
  }
  // Nothing is saved behind your back while you work: the status below the title says what's what.
  useEffect(() => { if (dirty.current) setSaved('dirty') }, [plan])
  // Safety net: leaving the page (Back, a link, closing the tab) with unsaved changes saves them instead of losing them.
  useEffect(() => () => { if (dirty.current) void flush() /* eslint-disable-next-line */ }, [])
  useEffect(() => {
    if (saved !== 'dirty') return
    const warn = (ev: BeforeUnloadEvent) => { ev.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saved])
  const hasSavedPlans = !!e?.floorPlans?.length || !!e?.floorPlan
  const status = saved === 'dirty' ? 'Unsaved changes' : saved === 'saved' || hasSavedPlans ? '✓ Saved' : 'Not saved yet'

  const push = () => { setPast((p) => [...p.slice(-99), planRef.current]); setFuture([]) }
  const updatePlan = (next: FloorPlan) => {
    planRef.current = next
    setPlan(next)
    const updated = floorPlansRef.current.map((item, index) => index === planIndex ? next : item)
    floorPlansRef.current = updated
    setFloorPlans(updated)
  }
  const commit = (next: FloorPlan) => { push(); updatePlan(next); dirty.current = true }
  const edited = (items: PlanItem[]): FloorPlan => ({ ...plan, items })
  const undo = () => { if (!past.length) return; setFuture([plan, ...future]); updatePlan(past[past.length - 1]); setPast(past.slice(0, -1)); dirty.current = true; setSel(null) }
  const redo = () => { if (!future.length) return; setPast([...past, plan]); updatePlan(future[0]); setFuture(future.slice(1)); dirty.current = true; setSel(null) }
  const switchPlan = (index: number) => {
    if (index === planIndex || !floorPlansRef.current[index]) return
    planIndexRef.current = index
    setPlanIndex(index)
    planRef.current = floorPlansRef.current[index]
    setPlan(floorPlansRef.current[index])
    setPast([]); setFuture([]); setSel(null)
  }
  const addRoomPlan = () => {
    let number = 1
    const names = new Set(floorPlansRef.current.map((item, index) => floorPlanName(item, index)))
    while (names.has(`Room ${number}`)) number++
    const usedRoomTypes = new Set(floorPlansRef.current.map((item) => item.room))
    const room = ROOM_NAMES.find((name) => !usedRoomTypes.has(name))
    if (!room) return
    const newPlan: FloorPlan = {
      room, name: `Room ${number}`, items: [],
      ...(room === 'Wintergarden' ? { geometryVersion: WINTERGARDEN_GEOMETRY_VERSION } : {}),
    }
    const updated = [...floorPlansRef.current, newPlan]
    floorPlansRef.current = updated
    planIndexRef.current = updated.length - 1
    planRef.current = newPlan
    setFloorPlans(updated); setPlanIndex(updated.length - 1); setPlan(newPlan)
    setPast([]); setFuture([]); setSel(null); dirty.current = true; setSaved('dirty')
  }
  const removeRoomPlan = () => {
    if (floorPlansRef.current.length <= 1) return
    const updated = floorPlansRef.current.filter((_, index) => index !== planIndex)
    const nextIndex = Math.min(planIndex, updated.length - 1)
    floorPlansRef.current = updated
    planIndexRef.current = nextIndex
    planRef.current = updated[nextIndex]
    setFloorPlans(updated); setPlanIndex(nextIndex); setPlan(updated[nextIndex])
    setPast([]); setFuture([]); setSel(null); dirty.current = true; setSaved('dirty')
  }

  const selected = plan.items.find((i) => i.id === sel) ?? null
  const selectedArrowColor = ARROW_COLORS.find((color) => color.value === selected?.color) ?? ARROW_COLORS[0]
  const patchItem = (patch: Partial<PlanItem>) => selected && commit(edited(plan.items.map((i) => (i.id === selected.id ? { ...i, ...patch } : i))))
  const add = (kind: PlanKind, x?: number, y?: number, o: Partial<PlanItem> = {}) => {
    if (plan.items.filter((item) => item.kind === kind).length >= MAX_ITEMS_PER_KIND) {
      toast(`Maximum of ${MAX_ITEMS_PER_KIND} ${KIND_META[kind].name.toLowerCase()} items per room reached`)
      return false
    }
    const n = plan.items.length % 6
    const px = x === undefined ? snap(room.w / 2) + n * 20 : x
    const py = y === undefined ? snap(room.h / 2) + n * 20 : y
    const it = newItem(kind, px, py, o)
    commit(edited([...plan.items, clampItem(it, room)])); setSel(it.id)
    return true
  }
  const remove = () => {
    if (!selected) return
    const index = plan.items.findIndex((item) => item.id === selected.id)
    const items = plan.items.filter((item) => item.id !== selected.id)
    const next = items[Math.max(0, index - 1)] ?? null
    const pageScroll = { left: window.scrollX, top: window.scrollY }
    const canvasScroll = { left: fpScrollRef.current?.scrollLeft ?? 0, top: fpScrollRef.current?.scrollTop ?? 0 }
    commit(edited(items))
    setSel(next?.id ?? null)
    requestAnimationFrame(() => {
      if (next) {
        const elements = svgEl.current?.querySelectorAll<SVGGElement>('[data-item-id]')
        Array.from(elements ?? []).find((element) => element.dataset.itemId === next.id)?.focus({ preventScroll: true })
      }
      if (fpScrollRef.current) {
        fpScrollRef.current.scrollLeft = canvasScroll.left
        fpScrollRef.current.scrollTop = canvasScroll.top
      }
      window.scrollTo(pageScroll.left, pageScroll.top)
    })
  }
  const duplicate = () => {
    if (!selected) return
    if (plan.items.filter((item) => item.kind === selected.kind).length >= MAX_ITEMS_PER_KIND) {
      toast(`Maximum of ${MAX_ITEMS_PER_KIND} ${KIND_META[selected.kind].name.toLowerCase()} items per room reached`)
      return
    }
    const c = { ...selected, id: uid(), x: selected.x + 40, y: selected.y + 40 }
    commit(edited([...plan.items, clampItem(c, room)])); setSel(c.id)
  }
  const importPreviousPlan = (source: FloorPlan) => {
    const exceededKind = firstKindOverLimit(source.items)
    if (exceededKind) {
      toast(`This floor plan exceeds the limit of ${MAX_ITEMS_PER_KIND} ${KIND_META[exceededKind].name.toLowerCase()} items per room`)
      return
    }
    if (floorPlansRef.current.some((item, index) => index !== planIndex && item.room === source.room)) {
      toast(`${source.room} is already assigned to another room in this event`)
      return
    }
    const normalized = normalizeFloorPlanGeometry(source)
    commit({ ...plan, room: normalized.room, items: cloneItems(normalized.items), geometryVersion: normalized.geometryVersion })
    setSel(null)
    setModal(null)
  }
  const changeRoom = (r: string) => {
    if (r === plan.room || floorPlansRef.current.some((item, index) => index !== planIndex && item.room === r)) return
    commit({ ...plan, room: r, items: [], geometryVersion: r === 'Wintergarden' ? WINTERGARDEN_GEOMETRY_VERSION : undefined })
  }

  const toSvg = (ev: { clientX: number; clientY: number }) => {
    const svg = svgEl.current!, pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse()); return { x: p.x, y: p.y }
  }
  const handlers: PlanHandlers = {
    down: (ev, it) => { ev.stopPropagation(); setSel(it.id); const p = toSvg(ev); drag.current = { id: it.id, dx: it.x - p.x, dy: it.y - p.y, moved: false }; ev.currentTarget.setPointerCapture(ev.pointerId) },
    move: (ev: RPE<SVGGElement>, it) => {
      const d = drag.current; if (!d || d.id !== it.id) return
      const p = toSvg(ev), nx = p.x + d.dx, ny = p.y + d.dy
      const cur = planRef.current.items.find((i) => i.id === it.id)!
      if (nx === cur.x && ny === cur.y) return
      if (!d.moved) { push(); d.moved = true }
      dirty.current = true
      updatePlan({ ...planRef.current, items: planRef.current.items.map((i) => (i.id === it.id ? clampItem({ ...i, x: nx, y: ny }, room) : i)) })
    },
    up: () => { drag.current = null },
    arrowDown: (ev, it, endpoint) => {
      ev.stopPropagation()
      setSel(it.id)
      const direction = (it.rot * Math.PI) / 180
      const draggedSign = endpoint === 'start' ? -1 : 1
      const fixedSign = endpoint === 'start' ? 1 : -1
      const scale = room.itemVisualScale ?? 1
      const pointer = toSvg(ev)
      const draggedX = it.x + Math.cos(direction) * it.w / 2 * draggedSign * scale
      const draggedY = it.y + Math.sin(direction) * it.w / 2 * draggedSign * scale
      arrowDrag.current = {
        id: it.id,
        endpoint,
        fixedX: it.x + Math.cos(direction) * it.w / 2 * fixedSign * scale,
        fixedY: it.y + Math.sin(direction) * it.w / 2 * fixedSign * scale,
        offsetX: pointer.x - draggedX,
        offsetY: pointer.y - draggedY,
        moved: false,
      }
      ev.currentTarget.setPointerCapture(ev.pointerId)
    },
    arrowMove: (ev, it) => {
      const state = arrowDrag.current
      if (!state || state.id !== it.id) return
      const pointer = toSvg(ev)
      const target = {
        x: Math.max(0, Math.min(room.w, pointer.x - state.offsetX)),
        y: Math.max(0, Math.min(room.h, pointer.y - state.offsetY)),
      }
      const start = state.endpoint === 'start' ? target : { x: state.fixedX, y: state.fixedY }
      const end = state.endpoint === 'end' ? target : { x: state.fixedX, y: state.fixedY }
      const dx = end.x - start.x, dy = end.y - start.y
      const angle = Math.atan2(dy, dx)
      const scale = room.itemVisualScale ?? 1
      const width = Math.max(48, Math.hypot(dx, dy) / scale)
      const halfDisplayedWidth = width * scale / 2
      const centerX = state.endpoint === 'end'
        ? state.fixedX + Math.cos(angle) * halfDisplayedWidth
        : state.fixedX - Math.cos(angle) * halfDisplayedWidth
      const centerY = state.endpoint === 'end'
        ? state.fixedY + Math.sin(angle) * halfDisplayedWidth
        : state.fixedY - Math.sin(angle) * halfDisplayedWidth
      const current = planRef.current.items.find((item) => item.id === it.id)
      if (!current) return
      const next = { ...current, x: centerX, y: centerY, w: width, rot: angle * 180 / Math.PI }
      if (next.x === current.x && next.y === current.y && next.w === current.w && next.rot === current.rot) return
      if (!state.moved) { push(); state.moved = true }
      dirty.current = true
      updatePlan({ ...planRef.current, items: planRef.current.items.map((item) => item.id === it.id ? next : item) })
    },
    arrowUp: () => { arrowDrag.current = null },
    rotateDown: (ev, it) => {
      ev.stopPropagation()
      setSel(it.id)
      const p = toSvg(ev)
      rotationDrag.current = { id: it.id, lastAngle: Math.atan2(p.y - it.y, p.x - it.x) * 180 / Math.PI, moved: false }
      ev.currentTarget.setPointerCapture(ev.pointerId)
    },
    rotateMove: (ev, it) => {
      const rotation = rotationDrag.current
      if (!rotation || rotation.id !== it.id) return
      const p = toSvg(ev)
      const angle = Math.atan2(p.y - it.y, p.x - it.x) * 180 / Math.PI
      let delta = angle - rotation.lastAngle
      if (delta > 180) delta -= 360
      if (delta < -180) delta += 360
      rotation.lastAngle = angle
      const current = planRef.current.items.find((item) => item.id === it.id)
      if (!current) return
      const rot = Math.round(current.rot + delta)
      if (rot === current.rot) return
      if (!rotation.moved) { push(); rotation.moved = true }
      dirty.current = true
      updatePlan({ ...planRef.current, items: planRef.current.items.map((item) => item.id === it.id ? { ...item, rot } : item) })
    },
    rotateUp: () => { rotationDrag.current = null },
    focus: (it) => setSel(it.id),
  }
  const onKey = (ev: KeyboardEvent) => {
    const t = ev.target as HTMLElement
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
    const mod = ev.ctrlKey || ev.metaKey
    if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return }
    if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return }
    if (!selected) return
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); remove(); return }
    const step = ev.shiftKey ? 50 : 10
    const dir: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (dir[ev.key]) { ev.preventDefault(); const [dx, dy] = dir[ev.key]; patchItem(clampItem({ ...selected, x: selected.x + dx, y: selected.y + dy }, room)) }
  }
  const onDrop = (ev: DragEvent) => {
    ev.preventDefault(); const k = ev.dataTransfer.getData('text/plain') as PlanKind
    if (!(k in KIND_META)) return
    const p = toSvg(ev); add(k, p.x, p.y)
  }

  const today = todayISO()
  const previousPlans = useMemo(() => events
    .filter((event) => event.id !== id && lastDay(event) < today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((event) => ({ event, plans: floorPlansOf(event).filter((plan) => ROOM_NAMES.includes(plan.room)) }))
    .filter(({ plans }) => plans.length > 0), [events, id, today])
  const matchingPreviousPlans = useMemo(() => {
    const term = reuseQuery.trim().toLowerCase()
    return previousPlans.filter(({ event, plans }) => !term || [
      event.name, event.type, event.room,
      ...plans.map((item, index) => `${floorPlanName(item, index)} ${item.room}`),
    ].some((value) => value.toLowerCase().includes(term)))
  }, [previousPlans, reuseQuery])
  const availableRoomNames = ROOM_NAMES.filter((name) => !floorPlans.some((item) => item.room === name))

  const back = sp.get('back')
  const backTo = !e ? '/gallery' : back === 'rundown' ? `/events/${e.id}/rundown` : back === 'home' ? '/' : `/events/${e.id}`
  const backLabel = back === 'rundown' ? 'Rundown - BEO' : back === 'home' ? 'Home' : 'Event'
  if (!e) return <div className="page"><div className="topbar"><Back to="/" label="Home" /><Back to="/gallery" label="Gallery" /></div><p className="subtitle" style={{ marginTop: 24 }}>That event no longer exists.</p></div>
  const isSeating = selected?.kind === 'seating'
  const hasSeats = selected && (selected.kind === 'round' || selected.kind === 'long' || selected.kind === 'sofa')
  const resizable = selected && !['round', 'plant', 'seating', 'door'].includes(selected.kind) || selected?.kind === 'door'

  return (
    <div className="page" onKeyDown={onKey}>
      <div className="topbar">
        {backTo !== '/' && <Back to="/" label="Home" />}
        <Back to={backTo} label={backLabel} state={backLabel === 'Event' ? { skipEventBack: true } : undefined} />
      </div>
      <div className="head" style={{ marginTop: 6 }}>
        <div><h1 className="title" style={{ marginBottom: 8 }}>Floor plan</h1><p className="subtitle">{e.name} · {fmtShort(e.date)} · {floorPlanName(plan, planIndex)} · {plan.room}</p></div>
        <div className="actions">
          <span className={`pill ${saved === 'dirty' ? 'dark' : ''}`} style={{ alignSelf: 'center' }} aria-live="polite">{status}</span>
          <button className="btn primary" disabled={saved === 'saved' || (saved === 'idle' && hasSavedPlans)} onClick={() => void flush(true)}>Save</button>
          <button className="btn" onClick={() => { setReuseQuery(''); setModal('reuse') }}>Reuse previous floor plan</button>
        </div>
      </div>

      <div className="fp-grid">
        <aside className="card" aria-label="Elements" style={{ padding: 22 }}>
          <span className="eyebrow">Elements</span>
          <div className="pal-grid">
            {[...PALETTE, 'seating' as PlanKind].map((k) => (
              <button key={k} className="pal" draggable onDragStart={(ev) => ev.dataTransfer.setData('text/plain', k)} onClick={() => add(k)}>
                <PalIcon kind={k} />{k === 'seating' ? 'Seating' : KIND_META[k].name}</button>))}
          </div>
          <button className="dashed" style={{ marginTop: 14 }} onClick={() => setModal('custom')}>+ Custom element</button>
        </aside>

        <section className="canvas-card" aria-label="Canvas">
          <div className="canvas-bar">
            <div className="room-selector-group">
              <select className="select" style={{ width: 'auto', borderRadius: 20, padding: '10px 40px 10px 18px', fontWeight: 500 }} aria-label="Floor plan room" value={planIndex} onChange={(ev) => switchPlan(Number(ev.target.value))}>
                {floorPlans.map((item, index) => <option key={`${item.name}-${index}`} value={index}>{floorPlanName(item, index)}</option>)}</select>
              <button className="btn sm" disabled={availableRoomNames.length === 0} onClick={addRoomPlan}>+ Add room</button>
            </div>
            <select className="select" style={{ width: 'auto', borderRadius: 20, padding: '10px 40px 10px 18px', fontWeight: 500 }} aria-label="Room layout" value={plan.room} onChange={(ev) => changeRoom(ev.target.value)}>
              {ROOM_NAMES.map((r) => <option key={r} value={r} disabled={r !== plan.room && floorPlans.some((item, index) => index !== planIndex && item.room === r)}>{r}</option>)}
              {!ROOM_NAMES.includes(plan.room) && <option value={plan.room} disabled>{plan.room} (archived)</option>}</select>
            {floorPlans.length > 1 && <button className="btn sm" onClick={removeRoomPlan}>Remove room</button>}
          </div>
          <div ref={fpScrollRef} className="fp-scroll" onDragOver={(ev) => ev.preventDefault()} onDrop={onDrop}>
            <PlanSvg plan={plan} selected={sel} handlers={handlers} svgRef={svgEl} onBackground={() => setSel(null)} />
          </div>
          <div className="canvas-foot">
            <span className="saved">Room outlines are approximate · {status}</span>
            <span className="history-controls"><button aria-label="Undo" disabled={!past.length} onClick={undo}>↶</button><button aria-label="Redo" disabled={!future.length} onClick={redo}>↷</button></span>
          </div>
        </section>

        <div className="stack">
          <section className="card" aria-label="Selected element" style={{ padding: 24 }}>
            <span className="eyebrow">Selected</span>
            {!selected ? <p className="empty-note" style={{ marginTop: 10 }}>Click an element on the plan. Arrow keys nudge it, Delete removes it.</p> : (
              <>
                <h3 style={{ margin: '6px 0 14px', fontSize: 22, letterSpacing: '-0.01em' }}>{isSeating ? 'Seating block' : itemName(selected, plan.items)}</h3>
                <div className="grid-2" style={{ gap: 12 }}>
                  {hasSeats && <div className="field"><label htmlFor="se">Seats</label><input id="se" className="input" type="number" min={0} value={selected.seats ?? 0} onChange={(ev) => patchItem({ seats: Math.max(0, Number(ev.target.value) || 0) })} /></div>}
                  {isSeating && <div className="field"><label htmlFor="ro">Rows</label><input id="ro" className="input" type="number" min={1} max={30} value={selected.rows ?? 1} onChange={(ev) => { const r = Math.min(30, Math.max(1, Number(ev.target.value) || 1)); patchItem({ rows: r, h: r * 50 }) }} /></div>}
                  {isSeating && <div className="field"><label htmlFor="co">Per row</label><input id="co" className="input" type="number" min={1} max={30} value={selected.cols ?? 1} onChange={(ev) => { const c = Math.min(30, Math.max(1, Number(ev.target.value) || 1)); patchItem({ cols: c, w: c * 50 }) }} /></div>}
                  <div className="field"><label htmlFor="rt">Rotation</label><input id="rt" className="input" type="number" step={15} value={selected.rot} onChange={(ev) => patchItem({ rot: ((Number(ev.target.value) || 0) % 360 + 360) % 360 })} /></div>
                  {resizable && <div className="field"><label htmlFor="wd">Width (m)</label><input id="wd" className="input" type="number" min={0.1} step={0.1} value={+(selected.w / 100).toFixed(2)} onChange={(ev) => patchItem({ w: Math.max(10, Math.round((Number(ev.target.value) || 0.1) * 100)) })} /></div>}
                  {resizable && !['door', 'arrow'].includes(selected.kind) && <div className="field"><label htmlFor="ln">Length (m)</label><input id="ln" className="input" type="number" min={0.1} step={0.1} value={+(selected.h / 100).toFixed(2)} onChange={(ev) => patchItem({ h: Math.max(10, Math.round((Number(ev.target.value) || 0.1) * 100)) })} /></div>}
                </div>
                {selected.kind === 'arrow' && <div className="field" style={{ marginTop: 12 }}>
                  <span className="label" id="arrow-color-label">Arrow color</span>
                  <div className="arrow-color-picker" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setArrowColorOpen(false) }}>
                    <button type="button" className="arrow-color-trigger" aria-labelledby="arrow-color-label" aria-haspopup="true" aria-expanded={arrowColorOpen} onClick={() => setArrowColorOpen(!arrowColorOpen)}>
                      <span className="arrow-color-current" style={{ backgroundColor: selectedArrowColor.value }} />
                      <svg className="arrow-color-chevron" viewBox="0 0 16 16" aria-hidden><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>
                    {arrowColorOpen && <div className="arrow-color-menu" role="group" aria-label="Arrow colors">
                      {ARROW_COLORS.map((color) => <button key={color.value} type="button" className="arrow-color-option" title={color.name} aria-label={color.name} aria-pressed={color.value === selectedArrowColor.value} onClick={() => { patchItem({ color: color.value }); setArrowColorOpen(false) }}>
                        <span style={{ backgroundColor: color.value }} />
                      </button>)}
                    </div>}
                  </div>
                </div>}
                {!['round', 'plant', 'door', 'seating'].includes(selected.kind) && <div className="field" style={{ marginTop: 12 }}><label htmlFor="lb">Label</label><input id="lb" className="input" value={selected.label ?? KIND_META[selected.kind].label ?? ''} onChange={(ev) => patchItem({ label: ev.target.value })} /></div>}
                <div style={{ display: 'flex', gap: 10, marginTop: 16 }}><button className="btn white" onClick={duplicate}>Duplicate</button><button className="btn outline" onClick={remove}>Delete</button></div>
              </>)}
          </section>
        </div>
      </div>

      {modal === 'reuse' && <Modal title="Reuse a previous floor plan" lead="Choose a completed event and a room layout to copy into this floor plan." className="reuse-floorplan-modal" onClose={() => setModal(null)}>
        <div className="field reuse-floorplan-search">
          <label htmlFor="reuse-floorplan-search">Search previous events</label>
          <input id="reuse-floorplan-search" className="input" value={reuseQuery} onChange={(ev) => setReuseQuery(ev.target.value)} placeholder="Search by event, room or layout…" />
        </div>
        {matchingPreviousPlans.length > 0 ? <div className="reuse-floorplan-events">
          {matchingPreviousPlans.map(({ event, plans }) => (
            <section className="reuse-floorplan-event" key={event.id}>
              <div className="reuse-floorplan-event-head">
                <h3>{event.name}</h3>
                <small>{fmtFull(event.date)} · {event.type}</small>
              </div>
              <div className="reuse-floorplan-options">
                {plans.map((source, index) => {
                  const roomInUse = floorPlans.some((item, itemIndex) => itemIndex !== planIndex && item.room === source.room)
                  return <button type="button" className="reuse-floorplan-option" key={`${event.id}-${index}`} disabled={roomInUse} title={roomInUse ? `${source.room} is already assigned to another room` : undefined} onClick={() => importPreviousPlan(source)}>
                    <span><b>{floorPlanName(source, index)}</b><small>{source.room} · {statLabel(source.items).split(' · ')[0]}</small></span>
                    <b>{roomInUse ? 'Room in use' : 'Import'}</b>
                  </button>
                })}
              </div>
            </section>
          ))}
        </div> : <p className="empty-note reuse-floorplan-empty">{previousPlans.length ? 'No previous floor plans match your search.' : 'No completed events have a floor plan yet.'}</p>}
      </Modal>}
      {modal === 'custom' && <CustomEl onClose={() => setModal(null)} onAdd={(label, w, h) => { if (add('custom', undefined, undefined, { label, w, h })) setModal(null) }} />}
    </div>
  )
}

function CustomEl({ onAdd, onClose }: { onAdd: (l: string, w: number, h: number) => void; onClose: () => void }) {
  const [l, setL] = useState(''), [w, setW] = useState('2'), [h, setH] = useState('1')
  const ok = l.trim() && Number(w) > 0 && Number(h) > 0
  return (
    <Modal className="custom-element-form" title="Custom element" lead="Anything that isn’t in the palette: a photo wall, a buffet, a projector screen." onClose={onClose}>
      <div className="field"><label htmlFor="cl">Name</label><input id="cl" className="input" value={l} onChange={(ev) => setL(ev.target.value)} placeholder="e.g. Photo wall" /></div>
      <div className="grid-2"><div className="field"><label htmlFor="cw">Width (m)</label><input id="cw" className="input" type="number" min={0.1} step={0.1} value={w} onChange={(ev) => setW(ev.target.value)} /></div>
        <div className="field"><label htmlFor="ch">Length (m)</label><input id="ch" className="input" type="number" min={0.1} step={0.1} value={h} onChange={(ev) => setH(ev.target.value)} /></div></div>
      <div className="foot"><button className="btn outline" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={() => onAdd(l.trim(), Math.round(Number(w) * 100), Math.round(Number(h) * 100))}>Add element</button></div>
    </Modal>
  )
}
