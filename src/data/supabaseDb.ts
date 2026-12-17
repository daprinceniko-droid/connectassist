import { normalizeType, type Contact, type ContactCategory, type EventRec, type GuestRecord, type GuestSurveyEvent, type Rating, type SharedEvent } from '../types'
import type { Db } from './db'
import { supabase, supabaseConfigured } from './supabaseClient'
export { supabaseConfigured }

/* eslint-disable @typescript-eslint/no-explicit-any */
const guestFromRow = (r: any): GuestRecord => ({
  id: r.id, name: r.name, email: r.email, surveyRating: r.survey_rating,
  meaningfulConnection: r.meaningful_connection,
  wouldComeAgain: r.would_come_again ?? null,
  welcomeRating: r.welcome_rating ?? null,
  firstTshEvent: r.first_tsh_event ?? null,
  consentToStore: r.consent_to_store ?? false,
  registeredAt: r.registered_at, surveyedAt: r.surveyed_at,
})
const guestToRow = (eventId: string, guest: GuestRecord) => ({
  id: guest.id, event_id: eventId, name: guest.name, email: guest.email,
  survey_rating: guest.surveyRating, meaningful_connection: guest.meaningfulConnection,
  would_come_again: guest.wouldComeAgain, welcome_rating: guest.welcomeRating,
  first_tsh_event: guest.firstTshEvent, consent_to_store: guest.consentToStore,
  registered_at: guest.registeredAt, surveyed_at: guest.surveyedAt,
})
const eventFromRow = (r: any, guests: GuestRecord[]): EventRec => ({
  id: r.id, name: r.name, date: r.date, time: r.time, endDate: r.end_date ?? null, endTime: r.end_time ?? null, room: r.room, type: normalizeType(r.type),
  expectedGuests: r.expected_guests, signups: r.signup_count ?? null, actualGuests: r.actual_guests, rating: r.rating as Rating | null,
  reflection: r.reflection ?? '', notes: r.notes ?? '', foodBeverage: r.food_beverage ?? '', bookedBy: r.booked_by ?? '', seriesId: r.series_id ?? null, repeat: (r.repeat_rule ?? null) as EventRec['repeat'], coverUrl: r.cover_url, needsFloorPlan: r.needs_floor_plan,
  floorPlan: Array.isArray(r.floor_plan) ? r.floor_plan[0] ?? null : r.floor_plan,
  floorPlans: Array.isArray(r.floor_plans) && r.floor_plans.length ? r.floor_plans : Array.isArray(r.floor_plan) ? r.floor_plan : r.floor_plan ? [r.floor_plan] : [],
  staffCount: r.staff_count, schedule: r.schedule ?? [], todos: r.todos ?? [],
  contactIds: r.contact_ids ?? [], shareToken: r.share_token, guestSurveyToken: r.guest_survey_token ?? null,
  guests, isSample: r.is_sample, createdAt: r.created_at,
})
const eventToRow = (e: EventRec) => ({
  id: e.id, name: e.name, date: e.date, time: e.time, end_date: e.endDate, end_time: e.endTime, room: e.room, type: e.type,
  food_beverage: e.foodBeverage, booked_by: e.bookedBy, series_id: e.seriesId, repeat_rule: e.repeat,
  expected_guests: e.expectedGuests, signup_count: e.signups ?? null, actual_guests: e.actualGuests, rating: e.rating,
  reflection: e.reflection, notes: e.notes, cover_url: e.coverUrl, needs_floor_plan: e.needsFloorPlan,
  floor_plan: e.floorPlans?.[0] ?? e.floorPlan, floor_plans: e.floorPlans ?? (e.floorPlan ? [e.floorPlan] : []), staff_count: e.staffCount, schedule: e.schedule, todos: e.todos,
  contact_ids: e.contactIds, share_token: e.shareToken, guest_survey_token: e.guestSurveyToken, is_sample: e.isSample,
})
const contactFromRow = (r: any): Contact => ({
  id: r.id, name: r.name, category: r.category as ContactCategory, speciality: r.speciality ?? '',
  email: r.email ?? '', phone: r.phone ?? '', website: r.website ?? '', notes: r.notes ?? '', isSample: r.is_sample, createdAt: r.created_at,
})
const contactToRow = (c: Contact) => ({
  id: c.id, name: c.name, category: c.category, speciality: c.speciality, email: c.email,
  phone: c.phone, website: c.website, notes: c.notes, is_sample: c.isSample,
})
const check = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message) }

export const supabaseDb: Db = {
  mode: 'supabase',
  async loadAll() {
    const [ev, co, categories, guestRows] = await Promise.all([
      supabase.from('events').select('*').order('date', { ascending: false }),
      supabase.from('contacts').select('*').order('name'),
      supabase.from('contact_categories').select('name').order('name'),
      supabase.from('event_guests').select('*').order('registered_at'),
    ])
    check(ev); check(co); check(categories); check(guestRows)
    const guestsByEvent = new Map<string, GuestRecord[]>()
    for (const row of guestRows.data ?? []) {
      const eventGuests = guestsByEvent.get(row.event_id) ?? []
      eventGuests.push(guestFromRow(row))
      guestsByEvent.set(row.event_id, eventGuests)
    }
    return {
      events: (ev.data ?? []).map((event) => eventFromRow(event, guestsByEvent.get(event.id) ?? [])),
      contacts: (co.data ?? []).map(contactFromRow),
      contactCategories: (categories.data ?? []).map((category) => category.name),
    }
  },
  async saveContactCategory(name) { check(await supabase.from('contact_categories').insert({ name })) },
  async deleteContactCategory(name) {
    const result = await supabase.from('contact_categories').delete().eq('name', name).select('name')
    check(result)
    if (!result.data?.length) throw new Error('Category is in use or no longer available')
  },
  async saveEvent(e) { check(await supabase.from('events').upsert(eventToRow(e))) },
  async saveGuests(eventId, guests) {
    if (guests.length) check(await supabase.from('event_guests').upsert(guests.map((guest) => guestToRow(eventId, guest)), { onConflict: 'event_id,email', ignoreDuplicates: true }))
  },
  async deleteGuest(eventId, guestId) { check(await supabase.from('event_guests').delete().eq('event_id', eventId).eq('id', guestId)) },
  async deleteEvent(id) { check(await supabase.from('events').delete().eq('id', id)) },
  async saveEvents(list) { if (list.length) check(await supabase.from('events').upsert(list.map(eventToRow))) },
  async deleteEvents(ids) { if (ids.length) check(await supabase.from('events').delete().in('id', ids)) },
  async saveContact(c) { check(await supabase.from('contacts').upsert(contactToRow(c))) },
  async deleteContact(id) { check(await supabase.from('contacts').delete().eq('id', id)) },
  async getShared(token) {
    const { data, error } = await supabase.rpc('get_shared_event', { p_token: token })
    if (error) throw new Error(error.message)
    return (data as SharedEvent | null) ?? null
  },
  async getGuestSurvey(token): Promise<GuestSurveyEvent | null> {
    const { data, error } = await supabase.rpc('get_guest_survey', { p_token: token })
    if (error) throw new Error(error.message)
    return (data as GuestSurveyEvent | null) ?? null
  },
  async submitGuestSurvey(token, email, fullName, rating, meaningfulConnection, wouldComeAgain, welcomeRating, firstTshEvent, consentToStore) {
    const { error } = await supabase.rpc('submit_guest_survey', {
      p_token: token, p_email: email, p_full_name: fullName, p_rating: rating,
      p_meaningful_connection: meaningfulConnection, p_would_come_again: wouldComeAgain,
      p_welcome_rating: welcomeRating, p_first_tsh_event: firstTshEvent,
      p_consent_to_store: consentToStore,
    })
    if (error) throw new Error(error.message)
  },
  async insertMany(events, contacts) {
    check(await supabase.from('contacts').insert(contacts.map(contactToRow)))
    check(await supabase.from('events').insert(events.map(eventToRow)))
  },
  async deleteSample() {
    check(await supabase.from('events').delete().eq('is_sample', true))
    check(await supabase.from('contacts').delete().eq('is_sample', true))
  },
}
