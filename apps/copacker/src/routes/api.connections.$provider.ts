import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/connections/$provider")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/connections/$provider")) }
})
