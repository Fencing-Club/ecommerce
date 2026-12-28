import { createServerFn } from "@tanstack/react-start"
import * as z from "zod/mini"
import { searchParam } from "@/lib/search-param"
import { readNewWorkspaceData } from "@/server/new-workspace-page"
import { readOnboardingData } from "@/server/onboarding-page"
import { titleFor } from "@/server/page-result"

export const onboardingSearch = z.object({
  next: searchParam(z.string().check(z.maxLength(4096))),
  invite: searchParam(z.string().check(z.maxLength(1024))),
  kind: searchParam(z.string().check(z.maxLength(30)))
})
export const readOnboarding = createServerFn()
  .validator(onboardingSearch)
  .handler(async ({ data }) => ({ page: await readOnboardingData(data), title: await titleFor("onboarding.title") }))
export const readNewWorkspace = createServerFn().handler(async () => ({
  page: await readNewWorkspaceData(),
  title: await titleFor("onboarding.newWorkspaceTitle")
}))
