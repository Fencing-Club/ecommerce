// The rules for a shop's sending address, which the Settings page checks as staff type and the Worker checks again.
// See docs/emails.md.

/** The longest name shoppers see an email come from. */
export const maxFromNameLength = 100

/** Whether a From name is safe in an email's From header: not too long, and without quotes, brackets or breaks. */
export const isValidFromName = (fromName: string) =>
  fromName.trim().length <= maxFromNameLength && !/["<>\r\n]/.test(fromName)

/** A mailbox, the part before the @, as the app keeps it. */
export const normalizeMailbox = (mailbox: string) => mailbox.trim().toLowerCase()

/** Whether a mailbox is a plain address part: letters, digits and `.`, `_`, `+` or `-` inside. */
export const isValidMailbox = (mailbox: string) =>
  /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/.test(normalizeMailbox(mailbox))

/** One public mailbox. Exclude display names, header delimiters and template syntax. */
export function publicMailbox(value?: string | null) {
  const mailbox = value?.trim()
  return mailbox &&
    mailbox.length <= 254 &&
    /^[a-z0-9.!#$%&'*+/=?^_~-]+@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+$/i.test(mailbox) &&
    !mailbox.includes("..") &&
    !mailbox.startsWith(".") &&
    !mailbox.includes(".@")
    ? mailbox
    : undefined
}

export type EmailIdentity = {
  replyTo?: string
  showAddress?: boolean
  style?: "monochrome"
  logo?: string
  background?: string
  foreground?: string
  address?: string
  contact?: string
  privacy?: string
}
