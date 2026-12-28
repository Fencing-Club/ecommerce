import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/logout")({
  server: { handlers: apiHandlers(["POST"], () => import("@/server/http/logout")) }
})
