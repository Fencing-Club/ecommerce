import type { Line } from "./voiceover"

// The film's timeline, in seconds, at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar every 2. The
// world, the words on screen, the score and the sound effects all read their timing from here, and most of it follows
// the voice: nothing appears before it's named, a scene lasts until its line has been said and has sunk in, and
// anything to read stays up long enough to read twice. Every section starts on a beat.
export const fps = 60
export const seconds = 143.5

export const sections = {
  seller: { from: 0, to: 3 },
  listings: { from: 3, to: 7 },
  selling: { from: 7, to: 11.5 },
  soldOut: { from: 11.5, to: 23 },
  hundreds: { from: 23, to: 29 },
  reveal: { from: 29, to: 34.5 },
  connect: { from: 34.5, to: 40.5 },
  forecast: { from: 40.5, to: 53 },
  reorder: { from: 53, to: 60.5 },
  shipment: { from: 60.5, to: 64.5 },
  rules: { from: 64.5, to: 82.5 },
  packing: { from: 82.5, to: 92.5 },
  split: { from: 92.5, to: 99 },
  voyage: { from: 99, to: 108.5 },
  doorstep: { from: 108.5, to: 110.5 },
  profit: { from: 110.5, to: 116.5 },
  agents: { from: 116.5, to: 129.5 },
  stocked: { from: 129.5, to: 136.5 },
  end: { from: 136.5, to: 143.5 }
} as const

export type Section = keyof typeof sections

// When each voiceover line starts, each in the scene that shows it, with a breath between one and the next.
export const cues = {
  bestSeller: 0.21,
  sells: 3.2,
  gone: 7.19,
  restock: 11.69,
  late: 18.85,
  hundreds: 23.2,
  told: 29.39,
  connect: 34.73,
  forecast: 40.7,
  lost: 46.1,
  holidays: 49.73,
  order: 53.19,
  amazon: 60.74,
  checks: 64.69,
  awd: 70.44,
  gwd: 74.24,
  limits: 77.69,
  packing: 82.69,
  checked: 86.1,
  labels: 89.79,
  split: 92.69,
  voyage: 99.3,
  sold: 109.14,
  profit: 110.64,
  agents: 116.7,
  asked: 121.64,
  does: 124.75,
  stocked: 130,
  end: 136.89
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // A day's sales on both sites, then everything in stock sells until the last one goes.
  day: [3.57, 5.7],
  selling: [7.74, 10.5],
  lastSold: 10.5,
  // How long the stock lasts, how long more takes to make and to ship, and that wait sliding back to when it had to
  // start.
  lasts: [11.6, 12.52],
  made: [13.94, 14.67],
  shipped: [15.89, 16.71],
  whole: 19.11,
  slides: [20.8, 21.88],
  // Back from the one bottle to everything else on the shelves, each running out on its own date.
  wide: [25.33, 26.84],
  runOut: [26.76, 28.21],
  // The logo lands, the shelves fill from where it hits, and what's due to be reordered lights up.
  lands: 29.5,
  due: 32.1,
  // The three stores land on the desk, each as it's named, and their orders run into the screen, where the units left
  // on Copacker's Products page go down with every sale.
  stores: [35.29, 35.81, 36.55],
  stock: 37.61,
  // The forecast: stock runs down over the days to the day it runs out, the day to order, how many, the sales a
  // stockout would lose, then the order flying to its arrival and filling the season, when the holidays come.
  days: [40.79, 42.83],
  runsOut: 42.83,
  orderBy: 43.73,
  howMany: 44.62,
  lost: [47.27, 48.36],
  flight: [49.93, 51.08],
  arrives: 51.08,
  holidays: 51.52,
  // What's due from the supplier lights up, Reorder is pressed and the order writes itself, everything the supplier makes on one. Then it's sent, and goes off.
  needed: 54.8,
  press: 56.3,
  lines: [56.94, 58.01],
  totaled: 58.29,
  sent: 59.16,
  paper: 59.57,
  leaves: 60.16,
  // The order becomes a shipment for each network. Then Amazon's three networks and what each takes: one SKU to a
  // carton, nothing oversize, and the most a carton may measure, weigh and hold.
  planned: 62.56,
  gates: [67.01, 67.63, 68.58],
  drops: 70.37,
  mixed: 71.88,
  sorted: [73.03, 73.63],
  brought: 74.06,
  oversize: 75.74,
  moved: [76.59, 77.09],
  limits: [79.54, 80.08, 80.65],
  // The bottles come off the line and into the case, which closes and is taped, and the packing list is filled in, a
  // product at a time.
  bottles: [82.69, 84.4],
  listed: [84.49, 84.76, 85.04],
  closes: [84.8, 85.35],
  tape: [85.55, 86.1],
  // The second check, on what was packed: two cartons pass, one's too heavy and is pushed off the line, and the labels
  // land on one that passed.
  passes: [87.05, 87.74],
  refused: 88.4,
  swept: [89.3, 89.75],
  labels: [90.81, 91.25],
  // The order parts into its three warehouses, each signed as it's named, and is loaded and lifted aboard.
  parts: 93.24,
  signs: [93.65, 96.19, 96.58],
  loads: [94.41, 96.45, 96.81],
  lifts: 98.25,
  // What everyone sees of the shipment as it sails, each as whoever wrote it is named.
  updates: [101.53, 102.59],
  // A customer's order lands on their doorstep, and opens.
  delivered: 108.92,
  opened: 109.44,
  // What each cost takes out of sales, as it's named, and what's left.
  costs: [112.08, 112.96, 113.98, 114.68],
  kept: 114.98,
  // The agents, each as it's named, then one is asked and does the job: it plans, sends and ships the order as the
  // voice says.
  named: [119.44, 120.06],
  asked: [121.83, 123.88],
  plan: 125.21,
  order: 126.3,
  ship: 127.73,
  done: 128.93,
  // The end: every shelf full, the logo landing again, the tagline word by word, and where to go.
  landsAgain: 137.5,
  restocking: 137.8,
  handled: 138.1,
  join: 138.5,
  address: 139.1
} as const

export const sectionAt = (t: number): Section => {
  const found = Object.entries(sections).find(([, { from, to }]) => t >= from && t < to)
  return found ? (found[0] as Section) : "end"
}
