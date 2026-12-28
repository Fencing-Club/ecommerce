import { createFileRoute } from "@tanstack/react-router"
export const Route = createFileRoute("/api/cli/transfers/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) =>
        (await import("@/server/operation-transfers")).cliTransfer(request, params.id),
      PUT: async ({ request, params }) => (await import("@/server/operation-transfers")).cliTransfer(request, params.id)
    }
  }
})
