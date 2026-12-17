import { normalizeType, type Contact, type EventRec, type GuestRecord, type GuestSurveyEvent, type SharedEvent } from '../types'
import type { Db } from './db'

const KEY = 'connectassist.v1'
interface Blob { events: EventRec[]; contacts: Contact[]; contactCategories: string[] }
const read = (): Blob => {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) || '') as Blob
    const events = b.events.map((e) => ({ ...e, type: normalizeType(e.type), endDate: e.endDate ?? null, endTime: e.endTime ?? null, signups: e.signups ?? null, foodBeverage: e.foodBeverage ?? '', bookedBy: e.bookedBy ?? '', seriesId: e.seriesId ?? null, repeat: e.repeat ?? null, guestSurveyToken: e.guestSurveyToken ?? null, guests: e.guests ?? [], floorPlans: e.floorPlans?.length ? e.floorPlans : e.floorPlan ? [e.floorPlan] : [], todos: (e.todos ?? []).filter((t) => t.text !== 'Floor plan') }))
    return { ...b, events, contactCategories: b.contactCategories ?? [] }
  } catch { return { events: [], contacts: [], contactCategories: [] } }
}
const write = (b: Blob) => localStorage.setItem(KEY, JSON.stringify(b))
const upsert = <T extends { id: string }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id)
  return i >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]
}

/** Demo mode: everything stays in this browser. Used when no Supabase keys are configured. */
export const localDb: Db = {
  mode: 'local',
  async loadAll() { return read() },
  async saveContactCategory(name) {
    const b = read()
    write({ ...b, contactCategories: [...b.contactCategories, name] })
  },
  async deleteContactCategory(name) {
    const b = read()
    write({ ...b, contactCategories: b.contactCategories.filter((category) => category !== name) })
  },
  async saveEvent(e) { const b = read(); write({ ...b, events: upsert(b.events, e) }) },
  async saveGuests(eventId, guests) {
    const b = read()
    write({ ...b, events: b.events.map((event) => event.id === eventId
      ? { ...event, guests: guests.reduce((list, guest) => upsert(list, guest), event.guests) }
      : event) })
  },
  async deleteGuest(eventId, guestId) {
    const b = read()
    write({ ...b, events: b.events.map((event) => event.id === eventId
      ? { ...event, guests: event.guests.filter((guest) => guest.id !== guestId) }
      : event) })
  },
  async saveEvents(list) { const b = read(); write({ ...b, events: list.reduce((acc, e) => upsert(acc, e), b.events) }) },
  async deleteEvents(ids) { const b = read(); const gone = new Set(ids); write({ ...b, events: b.events.filter((e) => !gone.has(e.id)) }) },
  async deleteEvent(id) { const b = read(); write({ ...b, events: b.events.filter((e) => e.id !== id) }) },
  async saveContact(c) { const b = read(); write({ ...b, contacts: upsert(b.contacts, c) }) },
  async deleteContact(id) {
    const b = read()
    write({
      ...b,
      contacts: b.contacts.filter((c) => c.id !== id),
      events: b.events.map((e) => ({ ...e, contactIds: e.contactIds.filter((x) => x !== id) })),
    })
  },
  async getShared(token): Promise<SharedEvent | null> {
    const b = read()
    const e = b.events.find((x) => x.shareToken && x.shareToken === token)
    if (!e) return null
    return {
      name: e.name, date: e.date, time: e.time, endDate: e.endDate, endTime: e.endTime, bookedBy: e.bookedBy, foodBeverage: e.foodBeverage, room: e.room, type: e.type,
      expectedGuests: e.expectedGuests, notes: e.notes, needsFloorPlan: e.needsFloorPlan, schedule: e.schedule, floorPlan: e.floorPlans?.[0] ?? e.floorPlan, floorPlans: e.floorPlans ?? (e.floorPlan ? [e.floorPlan] : []),
      contacts: b.contacts.filter((c) => e.contactIds.includes(c.id)).map((c) => ({ name: c.name, category: c.category })),
    }
  },
  async getGuestSurvey(token): Promise<GuestSurveyEvent | null> {
    const event = read().events.find((item) => item.guestSurveyToken === token)
    return event ? { name: event.name, date: event.date } : null
  },
  async submitGuestSurvey(token, email, fullName, rating, meaningfulConnection, wouldComeAgain, welcomeRating, firstTshEvent, consentToStore) {
    const b = read()
    const event = b.events.find((item) => item.guestSurveyToken === token)
    if (!event) throw new Error('This survey link is no longer available')
    const normalizedEmail = email.trim().toLocaleLowerCase()
    const existing = event.guests.find((guest) => guest.email.toLocaleLowerCase() === normalizedEmail)
    const now = new Date().toISOString()
    const guest = {
      id: existing?.id ?? crypto.randomUUID(),
      name: fullName.trim(),
      email: normalizedEmail,
      surveyRating: rating,
      meaningfulConnection,
      wouldComeAgain,
      welcomeRating,
      firstTshEvent,
      consentToStore,
      registeredAt: existing?.registeredAt ?? now,
      surveyedAt: now,
    }
    write({ ...b, events: b.events.map((item) => item.id === event.id
      ? { ...item, guests: existing ? item.guests.map((row) => row.id === existing.id ? guest : row) : [...item.guests, guest] }
      : item) })
  },
  async insertMany(events, contacts) { const b = read(); write({ ...b, events: [...b.events, ...events], contacts: [...b.contacts, ...contacts] }) },
  async deleteSample() {
    const b = read()
    const gone = new Set(b.contacts.filter((c) => c.isSample).map((c) => c.id))
    write({
      ...b,
      contacts: b.contacts.filter((c) => !c.isSample),
      events: b.events.filter((e) => !e.isSample).map((e) => ({ ...e, contactIds: e.contactIds.filter((x) => !gone.has(x)) })),
    })
  },
}
