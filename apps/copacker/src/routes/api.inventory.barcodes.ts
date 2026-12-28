import { createFileRoute } from "@tanstack/react-router"
import { apiHandlers } from "@/server/http-response"

export const Route = createFileRoute("/api/inventory/barcodes")({
  server: { handlers: apiHandlers(["GET", "POST", "DELETE"], () => import("@/server/http/api/inventory/barcodes")) }
})
