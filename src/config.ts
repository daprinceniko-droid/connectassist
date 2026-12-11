// Things Pawl may want to tweak without touching the app logic.
import { ROOM_NAMES } from './lib/rooms'

export const ROOMS = [...ROOM_NAMES, 'Off-site']
// 0 = Sunday first, 1 = Monday first (Dutch / European convention)
export const WEEK_STARTS_ON: 0 | 1 = 1
/** Shown as "Contact Person" on the Banquet Event Order PDF. */
export const CONTACT_PERSON = 'Pawl Berger'
export const OWNERS = ['Pawl', 'Staff', 'Pawl · Staff', 'DJ', 'Front desk', 'Bar', 'Kitchen', 'All staff']
