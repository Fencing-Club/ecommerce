import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/inventory/location-groups")({
  server: {
    handlers: apiHandlers(["GET", "POST", "DELETE"], () => import("@/server/http/api/inventory/location-groups"))
  }
})
