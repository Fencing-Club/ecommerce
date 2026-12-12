import { fileURLToPath } from "node:url"
import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig, type Plugin } from "vite"

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * Under `shopify app dev`, the admin loads the dev server through a tunnel: the CLI gives its address (`APP_URL`) and
 * the port to listen on, and live reload goes back through the tunnel too.
 */
const tunnel = process.env.APP_URL ? new URL(process.env.APP_URL) : undefined

/**
 * Gives the Worker the AWS SDK's browser runtime config, which sends with fetch and signs with WebCrypto. Each AWS
 * client maps its Node config to the browser one with package.json's `browser` field, which Vite applies only when
 * building for the browser. The SDK's core already resolves to its browser build in the Worker, and the Node config
 * calls code that build leaves out.
 */
const awsBrowserRuntime: Plugin = {
  name: "aws-sdk-browser-runtime",
  enforce: "pre",
  applyToEnvironment: (environment) => environment.name === "merchant_kit_sync",
  resolveId(source, importer) {
    if (source === "./runtimeConfig" && importer?.includes("/@aws-sdk/")) {
      return this.resolve("./runtimeConfig.browser", importer, { skipSelf: true })
    }
    return null
  }
}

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
    awsBrowserRuntime,
    cloudflare({
      configPath: here("./worker/wrangler.jsonc"),
      persistState: { path: here("./.cloudflare/state") },
      inspectorPort: false,
      remoteBindings: false
    })
  ]
})
