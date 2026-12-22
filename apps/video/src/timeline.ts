import type { Line } from "./voiceover"

// The film's timeline, in seconds, at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar every 2. The
// world, the words on screen, the score and the sound effects all read their timing from here, and most of it follows
// the voice: nothing appears before it's named, a scene lasts until its line has been said and has sunk in, and
// anything to read stays up long enough to read twice. Every section starts on a beat.
export const fps = 60
export const seconds = 168.5

export const sections = {
  seller: { from: 0, to: 3.5 },
  listings: { from: 3.5, to: 7.5 },
  selling: { from: 7.5, to: 12.5 },
  soldOut: { from: 12.5, to: 25.5 },
  hundreds: { from: 25.5, to: 32 },
  reveal: { from: 32, to: 38.5 },
  connect: { from: 38.5, to: 46 },
  forecast: { from: 46, to: 60.5 },
  reorder: { from: 60.5, to: 70 },
  shipment: { from: 70, to: 75 },
  rules: { from: 75, to: 97.5 },
  packing: { from: 97.5, to: 110.5 },
  split: { from: 110.5, to: 118 },
  voyage: { from: 118, to: 129 },
  doorstep: { from: 129, to: 131.5 },
  profit: { from: 131.5, to: 139.5 },
  agents: { from: 139.5, to: 154.5 },
  stocked: { from: 154.5, to: 161.5 },
  end: { from: 161.5, to: 168.5 }
} as const

export type Section = keyof typeof sections

// When each voiceover line starts, each in the scene that shows it, with a breath between one and the next.
export const cues = {
  bestSeller: 0.3,
  sells: 3.6,
  gone: 7.6,
  restock: 12.7,
  late: 20.6,
  hundreds: 25.7,
  told: 32.4,
  connect: 38.8,
  forecast: 46.2,
  lost: 52.3,
  holidays: 56.2,
  order: 60.7,
  amazon: 70.2,
  checks: 75.2,
  awd: 81.7,
  gwd: 86.3,
  limits: 91,
  packing: 97.7,
  checked: 102.5,
  labels: 107,
  split: 110.7,
  voyage: 118.4,
  sold: 129.8,
  profit: 131.6,
  agents: 139.7,
  asked: 144.9,
  does: 148.2,
  stocked: 154.7,
  end: 161.9
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // A day's sales on both sites, then everything in stock sells until the last one goes.
  day: [4, 6.4],
  selling: [8.2, 11.5],
  lastSold: 11.5,
  // How long the stock lasts, how long more takes to make and to ship, and that wait sliding back to when it had to
  // start.
  lasts: [12.6, 13.6],
  made: [15.2, 16],
  shipped: [17.4, 18.3],
  whole: 20.9,
  slides: [22.8, 24],
  // Back from the one bottle to everything else on the shelves, each running out on its own date.
  wide: [28.1, 29.8],
  runOut: [29.7, 31.3],
  // The logo lands, the shelves fill from where it hits, and what's due to be reordered lights up.
  lands: 32.5,
  due: 35.4,
  // The three stores land on the desk, each as it's named, and their orders run into the screen, where the units left
  // on Copacker's Products page go down with every sale.
  stores: [39.38, 39.96, 40.82],
  stock: 42,
  // The forecast: stock runs down over the days to the day it runs out, the day to order, how many, the sales a
  // stockout would lose, then the order flying to its arrival and filling the season, when the holidays come.
  days: [46.3, 48.6],
  runsOut: 48.6,
  orderBy: 49.6,
  howMany: 50.6,
  lost: [53.6, 54.8],
  flight: [56.4, 57.7],
  arrives: 57.7,
  holidays: 58.2,
  // What's due from the supplier lights up, Reorder is pressed and the order writes itself, everything the supplier makes on one. Then it's sent, and goes off.
  needed: 62.5,
  press: 64.2,
  lines: [64.9, 66.1],
  totaled: 66.4,
  sent: 67.4,
  paper: 68.1,
  leaves: 69.3,
  // The order becomes a shipment for each network. Then Amazon's three networks and what each takes: one SKU to a
  // carton, nothing oversize, and the most a carton may measure, weigh and hold.
  planned: 72.2,
  gates: [77.8, 78.5, 79.55],
  drops: 81.6,
  mixed: 83.3,
  sorted: [84.6, 85.4],
  brought: 86,
  oversize: 87.95,
  moved: [88.9, 89.8],
  limits: [93.05, 93.67, 94.3],
  // The bottles come off the line and into the case, which closes and is taped, and the packing list is filled in, a
  // product at a time.
  bottles: [97.7, 99.6],
  listed: [99.7, 100, 100.3],
  closes: [100.1, 100.7],
  tape: [101.6, 102.4],
  // The second check, on what was packed: two cartons pass, one's too heavy and is pushed off the line, and the labels
  // land on one that passed.
  passes: [103.55, 104.35],
  refused: 105.1,
  swept: [106.3, 106.9],
  labels: [108.1, 108.6],
  // The order parts into its three warehouses, each signed as it's named, and is loaded and lifted aboard.
  parts: 111.3,
  signs: [111.8, 114.6, 115.05],
  loads: [112.6, 114.9, 115.3],
  lifts: 117,
  // What everyone sees of the shipment as it sails, each as whoever wrote it is named.
  updates: [120.9, 122.1],
  // A customer's order lands on their doorstep, and opens.
  delivered: 129.5,
  opened: 130.1,
  // What each cost takes out of sales, as it's named, and what's left.
  costs: [133.2, 134.2, 135.3, 136.1],
  kept: 137,
  // The agents, each as it's named, then one is asked and does the job: it plans, sends and ships the order as the
  // voice says.
  named: [142.77, 143.45],
  asked: [145.1, 147.4],
  plan: 148.7,
  order: 149.9,
  ship: 151.5,
  done: 153.4,
  // The end: every shelf full, the logo landing again, the tagline word by word, and where to go.
  landsAgain: 162.5,
  restocking: 162.8,
  handled: 163.1,
  join: 163.5,
  address: 164.3
} as const

export const sectionAt = (t: number): Section => {
  const found = Object.entries(sections).find(([, { from, to }]) => t >= from && t < to)
  return found ? (found[0] as Section) : "end"
}
