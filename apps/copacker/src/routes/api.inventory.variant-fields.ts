import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/inventory/variant-fields")({
  server: { handlers: apiHandlers(["PATCH"], () => import("@/server/http/api/inventory/variant-fields")) }
})
