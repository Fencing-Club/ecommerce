/** Decorative Lucide SVG. Give the control or adjacent text the accessible name. */
export function Icon({ src, size = 16 }: { src: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-block",
        flex: "none",
        verticalAlign: "middle",
        width: size,
        height: size,
        backgroundColor: "currentColor",
        forcedColorAdjust: "preserve-parent-color",
        mask: `url("${src}") center / contain no-repeat`
      }}
    />
  )
}
