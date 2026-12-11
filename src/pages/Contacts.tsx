import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStore } from '../state/StoreProvider'
import { useToast } from '../state/ToastProvider'
import { Back, Modal } from '../components/ui'
import ContactFormModal from '../components/ContactFormModal'
import { CONTACT_CATEGORIES } from '../types'
import { fmtShort, initials } from '../lib/dates'
import { eventsOf } from '../lib/select'

const PLURAL: Record<string, string> = { DJ: 'DJs', Food: 'Food', Drinks: 'Drinks', Instructor: 'Instructors', Sponsor: 'Sponsors', 'Arts & Crafts': 'Arts & Crafts', Other: 'Other' }

function websiteHref(value?: string) {
  const website = value?.trim()
  if (!website) return null
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

export default function Contacts() {
  const { contacts, contactCategories, events, saveContactWithStatus, deleteContactWithStatus, addContactCategory, deleteContactCategory } = useStore()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const [cat, setCat] = useState<string>('All')
  const [q, setQ] = useState('')
  const [selId, setSelId] = useState<string | null>(sp.get('c'))
  const [modal, setModal] = useState<'add' | 'edit' | 'remove' | null>(null)
  const [categoryModal, setCategoryModal] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [savingCategory, setSavingCategory] = useState(false)
  const [categoryToRemove, setCategoryToRemove] = useState<string | null>(null)
  const categoryModalRef = useRef(false)
  const categoryCancelled = useRef(false)
  const categorySavingRef = useRef(false)
  const categoryNameRef = useRef(categoryName); categoryNameRef.current = categoryName
  const saveCategoryOnExit = useRef<() => Promise<void>>(async () => {})
  saveCategoryOnExit.current = async () => {
    const name = categoryNameRef.current.trim()
    if (!categoryModalRef.current || categoryCancelled.current || categorySavingRef.current || !name) return
    try {
      await addContactCategory(name)
    } catch (error) {
      toast(`Couldn’t add category: ${(error as Error).message}`, 'error')
    }
  }
  useEffect(() => () => { void saveCategoryOnExit.current() }, [])

  const count = (c: string) => contacts.filter((x) => c === 'All' || x.category === c).length
  const categories = [...new Set([...CONTACT_CATEGORIES, ...contactCategories, ...contacts.map((contact) => contact.category)])]
  const customCategories = new Set(contactCategories.filter((category) => !CONTACT_CATEGORIES.some((builtIn) => builtIn.toLocaleLowerCase() === category.toLocaleLowerCase())))
  const categoryContacts = categoryToRemove ? contacts.filter((contact) => contact.category.toLocaleLowerCase() === categoryToRemove.toLocaleLowerCase()).length : 0
  const list = contacts.filter((c) => (cat === 'All' || c.category === cat) && (!q || `${c.name} ${c.speciality} ${c.category}`.toLowerCase().includes(q.toLowerCase())))
  const sel = contacts.find((c) => c.id === selId) ?? list[0]
  const website = sel ? websiteHref(sel.website) : null
  useEffect(() => { if (sp.get('c')) { const c = contacts.find((x) => x.id === sp.get('c')); if (c) { setCat('All'); setSelId(c.id) } } }, [sp, contacts])
  const booked = sel ? eventsOf(sel, events) : []
  const past = booked.filter((e) => e.date <= new Date().toISOString().slice(0, 10))
  const submitCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    categorySavingRef.current = true
    setSavingCategory(true)
    try {
      const name = categoryName.trim()
      await addContactCategory(name)
      setCat(name)
      setSelId(null)
      setSp({}, { preventScrollReset: true })
      setCategoryName('')
      categoryCancelled.current = true
      categoryModalRef.current = false
      setCategoryModal(false)
    } catch (error) {
      toast(`Couldn’t add category: ${(error as Error).message}`, 'error')
    } finally {
      categorySavingRef.current = false
      setSavingCategory(false)
    }
  }
  const closeCategory = () => {
    categoryCancelled.current = true
    categoryModalRef.current = false
    setCategoryModal(false)
  }

  return (
    <div className="page with-side">
      <aside className="side" style={{ minHeight: 'calc(100vh - 32px)' }}>
        <div><Back to="/" label="Home" /></div>
        <div className="category-heading">
          <span className="eyebrow">Category</span>
          <button type="button" className="category-add" aria-label="Add category" title="Add category" onClick={() => { categoryCancelled.current = false; categoryModalRef.current = true; setCategoryModal(true) }}>+</button>
        </div>
        {['All', ...categories.filter((c) => c !== 'Other' || count('Other') > 0)].map((c) => (
          <div key={c} className="category-item">
            <button className={`nav-row ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} onClick={() => { setCat(c); setSelId(null); setSp({}, { preventScrollReset: true }) }}>
              <span>{c === 'All' ? 'All contacts' : PLURAL[c] ?? c}</span><span className="n">{count(c)}</span></button>
            {customCategories.has(c) && <button type="button" className="category-remove" aria-label={`Remove ${c} category`} title={`Remove ${c} category`} onClick={() => setCategoryToRemove(c)}>×</button>}
          </div>))}
        <p className="side-note">We only store name, category and contact details. You can remove a contact at any time.</p>
      </aside>
      <main className="side-main">
        <div className="head" style={{ marginBottom: 0 }}>
          <div><h1 className="title" style={{ marginTop: 0 }}>Contacts</h1><p className="subtitle">Everyone you’ve worked with, in one place.</p></div>
          <div className="actions"><input className="input pill-input" style={{ width: 270 }} aria-label="Search contacts" placeholder="Search contacts…" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn primary" onClick={() => setModal('add')}>+ Add contact</button></div>
        </div>
        <div className="contacts-layout">
          <div>
            <div className="ccards">
              {list.map((c) => {
                const last = eventsOf(c, events).find((e) => e.date <= new Date().toISOString().slice(0, 10))
                return (
                  <button key={c.id} className={`ccard ${sel?.id === c.id ? 'on' : ''}`} aria-pressed={sel?.id === c.id} onClick={() => setSelId(c.id)}>
                    <div className="who"><span className="avatar">{initials(c.name)}</span><div><b>{c.name}</b><small>{c.speciality || c.category}</small></div></div>
                    <div className="foot"><span className="pill">{c.category}</span><small>{last ? `Last booked ${fmtShort(last.date)}` : 'Not booked yet'}</small></div>
                  </button>)
              })}
            </div>
            {list.length === 0 && <p className="empty-note">{contacts.length === 0 ? 'No contacts yet. Add the first DJ, caterer or sponsor you work with.' : 'No contacts match.'}</p>}
          </div>
          {sel && (
            <aside className="detail" aria-label="Contact details">
              <div className="top"><span className="avatar lg">{initials(sel.name)}</span><div><h2>{sel.name}</h2><p className="sub">{sel.category}{sel.speciality && ` · ${sel.speciality}`}</p></div></div>
              <div className="kv"><span>Email</span><span>{sel.email || '—'}</span></div>
              <div className="kv"><span>Phone</span><span>{sel.phone || '—'}</span></div>
              <div className="kv"><span>Website</span><span>{website ? <a className="contact-website" href={website} target="_blank" rel="noopener noreferrer">{sel.website}</a> : sel.website || '—'}</span></div>
              <div className="kv"><span>Last booked</span><span>{past[0] ? `${fmtShort(past[0].date)} · ${past[0].name}` : '—'}</span></div>
              <div className="kv"><span>Times booked</span><span>{booked.length}</span></div>
              {booked.length > 0 && <>
                <span className="eyebrow" style={{ display: 'block', margin: '14px 0 10px' }}>Booked for</span>
                <div className="chip-row">{booked.slice(0, 8).map((e) => <Link key={e.id} to={`/events/${e.id}`} className="pill link">{e.name}</Link>)}</div></>}
              {sel.notes && <div className="white-box" style={{ marginTop: 16 }}>{sel.notes}</div>}
              <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
                <button className="btn white" onClick={() => setModal('edit')}>Edit</button>
                <button className="btn outline" style={{ marginLeft: 'auto' }} onClick={() => setModal('remove')}>Remove contact</button>
              </div>
            </aside>)}
        </div>
      </main>
      {modal === 'add' && <ContactFormModal categories={categories} initial={null} onClose={() => setModal(null)} onSave={async (c) => {
        const saved = await saveContactWithStatus(c)
        if (!saved) return false
        setSelId(c.id); setCat('All'); setModal(null)
        return true
      }} />}
      {modal === 'edit' && sel && <ContactFormModal categories={categories} initial={sel} onClose={() => setModal(null)} onSave={async (c) => {
        const saved = await saveContactWithStatus(c)
        if (!saved) return false
        setModal(null)
        return true
      }} />}
      {modal === 'remove' && sel && (
        <Modal title={`Remove ${sel.name}?`} lead="Their details are deleted for good and they’re taken off every event they were linked to. Past events keep their name, date and guest numbers." onClose={() => setModal(null)}>
          <div className="foot"><button className="btn outline" onClick={() => setModal(null)}>Keep contact</button>
            <button className="btn primary" onClick={async () => { if (!await deleteContactWithStatus(sel.id)) return; setSelId(null); setModal(null); toast('Contact removed') }}>Remove contact</button></div>
        </Modal>)}
      {categoryModal && (
        <Modal title="Add category" lead="This category will be available to everyone on your Team." onClose={closeCategory}>
          <form onSubmit={submitCategory}>
            <div className="field">
              <label htmlFor="category-name">Category name</label>
              <input id="category-name" className="input" value={categoryName} onChange={(event) => { categoryNameRef.current = event.target.value; setCategoryName(event.target.value) }} maxLength={40} required autoComplete="off" />
            </div>
            <div className="foot">
              <button type="button" className="btn outline" onClick={closeCategory}>Cancel</button>
              <button type="submit" className="btn primary" disabled={!categoryName.trim() || savingCategory}>{savingCategory ? 'Adding…' : 'Add category'}</button>
            </div>
          </form>
        </Modal>
      )}
      {categoryToRemove && (
        <Modal title={`Remove ${categoryToRemove}?`} lead={categoryContacts
          ? `Reassign the ${categoryContacts} contact${categoryContacts === 1 ? '' : 's'} in this category before removing it.`
          : 'This removes the custom category from your Team. No contacts will be changed.'} onClose={() => setCategoryToRemove(null)}>
          <div className="foot">
            <button type="button" className="btn outline" onClick={() => setCategoryToRemove(null)}>Cancel</button>
            <button type="button" className="btn primary" disabled={categoryContacts > 0} onClick={async () => {
              try {
                await deleteContactCategory(categoryToRemove)
                if (cat === categoryToRemove) {
                  setCat('All')
                  setSelId(null)
                  setSp({}, { preventScrollReset: true })
                }
                setCategoryToRemove(null)
              } catch (error) {
                toast(`Couldn’t remove category: ${(error as Error).message}`, 'error')
              }
            }}>Remove category</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
