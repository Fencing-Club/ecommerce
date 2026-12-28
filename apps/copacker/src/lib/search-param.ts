import { catch as fallback, type core, optional } from "zod/mini"

// A param in a page's URL. A value that doesn't fit is dropped, so an old or hand-edited link still opens the page.
//
// Every visitor downloads the search schemas of every route, so they're written with Zod Mini, a fraction of full Zod's
// size. One schema with full Zod among them brings all of it to the landing page.
export function searchParam<T extends core.SomeType>(schema: T) {
  return fallback(optional(schema), undefined)
}
