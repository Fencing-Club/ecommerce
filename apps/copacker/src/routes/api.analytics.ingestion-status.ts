import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/ingestion-status")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/analytics/ingestion-status")) }
})
