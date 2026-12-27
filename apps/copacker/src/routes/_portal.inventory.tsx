import { createFileRoute } from "@tanstack/react-router"
import Page from "@/app/(portal)/inventory/page"
import { inventorySearch } from "@/lib/page-search"
import { readInventory } from "@/workspace.functions"
import { pageHead, reloadOnEnter } from "./-page-options"
import { PortalPage, PortalRouteError } from "./-portal-page"

// The tab the URL names opens first.
export const Route = createFileRoute("/_portal/inventory")({
  validateSearch: inventorySearch,
  loader: () => readInventory(),
  shouldReload: reloadOnEnter,
  head: pageHead,
  errorComponent: PortalRouteError,
  component: Screen
})
function Screen() {
  const search = Route.useSearch()
  return <PortalPage result={Route.useLoaderData()}>{(page) => <Page page={page} search={search} />}</PortalPage>
}
