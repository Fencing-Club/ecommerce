import { readAuthPage } from "@/auth.functions"
import { type AuthPageKind, type AuthSearch, authSearch } from "@/lib/auth-pages"
import { pageTitle } from "@/lib/page-title"

// What page routes share before their page renders: its title, when it loads again and what it loads. The router needs
// every route's options to start, so every visitor downloads this file and what it imports. Nothing here may import a
// component: those are in `-portal-page.tsx` and `-auth-page.tsx`, which load with the pages that use them.

// A page's document title, from the title its loader read in the viewer's language. Without loaded data, such as on
// Not found, the document's own title stays.
export function pageHead({ loaderData }: { loaderData?: { title: string } }) {
  return { meta: loaderData ? [{ title: pageTitle(loaderData.title) }] : [] }
}

// For a page that reads some of its search itself, so one loaded result serves several URLs: opening the page again
// always loads it, as a new URL would. Its age alone can't say so: a page rendered on the server carries the server's
// clock, and one ahead of the browser's makes it look fresh. Changing the search while on the page loads nothing.
export function reloadOnEnter({ cause }: { cause: "preload" | "enter" | "stay" }) {
  return cause === "enter" ? true : undefined
}

// What the sign-in pages share: their search, loader and title. Each route names its component itself, since the build
// only gives a page a chunk of its own when `component` is written in the route file.
export function authRoute(kind: AuthPageKind) {
  return {
    validateSearch: authSearch,
    loaderDeps: ({ search }: { search: AuthSearch }) => search,
    loader: ({ deps }: { deps: AuthSearch }) => readAuthPage({ data: { kind, query: deps } }),
    head: pageHead
  }
}
