import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/product-images")({
  server: { handlers: apiHandlers(["GET", "POST"], () => import("@/server/http/api/product-images")) }
})
