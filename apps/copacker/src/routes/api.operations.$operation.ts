import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"
export const Route = createFileRoute("/api/operations/$operation")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/operation")) }
})
