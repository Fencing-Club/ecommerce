import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/inventory/status")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/inventory/status")) }
})
