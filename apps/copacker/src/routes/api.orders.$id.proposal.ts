import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/orders/$id/proposal")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/orders/$id/proposal")) }
})
