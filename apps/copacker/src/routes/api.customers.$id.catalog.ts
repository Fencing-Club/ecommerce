import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/customers/$id/catalog")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/customers/$id/catalog")) }
})
