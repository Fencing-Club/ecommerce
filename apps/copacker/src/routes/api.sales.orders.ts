import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/sales/orders")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/sales/orders")) }
})
