import { loadFont as loadGeist } from "@remotion/google-fonts/Geist"
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono"

// The film's colors: the landing page's warm paper and ink, and Copacker's orange.
export const brand = {
  paper: "#f1e9dd",
  ink: "#1f1b18",
  orange: "#f04e06",
  danger: "#e5311d",
  success: "#15803d"
}

const geist = loadGeist("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] })
const geistMono = loadGeistMono("normal", { weights: ["500", "600"], subsets: ["latin"] })

export const font = { sans: geist.fontFamily, mono: geistMono.fontFamily }
export const fontsReady = () => Promise.all([geist.waitUntilDone(), geistMono.waitUntilDone()])
