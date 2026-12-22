import type { Line } from "./voiceover"

// The film's timeline, in seconds, at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar every 2. The
// world, the words on screen, the score and the sound effects all read their timing from here, and most of it follows
// the voice: nothing appears before it's named. Every section starts on a beat.
export const fps = 60
export const seconds = 125

export const sections = {
  seller: { from: 0, to: 2.5 },
  listings: { from: 2.5, to: 6 },
  selling: { from: 6, to: 8.5 },
  soldOut: { from: 8.5, to: 20.5 },
  hundreds: { from: 20.5, to: 28 },
  reveal: { from: 28, to: 32.5 },
  connect: { from: 32.5, to: 38.5 },
  forecast: { from: 38.5, to: 49.5 },
  reorder: { from: 49.5, to: 56.5 },
  shipment: { from: 56.5, to: 60.5 },
  rules: { from: 60.5, to: 73.5 },
  packing: { from: 73.5, to: 81 },
  split: { from: 81, to: 86.5 },
  voyage: { from: 86.5, to: 94.5 },
  doorstep: { from: 94.5, to: 96.5 },
  profit: { from: 96.5, to: 101 },
  agents: { from: 101, to: 112 },
  stocked: { from: 112, to: 118 },
  end: { from: 118, to: 125 }
} as const

export type Section = keyof typeof sections

// When each voiceover line starts. The voice is one read, so the pauses between lines stay close to its own.
export const cues = {
  bestSeller: 0.3,
  sells: 2.4,
  restock: 9,
  late: 16.45,
  hundreds: 20.6,
  told: 28.4,
  connect: 32.7,
  forecast: 38.7,
  lost: 43.85,
  order: 49.7,
  amazon: 56.2,
  rules: 63.9,
  packing: 73.7,
  split: 81.2,
  voyage: 86.7,
  profit: 95.05,
  agents: 101.2,
  asked: 105.4,
  stocked: 112.1,
  end: 118.3
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // A day's sales on both sites, then everything in stock sells until the last one goes.
  day: [2.9, 5.3],
  selling: [6.4, 8.5],
  lastSold: 8.5,
  // How long the stock lasts, how long more takes to make and to ship, and that wait sliding back to when it had to
  // start.
  lasts: [8.55, 9.25],
  made: [11.4, 12],
  shipped: [13.65, 14.3],
  whole: 16.4,
  slides: [18.05, 18.9],
  // Back from the one bottle to everything else on the shelves, each running out on its own date and taking its own
  // time to restock.
  wide: [21.9, 23.6],
  runOut: [23.7, 25.6],
  waits: 25.8,
  // The logo lands, the shelves fill from where it hits, and what's due to be reordered lights up.
  lands: 28.5,
  due: 30.9,
  // The three stores land on the desk, each as it's named, and their orders run into the screen.
  stores: [33.25, 33.71, 34.45],
  // Copacker's Sales page, with every order coming in, then the units left on its Products page.
  sales: 35.4,
  stock: 37.2,
  // The forecast: stock runs down over the days to the day it runs out, the day to order, how many, the sales a
  // stockout would lose, then the order flying to its arrival and filling the season, when the holidays come.
  days: [38.75, 40.7],
  runsOut: 40.7,
  orderBy: 41.75,
  howMany: 42.75,
  lost: [45, 46],
  // The film cuts to the Restock page's own warning, and back.
  warned: [46.1, 47.2],
  flight: [47.25, 48.1],
  arrives: 48.1,
  holidays: 48.4,
  // Reorder is pressed and the order writes itself, everything the supplier makes on one. Then it's sent, and goes off.
  press: 50.7,
  lines: [51.45, 52.95],
  totaled: 53.4,
  sent: 55.1,
  paper: 55.4,
  leaves: 55.9,
  // The order becomes a shipment for each network, checked against its rules, then Amazon's three networks and what each
  // takes: one SKU to a carton, nothing oversize, and
  // the most a carton may measure, weigh and hold.
  planned: 57.9,
  checks: 58.95,
  gates: [60.75, 61.35, 62.3],
  mixed: 65.35,
  sorted: [65.95, 66.6],
  oversize: 68.1,
  moved: [68.6, 69.3],
  limits: [70.8, 71.5, 72.4],
  // The bottles come off the line and into the case, which closes and is taped, and the packing list is filled in, a
  // product at a time.
  bottles: [73.9, 75.5],
  listed: [75.4, 75.6, 75.8, 76, 76.2, 76.4],
  closes: [75.65, 76.1],
  tape: [76.15, 76.55],
  // The second check, on what was packed: two cartons pass, one's too heavy and is pushed off the line, and the labels
  // land on one that passed, on the words "the" and "labels".
  passes: [77.55, 78],
  refused: 78.4,
  swept: [78.75, 79.1],
  labels: [79.35, 79.7],
  // The order parts into its three warehouses, each signed as it's named, and is loaded and lifted aboard.
  parts: 81.5,
  signs: [82.2, 84.85, 85.15],
  loads: [82.7, 84.9, 85.2],
  lifts: 85.6,
  // What everyone sees of the shipment as it sails.
  updates: [88.8, 90, 91.1],
  // A customer's order lands on their doorstep, and opens.
  delivered: 94.65,
  opened: 95.2,
  // What each cost takes out of sales, as it's named, and what's left.
  costs: [97.45, 98.35, 99.3, 99.85],
  kept: 100.2,
  // The agents, each as it's named, then one is asked and does the job: it plans, sends and ships the order as the
  // voice says.
  named: [103.85, 104.4],
  asked: [105.6, 107.35],
  plan: 107.95,
  order: 109.15,
  ship: 110.65,
  done: 111.45,
  // The end: every shelf full, the logo landing again, the tagline word by word, and where to go.
  landsAgain: 118.5,
  restocking: 118.7,
  handled: 119.2,
  join: 119.65,
  address: 120.5
} as const

export const sectionAt = (t: number): Section => {
  const found = Object.entries(sections).find(([, { from, to }]) => t >= from && t < to)
  return found ? (found[0] as Section) : "end"
}

// Which set the film is in at a moment, and the moment it plays. They're the film's own, except that the forecast cuts to
// the page that warns of what it shows.
export const scene = (t: number): { section: Section; at: number } => {
  const [warns, back] = moments.warned
  return { section: t >= warns && t < back ? "reorder" : sectionAt(t), at: t }
}
