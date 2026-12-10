/**
 * Room shapes for the floor plan builder, traced from Pawl's hand sketches. Sizes in centimetres.
 * The sketches have no scale, so overall sizes are ESTIMATES: replace w/h (and scale the features)
 * with real measurements and every plan redraws automatically.
 */
export type Side = 'top' | 'bottom' | 'left' | 'right'
export interface Fixed { id: string; label: string; kind: 'pillar' | 'storage' | 'fixture' | 'entrance' | 'label'; x: number; y: number; w: number; h: number; side?: Side }
export interface Rect { x: number; y: number; w: number; h: number }
export interface RoomLayout {
  name: string; w: number; h: number; fixed: Fixed[]
  /** Walls of a non-rectangular room (corners in order). Without it the room is the w x h rectangle. */
  outline?: [number, number][]
  /** Lighter wall segments adjoining the main room outline. */
  secondaryWalls?: [number, number, number, number][]
  /** Additional usable floor areas outside the main outline. */
  secondaryAreas?: Rect[]
  /** Multiplier for furniture sizes in unusually large rooms. */
  itemScale?: number
  /** Parts of the w x h box that are outside the room (used so sample layouts never place furniture there). */
  voids?: Rect[]
  /** Where sample starter layouts place furniture when the default arrangement doesn't suit. */
  starterLayout?: { stage: Rect; reg: { x0: number; y0: number; x1: number; y1: number }; long: boolean }
}

const T = 30 // thickness of the wall gap drawn for an entrance
const entrance = (W: number, H: number, side: Side, at: number, len: number): Fixed => {
  const base = { id: `ent-${side}-${at}`, label: 'Entrance', kind: 'entrance' as const, side }
  if (side === 'bottom') return { ...base, x: at - len / 2, y: H - T / 2, w: len, h: T }
  if (side === 'top') return { ...base, x: at - len / 2, y: -T / 2, w: len, h: T }
  if (side === 'left') return { ...base, x: -T / 2, y: at - len / 2, w: T, h: len }
  return { ...base, x: W - T / 2, y: at - len / 2, w: T, h: len }
}
const pillar = (id: string, cx: number, cy: number, d = 75): Fixed => ({ id, label: 'Pillar', kind: 'pillar', x: cx - d / 2, y: cy - d / 2, w: d, h: d })
const fx = (id: string, label: string, x: number, y: number, w: number, h: number, kind: Fixed['kind'] = 'fixture'): Fixed => ({ id, label, kind, x, y, w, h })

export const ROOM_LAYOUTS: RoomLayout[] = [
  { // sketch: bar and couches lower left, kitchen lower right, lounge top right, three pillars, three door gaps
    name: 'Restaurant & Bar', w: 1800, h: 1020,
    fixed: [
      pillar('p1', 492, 295, 56), pillar('p2', 812, 295, 56), pillar('p3', 1132, 295, 56),
      fx('bar', 'Bar', 100, 535, 850, 147),
      fx('couches-left', '', 0, 682, 657, 338),
      fx('couches-right', 'Couches', 657, 682, 293, 338),
      fx('lounge', 'Lounge', 1280, 0, 520, 363),
      fx('kitchen', 'Kitchen', 1105, 550, 695, 470),
      entrance(1800, 1020, 'top', 1220, 130),
      entrance(1800, 1020, 'left', 215, 140),
      entrance(1800, 1020, 'bottom', 1035, 150),
    ],
    outline: [[0, 0], [1800, 0], [1800, 1020], [0, 1020]],
    starterLayout: { stage: { x: 700, y: 195, w: 450, h: 130 }, reg: { x0: 200, y0: 300, x1: 1700, y1: 940 }, long: false },
  },
  { // sketch: two side fixtures and a door at the lower left
    name: 'Meeting Space 1', w: 800, h: 700,
    fixed: [
      fx('left-fixture', '', 5, 126, 42, 423),
      fx('right-fixture', '', 752, 126, 44, 423),
      entrance(800, 700, 'bottom', 110, 110),
    ],
    outline: [[0, 0], [800, 0], [800, 700], [0, 700]],
    starterLayout: { stage: { x: 400, y: 135, w: 320, h: 110 }, reg: { x0: 100, y0: 240, x1: 700, y1: 600 }, long: false },
  },
  { // sketch: two pillars, side fixtures, wall markers, and doors at both ends of the bottom wall
    name: 'Meeting Space 2+3', w: 1500, h: 740,
    fixed: [
      fx('left-fixture', '', 5, 125, 55, 408), fx('right-fixture', '', 1440, 125, 55, 408),
      pillar('p1', 620, 532, 64), pillar('p2', 873, 532, 64),
      fx('wall-fixture-left', '', 112, 4, 548, 13),
      fx('wall-marker-top', '', 741, 4, 19, 21),
      fx('wall-fixture-right', '', 843, 4, 547, 13),
      fx('wall-marker-bottom', '', 741, 713, 19, 21),
      entrance(1500, 740, 'bottom', 102, 120), entrance(1500, 740, 'bottom', 1370, 110),
    ],
    outline: [[0, 0], [1500, 0], [1500, 740], [0, 740]],
    starterLayout: { stage: { x: 300, y: 150, w: 420, h: 120 }, reg: { x0: 100, y0: 250, x1: 1400, y1: 620 }, long: false },
  },
  { // sketch: a long corridor with side sections by the stairs, opening into a wide hall on the right
    name: 'Catwalk', w: 2400, h: 951,
    outline: [[0, 300], [1916, 300], [1916, 0], [2400, 0], [2400, 951], [1924, 951], [1924, 651], [0, 651]],
    secondaryWalls: [[0, 0, 1916, 0], [0, 0, 0, 300], [0, 651, 0, 951], [0, 951, 1924, 951]],
    secondaryAreas: [{ x: 0, y: 0, w: 1916, h: 300 }, { x: 0, y: 651, w: 1924, h: 300 }],
    fixed: [
      fx('stairs-up', 'Stairs', 238, 240, 312, 120), fx('stairs-down', 'Stairs', 238, 591, 312, 120),
      entrance(2400, 951, 'left', 481, 132),
    ],
    starterLayout: { stage: { x: 230, y: 476, w: 130, h: 300 }, reg: { x0: 380, y0: 330, x1: 1880, y1: 621 }, long: true },
  },
  { // not sketched yet: placeholder
    name: 'Lobby', w: 1500, h: 900,
    fixed: [
      fx('rec', 'Reception', 1040, 50, 400, 90), fx('lift', 'Lift & stairs', 1260, 620, 200, 240),
      pillar('p1', 730, 450, 60), entrance(1500, 900, 'bottom', 750, 300),
    ],
  },
  { // sketch: open gym floor with pull machine and soft floor above three equipment bays
    name: 'Gym', w: 1800, h: 600,
    outline: [[0, 0], [1800, 0], [1800, 430], [1625, 430], [1625, 600], [1284, 600], [1284, 430], [1160, 430], [1160, 600], [777, 600], [777, 430], [649, 430], [649, 600], [0, 600]],
    fixed: [
      fx('pull-machine', 'Pull machine', 40, 30, 245, 160),
      fx('soft-floor', 'Soft floor', 305, 30, 1305, 160),
      fx('dumbbell-rack', 'Dumbbell rack', 45, 525, 579, 60),
      fx('machines-left', 'Machines', 803, 443, 338, 131),
      fx('machines-right', 'Machines', 1307, 435, 300, 153),
    ],
  },
  { // sketch: large rectangular wintergarden, window along the left wall, doors at the upper right and lower left
    name: 'Wintergarden', w: 3000, h: 2667,
    outline: [[0, 0], [3000, 0], [3000, 2667], [0, 2667]],
    itemScale: 1.15,
    fixed: [
      fx('window-label', 'Window', -45, 1140, 40, 380, 'label'),
      entrance(3000, 2667, 'right', 200, 200),
      entrance(3000, 2667, 'bottom', 200, 210),
    ],
  },
]
export const ROOM_NAMES = ROOM_LAYOUTS.map((r) => r.name).filter((name) => name !== 'Lobby')
export const roomLayout = (name: string): RoomLayout => ROOM_LAYOUTS.find((r) => r.name === name) ?? ROOM_LAYOUTS[0]
