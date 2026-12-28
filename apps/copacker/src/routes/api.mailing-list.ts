import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/mailing-list")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/mailing-list")) }
})
