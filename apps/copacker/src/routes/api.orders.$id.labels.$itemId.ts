import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/orders/$id/labels/$itemId")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/orders/$id/labels/$itemId")) }
})
