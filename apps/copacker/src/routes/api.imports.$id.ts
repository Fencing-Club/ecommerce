import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/imports/$id")({
  server: { handlers: apiHandlers(["GET", "POST", "PATCH", "DELETE"], () => import("@/server/http/api/imports/$id")) }
})
