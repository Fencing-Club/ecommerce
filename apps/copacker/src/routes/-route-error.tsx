import { type ErrorComponentProps, useRouter } from "@tanstack/react-router"
import ErrorPage from "@/app/error"

// Trying again loads the page afresh before clearing the error; resetting alone would only re-render what failed.
export function useRetry(reset: ErrorComponentProps["reset"]) {
  const router = useRouter()
  return () => {
    void router.invalidate().then(reset)
  }
}

// The router's default: a page that failed outside the portal's shell, or the shell itself. It comes with the first
// page rather than when it's needed, so it still shows when what failed was downloading a page's code.
export function RouteError({ reset }: ErrorComponentProps) {
  return <ErrorPage retry={useRetry(reset)} />
}
