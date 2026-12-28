import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/imports/$id/catalog")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/imports/$id/catalog")) }
})
