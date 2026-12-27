import type { ErrorComponentProps } from "@tanstack/react-router"
import AuthError from "@/app/(auth)/error"
import { useRetry } from "./-route-error"

// A page in the sign-in pages' layout that failed, inside that layout.
export function AuthRouteError({ reset }: ErrorComponentProps) {
  return <AuthError retry={useRetry(reset)} />
}
