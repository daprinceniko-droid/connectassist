import type { Contact, EventRec, GuestRecord, GuestSurveyEvent, SharedEvent } from '../types'
import { localDb } from './localDb'
import { supabaseDb, supabaseConfigured } from './supabaseDb'

export interface Db {
  mode: 'local' | 'supabase'
  loadAll(): Promise<{ events: EventRec[]; contacts: Contact[]; contactCategories: string[] }>
  saveContactCategory(name: string): Promise<void>
  deleteContactCategory(name: string): Promise<void>
  saveEvent(e: EventRec): Promise<void>
  saveGuests(eventId: string, guests: GuestRecord[]): Promise<void>
  deleteGuest(eventId: string, guestId: string): Promise<void>
  deleteEvent(id: string): Promise<void>
  saveEvents(events: EventRec[]): Promise<void>
  deleteEvents(ids: string[]): Promise<void>
  saveContact(c: Contact): Promise<void>
  deleteContact(id: string): Promise<void>
  getShared(token: string): Promise<SharedEvent | null>
  getGuestSurvey(token: string): Promise<GuestSurveyEvent | null>
  submitGuestSurvey(
    token: string,
    email: string,
    fullName: string,
    rating: number,
    meaningfulConnection: boolean,
    wouldComeAgain: boolean,
    welcomeRating: number,
    firstTshEvent: boolean,
    consentToStore: boolean,
  ): Promise<void>
  insertMany(events: EventRec[], contacts: Contact[]): Promise<void>
  deleteSample(): Promise<void>
}

export const db: Db = supabaseConfigured ? supabaseDb : localDb
