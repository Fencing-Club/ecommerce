import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/callback")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/callback")) }
})
