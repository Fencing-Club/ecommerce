import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/unit-mappings/$id")({
  server: { handlers: apiHandlers(["GET", "DELETE"], () => import("@/server/http/api/analytics/unit-mappings/$id")) }
})
