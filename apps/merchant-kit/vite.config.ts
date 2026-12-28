import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig, type Plugin } from "vite"
import { checkPublishedSchema } from "./scripts/updateSchema.ts"
import { structuredDataEmail } from "./structuredDataEmail.tsx"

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
const workerBrowserRuntime: Plugin = {
  name: "worker-browser-runtime",
  enforce: "pre",
  applyToEnvironment: (environment) => environment.name === "merchant_kit_sync",
  resolveId(source, importer) {
    // JSON-LD's Node loader imports HTTP and filesystem APIs unavailable in the Worker.
    if (source === "jsonld") {
      return this.resolve("jsonld/dist/jsonld.esm.min.js", importer, { skipSelf: true })
    }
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
    {
      name: "schema-inventory",
      apply: "build",
      async config() {
        if (/\bEMAIL_IDENTITIES\b/.test(readFileSync(here("./worker/wrangler.jsonc"), "utf8"))) {
          throw new Error("Remove the retired email identity binding before building.")
        }
        await checkPublishedSchema(fetch, (message) => console.warn(message))
      }
    },
    structuredDataEmail,
    workerBrowserRuntime,
    cloudflare({
      configPath: here("./worker/wrangler.jsonc"),
      // Production needs these bindings on every release, including updates to other app pages.
      // Shop access stays behind the separate Worker allowlist.
      config:
        process.env.NODE_ENV === "production" || process.env.BLOG_WRITER_BINDINGS === "enabled"
          ? // The Vite plugin appends arrays to the base config, including the shared CHECKS queue.
            () => ({
              ai: { binding: "BLOG_AI" },
              vectorize: [{ binding: "BLOG_VECTORS", index_name: "merchant-kit-blog-articles" }],
              r2_buckets: [{ binding: "BLOG_CONTENT", bucket_name: "merchant-kit-blog-content" }],
              queues: {
                producers: [
                  { binding: "BLOG_JOBS", queue: "merchant-kit-blog-jobs" },
                  ...["fetch", "clean", "embed"].map((stage) => ({
                    binding: "BLOG_" + stage.toUpperCase(),
                    queue: "merchant-kit-blog-" + stage
                  }))
                ],
                consumers: [
                  ...Object.entries({ fetch: 6, clean: 3, embed: 4 }).map(([stage, max_concurrency]) => ({
                    queue: "merchant-kit-blog-" + stage,
                    max_concurrency,
                    max_batch_size: 1,
                    max_retries: 3,
                    dead_letter_queue: "merchant-kit-blog-dead"
                  })),
                  {
                    queue: "merchant-kit-blog-jobs",
                    max_concurrency: 6,
                    max_batch_size: 1,
                    max_retries: 3,
                    dead_letter_queue: "merchant-kit-blog-dead"
                  }
                ]
              }
            })
          : undefined,
      persistState: { path: here("./.cloudflare/state") },
      inspectorPort: false,
      remoteBindings: false
    })
  ]
})
