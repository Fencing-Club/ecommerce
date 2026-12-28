import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/restock/assign-supplier")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/restock/assign-supplier")) }
})
