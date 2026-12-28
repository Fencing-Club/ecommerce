import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/shipments/$id/packing-list")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/shipments/$id/packing-list")) }
})
