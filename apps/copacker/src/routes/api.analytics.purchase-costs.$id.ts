import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/purchase-costs/$id")({
  server: {
    handlers: apiHandlers(["GET", "DELETE"], async () =>
      (await import("@/server/inventory-basis-http")).inventoryBasisResource("purchase")
    )
  }
})
