import { createFileRoute } from "@tanstack/react-router"
import * as z from "zod/mini"
import { AppProviders } from "@/components/app-providers"
import { WorkspacePicker } from "@/components/workspace-picker"
import { searchParam } from "@/lib/search-param"
import { readWorkspaces } from "@/workspace-recovery.functions"
import { pageHead } from "./-page-options"

export const Route = createFileRoute("/workspaces/")({
  // ?unavailable=1: the workspace that was open is gone.
  validateSearch: z.object({ unavailable: searchParam(z.literal("1")) }),
  loader: () => readWorkspaces(),
  head: pageHead,
  component: Screen
})

function Screen() {
  const { workspaces } = Route.useLoaderData()
  const { unavailable } = Route.useSearch()
  return (
    <AppProviders>
      <WorkspacePicker workspaces={workspaces} unavailable={unavailable === "1"} />
    </AppProviders>
  )
}
