import { createServerFn } from "@tanstack/react-start"
import * as z from "zod/mini"
import { partnersSearch } from "@/lib/page-search"
import { pageResult } from "@/server/page-result"
import { partnersPage } from "@/server/partners-page"
export const readPartners = createServerFn()
  .validator(z.pick(partnersSearch, { type: true, q: true }))
  .handler(({ data }) => pageResult(() => partnersPage(data), "partners.page.title"))
