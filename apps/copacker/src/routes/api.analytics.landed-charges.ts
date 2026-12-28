import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/landed-charges")({
  server: { handlers: apiHandlers(["GET", "POST"], () => import("@/server/http/api/analytics/landed-charges")) }
})
