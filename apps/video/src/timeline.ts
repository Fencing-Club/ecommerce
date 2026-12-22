import type { Line } from "./voiceover"

// The film's timeline, in seconds: 102 seconds at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar
// every 2. The world, the words on screen, the score and the sound effects all read their timing from here, and most of
// it follows the voice: things happen as they're named. Every section starts on a beat.
export const fps = 60
export const seconds = 102

export const sections = {
  seller: { from: 0, to: 2.5 },
  listings: { from: 2.5, to: 6 },
  selling: { from: 6, to: 9 },
  soldOut: { from: 9, to: 22 },
  reveal: { from: 22, to: 25 },
  connect: { from: 25, to: 31.5 },
  forecast: { from: 31.5, to: 43 },
  reorder: { from: 43, to: 49 },
  packing: { from: 49, to: 53.5 },
  labels: { from: 53.5, to: 59 },
  split: { from: 59, to: 64 },
  voyage: { from: 64, to: 73 },
  profit: { from: 73, to: 80.5 },
  agents: { from: 80.5, to: 92 },
  stocked: { from: 92, to: 96 },
  end: { from: 96, to: 102 }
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
  amazon: 53.667,
  split: 58.2,
  voyage: 64.4,
  profit: 73.283,
  agents: 80.85,
  asked: 85.517,
  stocked: 92.217,
  end: 96.433
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // The lights come up on a day's sales, then on everything in stock, which sells until the last one goes.
  lights: 2.5,
  day: [2.9, 5.2],
  selling: [6.1, 9],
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
  // The three stores open, each as it's named, then their orders run in.
  stores: [25.75, 26.3, 27],
  // Copacker's Sales page comes up behind them, with every order on it.
  sales: 28,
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
  lines: [44.35, 44.6, 44.95],
  sent: 47.3,
  paper: 47.75,
  leaves: 48.35,
  // The case fills, closes and is taped, and its line of the packing list is filled in.
  bottles: [49.2, 51.2],
  listed: [49.9, 50.25, 50.7, 51.2, 51.7],
  closes: [51.6, 52.2],
  tape: [52.3, 52.75],
  // The labels are ready, each kind is picked, then two land on the carton, on the words "every" and "label".
  packet: 54.3,
  picked: [55.9, 56.25],
  labels: [57.1, 57.5],
  wall: 57.95,
  // The order parts into its three warehouses, each signed as it's named.
  parts: 59.4,
  signs: [59.6, 62.4, 62.9],
  // What everyone sees of the shipment as it sails.
  updates: [66.9, 68.1, 69.4],
  // What each cost takes out of sales, as it's named, and what's left.
  costs: [76.3, 77.2, 78.05, 78.75],
  kept: 79.4,
  // The agents are connected, one is asked, and it does the job: it plans, sends and ships the order as the voice says.
  linked: 82.8,
  asked: [85.65, 87.6],
  plan: 88.1,
  order: 89.3,
  ship: 90.5,
  works: [88.75, 89.85, 91],
  alongside: 91.4,
  // The end: the logo lands again, the tagline arrives word by word, and where to go.
  landsAgain: 96,
  restocking: 96.6,
  handled: 97.1,
  join: 97.8,
  address: 98.7
} as const

export const sectionAt = (t: number): Section => {
  const found = Object.entries(sections).find(([, { from, to }]) => t >= from && t < to)
  return found ? (found[0] as Section) : "end"
}

// Which set the film is in at a moment, and the moment it plays. They're the film's own, except when the agent works:
// then it cuts back through the forecast, the order and the ship. The forecast itself cuts to the page that warns of it.
export const scene = (t: number): { section: Section; at: number } => {
  const { plan, order, ship, alongside, warned, flight, paper } = moments
  if (t >= warned[0] && t < warned[1]) {
    return { section: "reorder", at: t }
  }
  if (t >= plan && t < order) {
    return { section: "forecast", at: flight[0] + 0.3 + (t - plan) }
  }
  if (t >= order && t < ship) {
    return { section: "reorder", at: paper + 0.4 + (t - order) }
  }
  if (t >= ship && t < alongside) {
    return { section: "voyage", at: sections.voyage.to - 1.7 + (t - ship) }
  }
  return { section: sectionAt(t), at: t }
}
