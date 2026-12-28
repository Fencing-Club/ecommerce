import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/shipments/$id/carrier-labels")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/shipments/$id/carrier-labels")) }
})
