import { fileURLToPath } from "node:url"
import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig } from "vite"

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * Under `shopify app dev`, the admin loads the dev server through a tunnel: the CLI gives its address and the port to
 * listen on, and live reload goes back through the tunnel too.
 */
const tunnel = process.env.SHOPIFY_APP_URL ? new URL(process.env.SHOPIFY_APP_URL) : undefined

// Builds the embedded admin (index.html and admin/) together with the Worker that serves it (worker/) into dist/, and
// runs both locally with `vite dev`. See docs/development.md.
export default defineConfig({
  root: here("."),
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  server: {
    port: Number(process.env.PORT) || undefined,
    allowedHosts: tunnel ? [tunnel.hostname] : [],
    hmr: tunnel ? { protocol: "wss", host: tunnel.hostname, clientPort: 443 } : undefined
  },
  plugins: [
    cloudflare({
      configPath: here("./worker/wrangler.jsonc"),
      persistState: { path: here("./.cloudflare/state") },
      inspectorPort: false,
      remoteBindings: false
    })
  ]
})
