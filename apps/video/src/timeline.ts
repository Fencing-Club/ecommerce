import type { Line } from "./voiceover"

// The film's timeline, in seconds: 94 seconds at 60 fps on a 120 BPM grid, so a beat falls every half second and a bar
// every 2. The world, the words on screen, the score and the sound effects all read their timing from here. Every
// section starts on a beat.
export const fps = 60
export const seconds = 94

export const sections = {
  seller: { from: 0, to: 2.5 },
  listings: { from: 2.5, to: 5 },
  selling: { from: 5, to: 7 },
  soldOut: { from: 7, to: 12 },
  reveal: { from: 12, to: 16 },
  connect: { from: 16, to: 22 },
  forecast: { from: 22, to: 34 },
  reorder: { from: 34, to: 40 },
  packing: { from: 40, to: 44 },
  labels: { from: 44, to: 52 },
  split: { from: 52, to: 56 },
  voyage: { from: 56, to: 66 },
  profit: { from: 66, to: 72 },
  agents: { from: 72, to: 84 },
  stocked: { from: 84, to: 88 },
  end: { from: 88, to: 94 }
} as const

export type Section = keyof typeof sections

// When each voiceover line starts.
export const cues = {
  bestSeller: 0.35,
  sells: 2.6,
  gone: 5.1,
  supplier: 7.65,
  late: 9.55,
  told: 12.95,
  connect: 16.3,
  forecast: 22.4,
  lost: 27.6,
  order: 34.4,
  packing: 40.35,
  amazon: 44.3,
  split: 51,
  voyage: 56.35,
  updates: 62.9,
  profit: 66.4,
  agents: 72.3,
  stocked: 84.5,
  end: 88.55
} as const satisfies Record<Line, number>

// What happens when, in seconds from the film's start.
export const moments = {
  // The lights come up on a day's sales, then on everything in stock, which sells until the last one goes.
  lights: 2.5,
  day: [2.72, 4.35],
  selling: [5.1, 7],
  lastSold: 7,
  // The logo lands, and the shelves fill from where it hits.
  lands: 12,
  // The three stores open, each as it's named, then their orders run in.
  stores: [16.7, 17.6, 18.55],
  // Copacker's Sales page comes up behind them, with every order on it.
  sales: 19,
  // The forecast: stock runs down over the days to the day it runs out, the day to order, how many, the sales a
  // stockout would lose, then the order flying to its arrival and filling the season.
  days: [22.1, 23.8],
  runsOut: 23.75,
  orderBy: 24.85,
  howMany: 26.5,
  lost: [28, 29.4],
  // The film cuts to the Restock page's own warning, and back.
  warned: [29.5, 31.5],
  flight: [31.6, 32.5],
  arrives: 32.5,
  // Reorder is pressed and the order writes itself. Then it's sent, and goes off to the supplier.
  press: 34.75,
  lines: [34.98, 35.2, 35.5],
  sent: 37.5,
  paper: 38,
  leaves: 39.15,
  // The case fills, closes and is taped.
  bottles: [40.2, 42],
  closes: [42.4, 43],
  tape: [43, 43.4],
  // The labels are ready, each kind is picked, then two land on the carton, on the words "every" and "label".
  packet: 45,
  picked: [47.4, 47.9],
  labels: [48.85, 49.4],
  wall: 50,
  // The order parts into its three warehouses, each signed as it's named.
  parts: 51.7,
  signs: [51.95, 53, 54.35],
  // What everyone sees of the shipment as it sails.
  updates: [59.6, 61, 62.5],
  // What each cost takes out of sales, and what's left.
  costs: [67.1, 67.8, 68.5, 69.2],
  kept: 70,
  // The agent: asked, connected, doing the job, then planning, ordering and shipping as the voice says so.
  asked: [72.7, 74.5],
  linked: 75,
  works: [77.9, 78.4, 78.9, 79.4],
  plan: 80.15,
  order: 80.95,
  ship: 81.65,
  alongside: 83.2,
  // The end: the logo lands again, and the tagline arrives word by word.
  landsAgain: 88,
  restocking: 90.05,
  handled: 91.05,
  join: 91.9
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
    return { section: "forecast", at: 31.9 + (t - plan) }
  }
  if (t >= order && t < ship) {
    return { section: "reorder", at: 38.5 + (t - order) }
  }
  if (t >= ship && t < alongside) {
    return { section: "voyage", at: 64.3 + (t - ship) }
  }
  return { section: sectionAt(t), at: t }
}
