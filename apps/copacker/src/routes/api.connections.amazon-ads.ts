import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/connections/amazon-ads")({
  server: { handlers: apiHandlers(["GET", "POST"], () => import("@/server/http/api/connections/amazon-ads")) }
})
