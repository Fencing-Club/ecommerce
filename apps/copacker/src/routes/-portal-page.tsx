import type { ErrorComponentProps } from "@tanstack/react-router"
import type { ReactNode } from "react"
import PortalErrorPage from "@/app/(portal)/error"
import ForbiddenPage from "@/app/(portal)/forbidden"
import type { PageResult } from "@/server/page-result"
import { useRetry } from "./-route-error"

// A portal page: No access when the viewer's role can't open it, or else the page with its data.
export function PortalPage<R extends PageResult<unknown>>({
  result,
  children
}: {
  result: R
  children: (data: Extract<R, { forbidden: false }>["data"]) => ReactNode
}) {
  return result.forbidden ? <ForbiddenPage /> : children(result.data)
}

// A portal page that failed, inside the shell.
export function PortalRouteError({ reset }: ErrorComponentProps) {
  return <PortalErrorPage retry={useRetry(reset)} />
}
