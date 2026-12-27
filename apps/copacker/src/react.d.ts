import "react"

// Lets a style prop set CSS variables, such as style={{ "--share": "40%" }}.
declare module "react" {
  interface CSSProperties {
    [variable: `--${string}`]: string | number | undefined
  }
}
