import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/workspace")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/workspace")) }
})
