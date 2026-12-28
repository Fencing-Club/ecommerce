import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/sales")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/sales")) }
})
