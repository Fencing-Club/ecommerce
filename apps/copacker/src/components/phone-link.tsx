import { formatPhone, phoneHref } from "@/lib/phone"
import { cn } from "@/lib/utils"

// A phone number that calls it. The number runs left to right in every language: in Urdu, +86 579 8555 1234 would read
// 1234 8555 579 86+. It's apart from common.tsx since formatting a number takes every country's phone rules, which the
// error pages that use common.tsx would otherwise bring to every visitor.
export function PhoneLink({
  number,
  countryCode,
  className
}: {
  number: string
  countryCode?: string
  className?: string
}) {
  return (
    <a dir="ltr" className={cn("tabular-nums", className)} href={phoneHref(number)}>
      {formatPhone(number, countryCode)}
    </a>
  )
}
