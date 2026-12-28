import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/amazon/allocations")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/analytics/amazon/allocations")) }
})
