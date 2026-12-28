import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/depletions")({
  server: {
    handlers: apiHandlers(["GET", "POST"], async () =>
      (await import("@/server/inventory-basis-http")).inventoryBasisCollection("depletion")
    )
  }
})
