// The Settings page's calls to the app's Worker: the shop's sending domain, its DNS records and the address its
// email comes from. See docs/emails.md.
import { request } from "../../../shared/adminApi"
import type { StoreBrand } from "../../../shared/emailColors"
import type { EmailIdentity } from "../../../shared/sender"
import type { AdminApi } from "../adminApi"
import { callWorker, sendJson, workerJson } from "../workerApi"

/** Resend's word on a domain or one of its records. */
export type DomainStatus = "not_started" | "pending" | "verified" | "failed" | "temporary_failure"

export type DnsRecord = {
  record: string
  name: string
  type: string
  value: string
  priority?: number
  status: DomainStatus
}

export type Sender = { resendDomainId: string; domain: string; verified: boolean; fromName: string; mailbox: string }

export type SendingDomain = { sender: Sender; status: DomainStatus; records: DnsRecord[] }

/** The shop's sending domain with its DNS records, or null when it has none. */
export const loadSendingDomain = (api: AdminApi) => workerJson<SendingDomain | null>(api, "/api/sender")

export const addSendingDomain = (api: AdminApi, domain: string) =>
  workerJson<SendingDomain>(api, "/api/sender", sendJson("POST", { domain }))

/** Asks for the domain's DNS records to be checked again. The check finishes in the background. */
export const checkSendingDomain = (api: AdminApi, id: string) =>
  workerJson<SendingDomain>(api, "/api/sender/verify", { method: "POST", headers: { "x-sender-id": id } })

export async function removeSendingDomain(api: AdminApi, id: string) {
  await callWorker(api, "/api/sender", { method: "DELETE", headers: { "x-sender-id": id } })
}

export const saveSenderIdentity = (
  api: AdminApi,
  identity: { fromName: string; mailbox: string; resendDomainId: string }
) => workerJson<Sender>(api, "/api/sender", sendJson("PUT", identity))

const shopNameQuery = `#graphql
  query ShopName {
    shop {
      name
      contactEmail
    }
  }
`

/** The shop's name, which emails come from when staff set no name of their own. */
export async function fetchShopContacts(api: AdminApi) {
  const { shop } = await request<{ shop: { name: string; contactEmail: string | null } }>(api.query, shopNameQuery)
  return shop
}

export type Branding = { profile: EmailIdentity; revision: string | null; store: StoreBrand }
export type Readiness = { defaultSender: string; delayed: string[] }
export const loadBranding = (api: AdminApi) => workerJson<Branding>(api, "/api/sender/branding")
export const refreshBranding = (api: AdminApi) => workerJson<Branding>(api, "/api/sender/branding", { method: "POST" })
export const loadReadiness = (api: AdminApi) => workerJson<Readiness>(api, "/api/sender/readiness")
export const saveBranding = (api: AdminApi, profile: EmailIdentity, revision: string | null) =>
  workerJson<Branding>(api, "/api/sender/branding", sendJson("PUT", { ...profile, revision }))
