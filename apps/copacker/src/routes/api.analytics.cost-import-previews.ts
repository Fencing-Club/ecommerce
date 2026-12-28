import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/analytics/cost-import-previews")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/analytics/cost-import-previews")) }
})
