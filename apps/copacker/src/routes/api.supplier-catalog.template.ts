import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/supplier-catalog/template")({
  server: { handlers: apiHandlers(["GET"], () => import("@/server/http/api/supplier-catalog/template")) }
})
