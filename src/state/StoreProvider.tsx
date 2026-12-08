import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { CONTACT_CATEGORIES, type Contact, type EventRec, type Preset } from '../types'
import { db } from '../data/db'
import { buildSample } from '../data/sample'
import { newShareToken } from '../lib/dates'
import { useAuth } from './AuthProvider'
import { useToast } from './ToastProvider'

interface Store {
  loading: boolean
  events: EventRec[]
  contacts: Contact[]
  contactCategories: string[]
  presets: Preset[]
  addContactCategory: (name: string) => Promise<void>
  savePreset: (p: Preset) => Promise<void>
  savePresetWithStatus: (p: Preset) => Promise<boolean>
  deletePreset: (id: string) => Promise<void>
  hasSample: boolean
  saveEvent: (e: EventRec) => Promise<void>
  saveEventWithStatus: (e: EventRec) => Promise<boolean>
  saveEventsWithStatus: (list: EventRec[]) => Promise<boolean>
  patchEvent: (id: string, patch: Partial<EventRec>) => Promise<void>
  patchEventWithStatus: (id: string, patch: Partial<EventRec>) => Promise<boolean>
  deleteEvent: (id: string) => Promise<void>
  deleteEventWithStatus: (id: string) => Promise<boolean>
  saveEvents: (list: EventRec[]) => Promise<void>
  deleteEvents: (ids: string[]) => Promise<void>
  deleteEventsWithStatus: (ids: string[]) => Promise<boolean>
  saveContact: (c: Contact) => Promise<void>
  saveContactWithStatus: (c: Contact) => Promise<boolean>
  deleteContact: (id: string) => Promise<void>
  deleteContactWithStatus: (id: string) => Promise<boolean>
  deletePresetWithStatus: (id: string) => Promise<boolean>
  ensureShareToken: (id: string) => Promise<string>
  stopSharing: (id: string) => Promise<void>
  loadSample: () => Promise<void>
  removeSample: () => Promise<void>
}
const Ctx = createContext<Store>(null as never)
export const useStore = () => useContext(Ctx)

export function StoreProvider({ children }: { children: ReactNode }) {
  const { user, teamStatus } = useAuth()
  const toast = useToast()
  const [loading, setLoading] = useState(true)
  const [events, setEvents] = useState<EventRec[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [contactCategories, setContactCategories] = useState<string[]>([])
  const [presets, setPresets] = useState<Preset[]>([])
  const ev = useRef(events); ev.current = events

  const reload = useCallback(async () => {
    try {
      const d = await db.loadAll()
      setEvents(d.events); setContacts(d.contacts); setContactCategories(d.contactCategories); setPresets(d.presets)
    } catch (e) {
      toast(`Couldn’t load your data: ${(e as Error).message}`, 'error')
    } finally { setLoading(false) }
  }, [toast])

  useEffect(() => {
    if (user && teamStatus === 'assigned') {
      setLoading(true)
      reload()
    } else if (teamStatus === 'unassigned' || teamStatus === 'error') {
      setEvents([])
      setContacts([])
      setContactCategories([])
      setPresets([])
      setLoading(false)
    }
  }, [user, teamStatus, reload])

  /** Optimistic update; if the database refuses, tell the user and re-sync. */
  const runWithStatus = async (apply: () => void, write: () => Promise<void>, successMessage: string | null = 'Updates saved') => {
    apply()
    try {
      await write()
      if (successMessage) toast(successMessage)
      return true
    } catch (e) {
      toast(`Not saved: ${(e as Error).message}. Reloading your data.`, 'error')
      await reload()
      return false
    }
  }
  const run = async (apply: () => void, write: () => Promise<void>, successMessage: string | null = 'Updates saved') => { await runWithStatus(apply, write, successMessage) }
  const upsert = <T extends { id: string }>(l: T[], x: T) => (l.some((i) => i.id === x.id) ? l.map((i) => (i.id === x.id ? x : i)) : [...l, x])

  const saveEvent = (e: EventRec) => run(() => setEvents((l) => upsert(l, e)), () => db.saveEvent(e))
  const saveEventWithStatus = (e: EventRec) => runWithStatus(() => setEvents((l) => upsert(l, e)), () => db.saveEvent(e))
  const saveEventsWithStatus = (list: EventRec[]) => runWithStatus(() => setEvents((l) => list.reduce((acc, e) => upsert(acc, e), l)), () => db.saveEvents(list))
  const patchEvent = async (id: string, patch: Partial<EventRec>) => {
    const cur = ev.current.find((e) => e.id === id)
    if (cur) await saveEvent({ ...cur, ...patch })
  }
  const patchEventWithStatus = async (id: string, patch: Partial<EventRec>) => {
    const cur = ev.current.find((e) => e.id === id)
    if (!cur) {
      toast('Not saved: event not found.', 'error')
      return false
    }
    const updated = { ...cur, ...patch }
    setEvents((l) => upsert(l, updated))
    try {
      await db.saveEvent(updated)
      toast('Updates saved')
      return true
    } catch (e) {
      toast(`Not saved: ${(e as Error).message}. Reloading your data.`, 'error')
      await reload()
      return false
    }
  }
  const saveEvents = (list: EventRec[]) => run(() => setEvents((l) => list.reduce((acc, e) => upsert(acc, e), l)), () => db.saveEvents(list))
  const deleteEventsWithStatus = (ids: string[]) => runWithStatus(() => setEvents((l) => l.filter((e) => !ids.includes(e.id))), () => db.deleteEvents(ids), null)
  const deleteEvents = async (ids: string[]) => { await deleteEventsWithStatus(ids) }
  const deleteEventWithStatus = (id: string) => runWithStatus(() => setEvents((l) => l.filter((e) => e.id !== id)), () => db.deleteEvent(id), null)
  const deleteEvent = async (id: string) => { await deleteEventWithStatus(id) }
  const saveContact = (c: Contact) => run(() => setContacts((l) => upsert(l, c)), () => db.saveContact(c))
  const saveContactWithStatus = (c: Contact) => runWithStatus(() => setContacts((l) => upsert(l, c)), () => db.saveContact(c))
  const addContactCategory = async (name: string) => {
    const normalized = name.trim()
    const existing = [...CONTACT_CATEGORIES, ...contactCategories, ...contacts.map((contact) => contact.category)]
    if (!normalized) throw new Error('Category name cannot be empty')
    if (normalized.length > 40) throw new Error('Category name must be 40 characters or fewer')
    if (normalized.toLocaleLowerCase() === 'all' || existing.some((category) => category.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
      throw new Error('That category already exists')
    }
    await db.saveContactCategory(normalized)
    setContactCategories((categories) => [...categories, normalized].sort((a, b) => a.localeCompare(b)))
    toast('Updates saved')
  }
  const deleteContactWithStatus = (id: string) =>
    runWithStatus(() => {
      setContacts((l) => l.filter((c) => c.id !== id))
      setEvents((l) => l.map((e) => ({ ...e, contactIds: e.contactIds.filter((x) => x !== id) })))
    }, () => db.deleteContact(id), null)
  const deleteContact = async (id: string) => { await deleteContactWithStatus(id) }

  const savePreset = (p: Preset) => run(() => setPresets((l) => upsert(l, p)), () => db.savePreset(p))
  const savePresetWithStatus = (p: Preset) => runWithStatus(() => setPresets((l) => upsert(l, p)), () => db.savePreset(p))
  const deletePresetWithStatus = (id: string) => runWithStatus(() => setPresets((l) => l.filter((p) => p.id !== id)), () => db.deletePreset(id), null)
  const deletePreset = async (id: string) => { await deletePresetWithStatus(id) }

  const ensureShareToken = async (id: string) => {
    const cur = ev.current.find((e) => e.id === id)
    if (!cur) throw new Error('Event not found')
    if (cur.shareToken) return cur.shareToken
    const token = newShareToken()
    await saveEvent({ ...cur, shareToken: token })
    return token
  }
  const stopSharing = (id: string) => patchEvent(id, { shareToken: null })

  const loadSample = async () => {
    const s = buildSample()
    await run(() => { setContacts((l) => [...l, ...s.contacts]); setEvents((l) => [...l, ...s.events]) }, () => db.insertMany(s.events, s.contacts))
  }
  const removeSample = async () => {
    await run(() => {
      const gone = new Set(contacts.filter((c) => c.isSample).map((c) => c.id))
      setContacts((l) => l.filter((c) => !c.isSample))
      setEvents((l) => l.filter((e) => !e.isSample).map((e) => ({ ...e, contactIds: e.contactIds.filter((x) => !gone.has(x)) })))
    }, () => db.deleteSample())
  }

  const hasSample = events.some((e) => e.isSample) || contacts.some((c) => c.isSample)
  return (
    <Ctx.Provider value={{ loading, events, contacts, contactCategories, presets, addContactCategory, savePreset, savePresetWithStatus, deletePreset, deletePresetWithStatus, hasSample, saveEvent, saveEventWithStatus, saveEventsWithStatus, saveEvents, patchEvent, patchEventWithStatus, deleteEvent, deleteEventWithStatus, deleteEvents, deleteEventsWithStatus, saveContact, saveContactWithStatus, deleteContact, deleteContactWithStatus, ensureShareToken, stopSharing, loadSample, removeSample }}>
      {children}
    </Ctx.Provider>
  )
}
