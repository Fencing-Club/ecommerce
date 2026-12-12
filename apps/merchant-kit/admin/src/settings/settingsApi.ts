// The Settings page's calls to the app's Worker: the shop's sending domain, its DNS records and the address its
// email comes from. See docs/emails.md.
import { request } from "../../../shared/adminApi"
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

export type Sender = { domain: string; verified: boolean; fromName: string; mailbox: string }

export type SendingDomain = { sender: Sender; status: DomainStatus; records: DnsRecord[] }

/** The shop's sending domain with its DNS records, or null when it has none. */
export const loadSendingDomain = (api: AdminApi) => workerJson<SendingDomain | null>(api, "/api/sender")

export const addSendingDomain = (api: AdminApi, domain: string) =>
  workerJson<SendingDomain>(api, "/api/sender", sendJson("POST", { domain }))

/** Asks for the domain's DNS records to be checked again. The check finishes in the background. */
export const checkSendingDomain = (api: AdminApi) =>
  workerJson<SendingDomain>(api, "/api/sender/verify", { method: "POST" })

export async function removeSendingDomain(api: AdminApi) {
  await callWorker(api, "/api/sender", { method: "DELETE" })
}

export const saveSenderIdentity = (api: AdminApi, identity: { fromName: string; mailbox: string }) =>
  workerJson<Sender>(api, "/api/sender", sendJson("PUT", identity))

const shopNameQuery = `#graphql
  query ShopName {
    shop {
      name
    }
  }
`

/** The shop's name, which emails come from when staff set no name of their own. */
export async function fetchShopName(api: AdminApi) {
  const { shop } = await request<{ shop: { name: string } }>(api.query, shopNameQuery)
  return shop.name
}
