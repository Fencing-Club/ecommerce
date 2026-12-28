import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/catalogs/$id")({
  server: { handlers: apiHandlers(["DELETE"], () => import("@/server/http/api/catalogs/$id")) }
})
