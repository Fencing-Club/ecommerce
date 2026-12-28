import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"
export const Route = createFileRoute("/api/cli/token")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/api/cli-token")) }
})
