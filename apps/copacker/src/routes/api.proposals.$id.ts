import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/proposals/$id")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/proposals/$id")) }
})
