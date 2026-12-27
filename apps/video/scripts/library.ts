// The sound effects that come from a licensed library: real places, machines, cardboard and paper. The recordings can't be
// handed on, and this repository is public, so they stay where they are and only what's cut from them is written here.
// Set SOUND_LIBRARY to the folder they're in.
import { join } from "node:path"
import type { Excerpt } from "./audio/dsp.ts"

const folder = process.env.SOUND_LIBRARY ?? "E:/Assets/Sound"

// Which recording each is, from which second, and for how many.
const cuts = {
  lamp: [
    "Gen Collection - Vol. 1/Mechanical/Switch/MECHSwtch_Light Switch Heavy Industrial On and_PSE_GEN_DgATd",
    0.08,
    1
  ],
  factory: ["Gen Collection - Vol. 1/Ambience/Industrial/AMBInd_Factory Industrial Ambience_PSE_GEN_xQZ4t", 1, 10],
  warehouse: ["King Collection - Vol. 2/Ambience/Industrial/AMBInd_Industrial Atmosphere_PSE_KCV2_cX3Ov", 2, 10],
  port: [
    "King Collection - Vol. 3/Ambience/Industrial/AMBInd_Industrial Ambience Harbor Loader Crane_PSE_KCV3_K6DeT",
    1,
    10
  ],
  sea: ["King Collection - Watercraft/Boats/BOATWash_100 ft Wooden Schooner Bow Wash Wake_PSE_KCWC_yKohF", 1, 10],
  horn: [
    "King Collection - Watercraft/Boats/BOATShip_Ship Horn RMS Queen Mary Single Blast Deep_PSE_KCWC_2HLul",
    0.3,
    8
  ],
  crane: ["King Collection - Vol. 2/Metal/Impact/METLImpt_Dockyard Crane 01 ST1_PSE_KCV2_nN01W", 0.9, 4],
  truck: [
    "Gen Collection - Vol. 1/Vehicles/Construction/VEHCnst_Forklift Engine Buzz Sound Industrial Machines_PSE_GEN_91TmR",
    2.9,
    2.4
  ],
  parcel: ["Gen Collection - Vol. 1/Foley/Prop/FOLYProp_Cardboard Box Drop on Wood Floor_PSE_GEN_kM8OY", 2.75, 0.9],
  parcels: [
    "Gen Collection - Vol. 1/Destruction/Crash & Debris/DESTRCrsh_Cardboard Boxes Crash Onto Cement_PSE_GEN_OL5JF",
    0,
    2.1
  ],
  flaps: ["Gen Collection - Vol. 1/Foley/Prop/FOLYProp_Cardboard Box Handle Grabs Open Hands_PSE_GEN_dWHoy", 1.8, 1],
  apart: [
    "Gen Collection - Vol. 1/Destruction/Crash & Debris/DESTRCrsh_Cardboard Box Slide Across Floor_PSE_GEN_WOsAv",
    1.95,
    1.4
  ],
  paper: ["Gen Collection - Vol. 1/Objects/Writing/OBJWrite_Paper Single Sheet Grab_PSE_GEN_qEeId", 0, 0.6],
  flying: ["Gen Collection - Vol. 1/Objects/Writing/OBJWrite_Paper Single Sheet Flap_PSE_GEN_fValH", 5.95, 1.7],
  typing: ["King Collection - Vol. 2/Computers/Keyboard & Mouse/CMPTKey_Computer Typing_PSE_KCV2_sq5Nh", 0.35, 2.2],
  click: [
    "Gen Collection - Vol. 1/Computers/Keyboard & Mouse/CMPTKey_Computer Mouse Click Center Button Press_PSE_GEN_xBIEd",
    0,
    0.3
  ]
} as const satisfies Record<string, readonly [string, number, number]>
export type Cut = keyof typeof cuts

export const library = Object.entries(cuts).map(([name, [recording, from, length]]): [string, Excerpt] => [
  name,
  { path: join(folder, "Pro Sound Effects", `${recording}.wav`), from, length }
])
