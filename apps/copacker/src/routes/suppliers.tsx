import { createFileRoute } from "@tanstack/react-router"
import Page from "@/app/suppliers/page"
export const Route = createFileRoute("/suppliers")({ component: Page })
