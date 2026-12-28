import { cn } from "@/lib/utils"

// The marketing site's measures and type, which its pages share. The frame (./site) sets the colors, gutters and easings
// as CSS variables; the classes below draw on them.

export const frame = cn(
  "light bg-white text-[17px] leading-normal tracking-[-0.006em] text-(--ink) antialiased [color-scheme:light]",
  "[--ink:#17181a] [--mid:#e6eaec] [--orange:#ec5430] [--soft:#55595f] [--steel:#f2f4f5]",
  "[--gap:8px] [--r:24px] max-[861px]:[--gap:6px] max-[861px]:[--r:20px]",
  "[--pad:max(clamp(20px,5vw,72px),calc((100vw-1296px)/2))] [--space:clamp(80px,8.6vw,128px)]",
  // The gutter inside a panel that already stands a gap in from the page's edge, so its words line up with the page's.
  "[--inset:calc(var(--pad)-var(--gap))]",
  "[--focus:var(--ink)] [--out:cubic-bezier(0.16,1,0.3,1)] [--snap:cubic-bezier(0.7,0,0.2,1)]"
)

// The outline a control shows when the keyboard reaches it. Dark and orange grounds set --focus to white.
export const focusLine =
  "focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(--focus) focus-visible:outline-solid"

// Headings: medium weight, set tight. Urdu's Nastaliq needs the room Latin type gives up. Each size brings its own line
// height.
export const heading = "font-medium tracking-[-0.04em] text-balance urdu:leading-[1.6] urdu:tracking-normal"
export const sectionTitle = cn(heading, "text-[clamp(34px,3.4vw,50px)] leading-[1.06]")
export const subTitle = cn(heading, "text-[22px] leading-tight tracking-[-0.025em]")

// A section on the page's white ground, clear of the bar when a link jumps to it.
export const block = "scroll-mt-18 px-(--pad) pt-(--space) max-[861px]:scroll-mt-16"

// The buttons: ink, or quieter on white, or white on a colored ground.
export const cta = cn(
  "inline-flex min-h-12 cursor-pointer items-center justify-center gap-[9px] rounded-xl bg-(--ink) px-5 text-base font-medium whitespace-nowrap text-white transition-colors duration-200 hover:bg-[#3a3d42]",
  focusLine
)
export const ctaQuiet = "bg-(--mid) text-(--ink) hover:bg-[#d8dde0]"
export const ctaLight = "bg-white text-(--ink) hover:bg-[#eceff0]"

// A white card holding a piece of the product, drawn at a size people can read.
export const card = "rounded-2xl bg-white p-5 text-base leading-[1.4] text-(--ink) max-[861px]:p-4"
// The gray panel such cards sit on.
export const tray =
  "min-w-0 rounded-(--r) bg-(--steel) p-[clamp(22px,2.6vw,36px)] max-[861px]:px-4 max-[861px]:pt-[22px] max-[861px]:pb-4"

// Two sections side by side, each a gray panel. Their words share a row, so the pictures under them start level.
export const halves =
  "grid grid-cols-2 gap-x-4 px-(--pad) pt-(--space) max-[1081px]:grid-cols-[minmax(0,1fr)] max-[1081px]:gap-y-4"
export const half = cn(
  tray,
  "row-span-2 grid scroll-mt-18 grid-rows-subgrid content-start gap-y-0 max-[1081px]:block max-[861px]:scroll-mt-16"
)
export const halfPicture = "grid grid-cols-[minmax(0,1fr)] content-stretch pt-[30px]"

// A field people type in, or choose from.
export const field =
  "min-h-[50px] w-full rounded-xl border border-[#84888e] bg-white px-3.5 py-2.5 text-[17px] text-(--ink) placeholder:text-[#6b6e73] focus:border-transparent focus:outline-3 focus:outline-(--orange) focus:outline-solid aria-invalid:border-[#b3200a]"

// A select drawn with the page's own arrow.
export const select =
  "appearance-none bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2216%22%20height=%2216%22%20fill=%22none%22%20stroke=%22%2317181a%22%20stroke-width=%221.8%22%3E%3Cpath%20d=%22m3%206%205%205%205-5%22/%3E%3C/svg%3E')] bg-[position:right_16px_center] bg-no-repeat pe-11 rtl:bg-[position:left_16px_center]"

// Slides up into place as the page loads. It's solid from the first frame, so the first view is complete right away.
export const arrive =
  "motion-safe:animate-in motion-safe:slide-in-from-bottom-[22px] motion-safe:duration-900 motion-safe:ease-(--out) motion-safe:fill-mode-both"

// The maintenance page's dark stage, its orange lit from above, and how its words come in.
export const stage = "dark bg-(--ink) text-foreground [color-scheme:dark]"
// The gradient only fills the words' box, so in Urdu the box reaches past the line to take in Nastaliq's tall letters.
export const lit =
  "bg-[linear-gradient(180deg,#ffb27a_0%,#ff7a2e_45%,#f54a00_100%)] bg-clip-text text-transparent urdu:-my-[0.9em] urdu:py-[0.9em]"
export const rise =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-[0.35em] motion-safe:duration-1000 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:fill-mode-both"
// Like rise, for the words a page opens with, but starting faint rather than hidden, so they show in the page's first
// frame: browsers time a page's largest paint by words like these, and don't count them while they're invisible.
export const lift =
  "motion-safe:animate-in motion-safe:fade-in-30 motion-safe:slide-in-from-bottom-[0.35em] motion-safe:duration-1000 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:fill-mode-both"
