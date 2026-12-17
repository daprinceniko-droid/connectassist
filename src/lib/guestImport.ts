import * as XLSX from '@e965/xlsx'
import type { GuestRecord } from '../types'
import { uid } from './dates'

const normalizedHeader = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '')

export function parseGuestWorkbook(data: ArrayBuffer): { guests: GuestRecord[]; skipped: number } {
  const workbook = XLSX.read(data, { type: 'array' })
  const firstSheet = workbook.SheetNames[0]
  if (!firstSheet) throw new Error('The spreadsheet has no worksheets')
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], { defval: '' })
  if (!rows.length) throw new Error('The first worksheet has no guest rows')

  const headers = Object.keys(rows[0])
  const findHeader = (...names: string[]) => headers.find((header) => names.includes(normalizedHeader(header)))
  const emailHeader = findHeader('email', 'emailaddress', 'attendeeemail', 'attendeemail')
  const nameHeader = findHeader('name', 'fullname', 'attendeename', 'attendeefullname')
  const firstNameHeader = findHeader('firstname', 'attendeefirstname')
  const lastNameHeader = findHeader('lastname', 'attendeelastname')
  if (!emailHeader) throw new Error('Could not find an Email column in the first worksheet')
  if (!nameHeader && !firstNameHeader && !lastNameHeader) throw new Error('Could not find a Name or First Name column')

  const guests: GuestRecord[] = []
  let skipped = 0
  for (const row of rows) {
    const email = String(row[emailHeader] ?? '').trim().toLocaleLowerCase()
    const name = String(nameHeader ? row[nameHeader] : [firstNameHeader && row[firstNameHeader], lastNameHeader && row[lastNameHeader]].filter(Boolean).join(' ')).trim()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      skipped += 1
      continue
    }
    guests.push({
      id: uid(), name, email, surveyRating: null, meaningfulConnection: null,
      wouldComeAgain: null, welcomeRating: null, firstTshEvent: null, consentToStore: false,
      registeredAt: new Date().toISOString(), surveyedAt: null,
    })
  }
  if (!guests.length) throw new Error('No rows with valid email addresses were found')
  return { guests, skipped }
}
