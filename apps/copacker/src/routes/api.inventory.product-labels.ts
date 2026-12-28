import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/inventory/product-labels")({
  server: { handlers: apiHandlers(["GET", "PATCH"], () => import("@/server/http/api/inventory/product-labels")) }
})
