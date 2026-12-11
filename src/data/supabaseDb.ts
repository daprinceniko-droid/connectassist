import { normalizeType, type Contact, type ContactCategory, type EventRec, type Rating, type SharedEvent } from '../types'
import type { Db } from './db'
import { supabase, supabaseConfigured } from './supabaseClient'
export { supabaseConfigured }

/* eslint-disable @typescript-eslint/no-explicit-any */
const eventFromRow = (r: any): EventRec => ({
  id: r.id, name: r.name, date: r.date, time: r.time, endDate: r.end_date ?? null, endTime: r.end_time ?? null, room: r.room, type: normalizeType(r.type),
  expectedGuests: r.expected_guests, signups: r.signup_count ?? null, actualGuests: r.actual_guests, rating: r.rating as Rating | null,
  reflection: r.reflection ?? '', notes: r.notes ?? '', foodBeverage: r.food_beverage ?? '', bookedBy: r.booked_by ?? '', seriesId: r.series_id ?? null, repeat: (r.repeat_rule ?? null) as EventRec['repeat'], coverUrl: r.cover_url, needsFloorPlan: r.needs_floor_plan,
  floorPlan: Array.isArray(r.floor_plan) ? r.floor_plan[0] ?? null : r.floor_plan,
  floorPlans: Array.isArray(r.floor_plans) && r.floor_plans.length ? r.floor_plans : Array.isArray(r.floor_plan) ? r.floor_plan : r.floor_plan ? [r.floor_plan] : [],
  staffCount: r.staff_count, schedule: r.schedule ?? [], todos: r.todos ?? [],
  contactIds: r.contact_ids ?? [], shareToken: r.share_token, isSample: r.is_sample, createdAt: r.created_at,
})
const eventToRow = (e: EventRec) => ({
  id: e.id, name: e.name, date: e.date, time: e.time, end_date: e.endDate, end_time: e.endTime, room: e.room, type: e.type,
  food_beverage: e.foodBeverage, booked_by: e.bookedBy, series_id: e.seriesId, repeat_rule: e.repeat,
  expected_guests: e.expectedGuests, signup_count: e.signups ?? null, actual_guests: e.actualGuests, rating: e.rating,
  reflection: e.reflection, notes: e.notes, cover_url: e.coverUrl, needs_floor_plan: e.needsFloorPlan,
  floor_plan: e.floorPlans?.[0] ?? e.floorPlan, floor_plans: e.floorPlans ?? (e.floorPlan ? [e.floorPlan] : []), staff_count: e.staffCount, schedule: e.schedule, todos: e.todos,
  contact_ids: e.contactIds, share_token: e.shareToken, is_sample: e.isSample,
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
    const [ev, co, categories] = await Promise.all([
      supabase.from('events').select('*').order('date', { ascending: false }),
      supabase.from('contacts').select('*').order('name'),
      supabase.from('contact_categories').select('name').order('name'),
    ])
    check(ev); check(co); check(categories)
    return {
      events: (ev.data ?? []).map(eventFromRow),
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
  async insertMany(events, contacts) {
    check(await supabase.from('contacts').insert(contacts.map(contactToRow)))
    check(await supabase.from('events').insert(events.map(eventToRow)))
  },
  async deleteSample() {
    check(await supabase.from('events').delete().eq('is_sample', true))
    check(await supabase.from('contacts').delete().eq('is_sample', true))
  },
}
