import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/supplier-catalog/tracking")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/supplier-catalog/tracking")) }
})
