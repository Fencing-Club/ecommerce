import { fileURLToPath } from "node:url"
import { cloudflare } from "@cloudflare/vite-plugin"
import babel from "@rolldown/plugin-babel"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { tesseract } from "./scripts/vite-tesseract.ts"
import { workerStyles } from "./scripts/vite-vanilla-extract.ts"

const appRoot = fileURLToPath(new URL(".", import.meta.url))
export default defineConfig(({ mode }) => ({
  root: mode === "e2e" ? fileURLToPath(new URL("./e2e/runtime", import.meta.url)) : appRoot,
  envDir: appRoot,
  publicDir: fileURLToPath(new URL("./public", import.meta.url)),
  css: { postcss: appRoot },
  server: {
    cors: false,
    allowedHosts: [".local.copacker.ai"],
    watch: { ignored: ["**/e2e/.results/**", "**/e2e/.auth/**", "**/.cloudflare/**"] }
  },
  preview: { cors: false },
  // Match package browser-field mappings to Cloudflare's workerd/browser export conditions. Node's default SSR
  // target mixes AWS's Node runtimeConfig with browser-only exports and fails when an EventBridge client is created.
  ssr: { target: "webworker" },
  environments: {
    client: {
      // The browser's code is split by page: a chunk per page, and one for each set of modules that several pages share.
      // These groups change that in two ways. The first two keep the app out of the public pages, and the last keeps a
      // portal page from needing hundreds of small files, which exhausts Windows loopback sockets in sustained tests.
      //
      // A group takes the modules it matches with everything they import, unless a group with a higher priority has them
      // already, and a page that needs any of a chunk downloads all of it. So a group named after a library, or one for
      // all packages, takes shared pieces such as React with it and ends up on every page. Before adding one, check what
      // the landing page downloads (docs/landing-page.md, Performance).
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                // What every page needs first: React, the router and the error pages.
                { name: "index", tags: ["$initial"], priority: 3 },
                // What the public pages need, still split by the pages that use it, so none of it is in the portal's.
                {
                  name: "site",
                  test: /src[\\/]components[\\/]marketing[\\/]/,
                  entriesAware: true,
                  priority: 2
                },
                // The portal's shell, which every portal page loads.
                { name: "portal", test: /src[\\/]routes[\\/]_portal\.tsx\?tsr-split=component/, priority: 1 }
              ]
            }
          }
        }
      }
    },
    ssr: {
      // A new copy of the Worker reads the whole server file before its first answer. Its source map keeps errors readable.
      build: { minify: "oxc" },
      optimizeDeps: {
        include: ["react", "react-dom", "react-dom/server", "react/jsx-runtime", "react/jsx-dev-runtime"]
      }
    }
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [
    workerStyles(),
    tesseract(),
    cloudflare({
      viteEnvironment: { name: "ssr" },
      experimental: { newConfig: { cfBuildOutput: true } },
      persistState: {
        path: fileURLToPath(new URL(`./.cloudflare/state/${mode === "e2e" ? "e2e" : "development"}`, import.meta.url))
      },
      inspectorPort: false,
      remoteBindings: false
    }),
    tanstackStart({ srcDirectory: mode === "e2e" ? "../../src" : "src", importProtection: { behavior: "error" } }),
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ]
}))
