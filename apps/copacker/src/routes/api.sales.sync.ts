import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/sales/sync")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/sales/sync")) }
})
