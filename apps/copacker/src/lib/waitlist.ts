// What someone joining the waitlist does: sell online, or supply the people who do.
export const waitlistRoles = ["seller", "supplier"] as const
export type WaitlistRole = (typeof waitlistRoles)[number]
