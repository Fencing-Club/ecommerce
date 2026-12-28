import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/products/without-supplier")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/products/without-supplier")) }
})
