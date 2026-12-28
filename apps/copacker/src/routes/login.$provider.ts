import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/login/$provider")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/login/$provider")) }
})
