import type { Line } from "./voiceover"

// The film's timeline, in seconds: 108 seconds at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar
// every 2. The world, the words on screen, the score and the sound effects all read their timing from here, and most of
// it follows the voice: things happen as they're named. Every section starts on a beat.
export const fps = 60
export const seconds = 108

export const sections = {
  seller: { from: 0, to: 2.5 },
  listings: { from: 2.5, to: 6 },
  selling: { from: 6, to: 9 },
  soldOut: { from: 9, to: 22 },
  reveal: { from: 22, to: 25 },
  connect: { from: 25, to: 31.5 },
  forecast: { from: 31.5, to: 43 },
  reorder: { from: 43, to: 49 },
  packing: { from: 49, to: 54 },
  labels: { from: 54, to: 64 },
  split: { from: 64, to: 70 },
  voyage: { from: 70, to: 79 },
  doorstep: { from: 79, to: 81 },
  profit: { from: 81, to: 86.5 },
  agents: { from: 86.5, to: 98 },
  stocked: { from: 98, to: 102 },
  end: { from: 102, to: 108 }
} as const

export type Section = keyof typeof sections

// When each voiceover line starts. The voice is one read, so the pauses between lines stay close to its own.
export const cues = {
  bestSeller: 0.3,
  sells: 2.4,
  restock: 9.783,
  late: 17.75,
  told: 22.417,
  connect: 25.217,
  forecast: 31.817,
  lost: 37,
  order: 43.2,
  packing: 49.067,
  amazon: 54,
  split: 64.2,
  voyage: 70.4,
  profit: 79.283,
  agents: 86.85,
  asked: 91.517,
  stocked: 98.217,
  end: 102.433
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // A day's sales on both sites, then everything in stock sells until the last one goes.
  day: [2.9, 5.3],
  selling: [6.6, 9],
  lastSold: 9,
  // How long the stock lasts, how long more takes to make and to ship, and that wait sliding back to when it had to
  // start.
  lasts: [9.05, 9.75],
  made: [12.35, 12.95],
  shipped: [14.75, 15.4],
  whole: 18,
  slides: [19.35, 20.2],
  // The logo lands, and the shelves fill from where it hits.
  lands: 22,
  // The three stores land on the desk, each as it's named, and their orders run into the screen.
  stores: [25.8, 26.35, 27.05],
  // Copacker's Sales page, with every order coming in, then the units left on its Products page.
  sales: 28,
  stock: 29.9,
  // The forecast: stock runs down over the days to the day it runs out, the day to order, how many, the sales a
  // stockout would lose, then the order flying to its arrival and filling the season.
  days: [31.7, 34],
  runsOut: 33.95,
  orderBy: 35,
  howMany: 35.95,
  lost: [37.6, 38.7],
  // The film cuts to the Restock page's own warning, and back.
  warned: [38.8, 40.4],
  flight: [40.5, 41.4],
  arrives: 41.4,
  // Reorder is pressed and the order writes itself. Then it's sent, and goes off to the supplier.
  press: 44.1,
  lines: [44.3, 44.5, 44.8],
  sent: 47.3,
  paper: 47.75,
  leaves: 48.35,
  // The bottles come off the line and into the case, which closes and is taped, and its line of the packing list is
  // filled in.
  bottles: [49.6, 51.5],
  listed: [50.25, 50.55, 50.9, 51.4, 51.9],
  closes: [51.9, 52.5],
  tape: [52.65, 53.1],
  // The check: a carton packed too heavy is measured, refused and pushed off the line. The next meets Amazon's
  // requirements for FBA, then for AWD.
  measured: [55.5, 56.4],
  refused: 56.45,
  swept: [58.1, 58.7],
  passes: [59.15, 59.85],
  // The shipment is created with its labels, each kind is picked, then two land on the carton, on the words "every" and
  // "label".
  packet: 61.1,
  picked: [61.75, 62.05],
  labels: [62.55, 62.95],
  // The order parts into its three warehouses, each signed as it's named, and is loaded and lifted aboard.
  parts: 64.6,
  signs: [65.45, 67.95, 68.3],
  loads: [66, 68, 68.35],
  lifts: 69.05,
  // What everyone sees of the shipment as it sails.
  updates: [72.9, 74.1, 75.4],
  // A customer's order lands on their doorstep, and opens.
  delivered: 79.15,
  opened: 79.7,
  // What each cost takes out of sales, as it's named, and what's left.
  costs: [82.3, 83.2, 84.05, 84.75],
  kept: 85.4,
  // The agents are connected, one is asked, and it does the job: it plans, sends and ships the order as the voice says.
  linked: 88.8,
  asked: [91.65, 93.6],
  plan: 94.1,
  order: 95.3,
  ship: 96.5,
  works: [94.75, 95.85, 97],
  alongside: 97.4,
  // The end: the logo lands again, the tagline arrives word by word, and where to go.
  landsAgain: 102,
  restocking: 102.6,
  handled: 103.1,
  join: 103.8,
  address: 104.7
} as const

export const sectionAt = (t: number): Section => {
  const found = Object.entries(sections).find(([, { from, to }]) => t >= from && t < to)
  return found ? (found[0] as Section) : "end"
}

// Which set the film is in at a moment, and the moment it plays. They're the film's own, except when the agent works:
// then it cuts back through the forecast, the order and the ship. The forecast itself cuts to the page that warns of it.
export const scene = (t: number): { section: Section; at: number } => {
  const { plan, order, ship, alongside, warned, flight, sent } = moments
  if (t >= warned[0] && t < warned[1]) {
    return { section: "reorder", at: t }
  }
  if (t >= plan && t < order) {
    return { section: "forecast", at: flight[0] + 0.3 + (t - plan) }
  }
  if (t >= order && t < ship) {
    return { section: "reorder", at: sent - 0.35 + (t - order) }
  }
  if (t >= ship && t < alongside) {
    return { section: "voyage", at: sections.voyage.to - 1.7 + (t - ship) }
  }
  return { section: sectionAt(t), at: t }
}
