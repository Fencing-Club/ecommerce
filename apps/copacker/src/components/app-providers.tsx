import { NuqsAdapter } from "nuqs/adapters/tanstack-router"
import { Providers } from "@/components/providers"

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <NuqsAdapter>{children}</NuqsAdapter>
    </Providers>
  )
}
