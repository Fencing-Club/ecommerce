import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/inventory/refresh")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/inventory/refresh")) }
})
