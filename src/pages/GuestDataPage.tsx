import { Link, useParams } from 'react-router-dom'
import { Back } from '../components/ui'
import GuestData from '../components/GuestData'
import { fmtFull } from '../lib/dates'
import { useStore } from '../state/StoreProvider'

export default function GuestDataPage() {
  const { id } = useParams()
  const { events, addGuestRecords, deleteGuestRecord, patchEventWithStatus } = useStore()
  const event = events.find((item) => item.id === id)

  if (!event) {
    return (
      <div className="page">
        <div className="topbar"><Back to="/gallery" label="Gallery" /></div>
        <p className="subtitle" style={{ marginTop: 24 }}>That event no longer exists.</p>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="topbar"><Back to={`/events/${event.id}`} label="Event" /></div>
      <div className="head" style={{ marginTop: 6 }}>
        <div>
          <h1 className="title" style={{ marginBottom: 8 }}>Guest Data</h1>
          <p className="subtitle">{event.name} · {fmtFull(event.date)}</p>
        </div>
        <Link className="btn" to={`/events/${event.id}`}>Event overview</Link>
      </div>
      <GuestData
        event={event}
        saveGuests={(guests) => addGuestRecords(event.id, guests)}
        deleteGuest={(guestId) => deleteGuestRecord(event.id, guestId)}
        saveSurveyToken={(guestSurveyToken) => patchEventWithStatus(event.id, { guestSurveyToken })}
      />
    </div>
  )
}
