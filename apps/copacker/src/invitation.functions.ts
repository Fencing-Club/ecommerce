import { createServerFn } from "@tanstack/react-start"
import * as z from "zod/mini"
import { searchParam } from "@/lib/search-param"
import { invitationPage } from "@/server/invitation-page"
import { titleFor } from "@/server/page-result"

export const invitationSearch = z.object({
  token: searchParam(z.string().check(z.maxLength(1024))),
  kind: searchParam(z.string().check(z.maxLength(30))),
  mode: searchParam(z.enum(["signin", "signup"]))
})
export const readInvitation = createServerFn()
  .validator(invitationSearch)
  .handler(async ({ data }) => ({ page: await invitationPage(data), title: await titleFor("auth.invite.title") }))
