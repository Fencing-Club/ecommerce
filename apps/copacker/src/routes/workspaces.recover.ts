import { createFileRoute } from "@tanstack/react-router"
import { httpResponse } from "@/server/http-response"

export const Route = createFileRoute("/workspaces/recover")({
  server: {
    handlers: {
      GET: ({ request }) =>
        httpResponse(request, async () => (await import("@/server/workspace-recovery")).recoverWorkspace())
    }
  }
})
