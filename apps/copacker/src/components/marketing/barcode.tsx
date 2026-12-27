// Bars and gaps of a few units each, `width` units of them, picked from `seed` so each label keeps its own.
function draw(width: number, seed: number) {
  let state = seed
  const next = () => {
    state = (state * 16_807) % 2_147_483_647
    return state
  }
  let x = 0
  let bars = ""
  while (x < width) {
    const bar = 1 + (next() % 4)
    bars += `M${x} 0h${bar}v100h-${bar}z`
    x += bar + 1 + (next() % 3)
  }
  return { x, bars }
}

// A barcode. It scans as nothing.
export function Barcode({ width, seed, className }: { width: number; seed: number; className?: string }) {
  const { x, bars } = draw(width, seed)
  return (
    <svg viewBox={`0 0 ${x} 100`} preserveAspectRatio="none" aria-hidden className={className}>
      <path fill="currentColor" d={bars} />
    </svg>
  )
}
