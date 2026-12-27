import { createFileRoute } from "@tanstack/react-router"
import { AuthScreen } from "@/components/auth/auth-screen"
import { AuthRouteError } from "./-auth-page"
import { authRoute } from "./-page-options"

export const Route = createFileRoute("/_auth/login")({
  ...authRoute("login"),
  errorComponent: AuthRouteError,
  component: Screen
})
function Screen() {
  return <AuthScreen page={Route.useLoaderData().page} />
}
