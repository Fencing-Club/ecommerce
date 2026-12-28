import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/imports/$id/save")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/imports/$id/save")) }
})
