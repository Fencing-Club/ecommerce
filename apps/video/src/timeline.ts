import type { Line } from "./voiceover"

// The film's timeline, in seconds: 96 seconds at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar
// every 2. The world, the words on screen, the score and the sound effects all read their timing from here. Every
// section starts on a beat.
export const fps = 60
export const seconds = 96

export const sections = {
  seller: { from: 0, to: 2.5 },
  listings: { from: 2.5, to: 5 },
  selling: { from: 5, to: 7 },
  soldOut: { from: 7, to: 14 },
  reveal: { from: 14, to: 18 },
  connect: { from: 18, to: 24 },
  forecast: { from: 24, to: 36 },
  reorder: { from: 36, to: 42 },
  packing: { from: 42, to: 46 },
  labels: { from: 46, to: 54 },
  split: { from: 54, to: 58 },
  voyage: { from: 58, to: 68 },
  profit: { from: 68, to: 74 },
  agents: { from: 74, to: 86 },
  stocked: { from: 86, to: 90 },
  end: { from: 90, to: 96 }
} as const

export type Section = keyof typeof sections

// When each voiceover line starts.
export const cues = {
  bestSeller: 0.35,
  sells: 2.6,
  gone: 5.1,
  restock: 7.75,
  late: 11.2,
  told: 14.95,
  connect: 18.3,
  forecast: 24.4,
  lost: 29.6,
  order: 36.4,
  packing: 42.35,
  amazon: 46.3,
  split: 53,
  voyage: 58.35,
  updates: 64.9,
  profit: 68.4,
  agents: 74.7,
  stocked: 86.5,
  end: 90.55
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // The lights come up on a day's sales, then on everything in stock, which sells until the last one goes.
  lights: 2.5,
  day: [2.72, 4.35],
  selling: [5.1, 7],
  lastSold: 7,
  // How long the stock lasts, how long more takes to make and to ship, and that wait sliding back to when it had to
  // start.
  lasts: [7.05, 7.55],
  made: [7.75, 8.3],
  shipped: [9, 9.6],
  slides: [12, 12.75],
  // The logo lands, and the shelves fill from where it hits.
  lands: 14,
  // The three stores open, each as it's named, then their orders run in.
  stores: [18.85, 19.7, 20.8],
  // Copacker's Sales page comes up behind them, with every order on it.
  sales: 21.4,
  // The forecast: stock runs down over the days to the day it runs out, the day to order, how many, the sales a
  // stockout would lose, then the order flying to its arrival and filling the season.
  days: [24.1, 25.8],
  runsOut: 25.75,
  orderBy: 26.6,
  howMany: 28.35,
  lost: [30, 31.4],
  // The film cuts to the Restock page's own warning, and back.
  warned: [31.5, 33.5],
  flight: [33.6, 34.5],
  arrives: 34.5,
  // Reorder is pressed and the order writes itself. Then it's sent, and goes off to the supplier.
  press: 36.75,
  lines: [36.98, 37.2, 37.5],
  sent: 39.3,
  paper: 39.85,
  leaves: 41.15,
  // The case fills, closes and is taped.
  bottles: [42.2, 44],
  closes: [44.4, 45],
  tape: [45, 45.4],
  // The labels are ready, each kind is picked, then two land on the carton, on the words "every" and "label".
  packet: 47,
  picked: [49.2, 49.6],
  labels: [50.5, 51],
  wall: 52,
  // The order parts into its three warehouses, each signed as it's named.
  parts: 53.7,
  signs: [53.95, 55, 56.35],
  // What everyone sees of the shipment as it sails.
  updates: [61.6, 63, 64.5],
  // What each cost takes out of sales, and what's left.
  costs: [69, 69.6, 70.2, 70.8],
  kept: 71.65,
  // The agent: asked, connected, doing the job, then planning, ordering and shipping as the voice says so.
  asked: [74.8, 76.6],
  linked: 77,
  works: [79.55, 80, 80.45, 80.9],
  plan: 81.55,
  order: 82.4,
  ship: 83.1,
  alongside: 85.2,
  // The end: the logo lands again, and the tagline arrives word by word.
  landsAgain: 90,
  restocking: 91.85,
  handled: 92.85,
  join: 93.6
} as const

export const sectionAt = (t: number): Section => {
  const found = Object.entries(sections).find(([, { from, to }]) => t >= from && t < to)
  return found ? (found[0] as Section) : "end"
}

// Which set the film is in at a moment, and the moment it plays. They're the film's own, except when the agent works:
// then it cuts back through the forecast, the order and the ship. The forecast itself cuts to the page that warns of it.
export const scene = (t: number): { section: Section; at: number } => {
  const { plan, order, ship, alongside, warned } = moments
  if (t >= warned[0] && t < warned[1]) {
    return { section: "reorder", at: t }
  }
  if (t >= plan && t < order) {
    return { section: "forecast", at: 33.9 + (t - plan) }
  }
  if (t >= order && t < ship) {
    return { section: "reorder", at: 40.5 + (t - order) }
  }
  if (t >= ship && t < alongside) {
    return { section: "voyage", at: 66.3 + (t - ship) }
  }
  return { section: sectionAt(t), at: t }
}
