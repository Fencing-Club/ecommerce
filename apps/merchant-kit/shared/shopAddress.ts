export type ShopAddress = {
  formatted: string[]
  address1: string | null
  address2: string | null
  city: string | null
  provinceCode: string | null
  zip: string | null
  countryCodeV2: string | null
  phone: string | null
}

/** The review and publication checks compare these six address fields by position. Keep empty positions. */
export function shopAddressDetails(address: ShopAddress) {
  return {
    postal: [
      address.address1 ?? "",
      address.address2 ?? "",
      address.city ?? "",
      address.provinceCode ?? "",
      address.zip ?? "",
      address.countryCodeV2 ?? ""
    ],
    lines: address.formatted,
    city: address.city ?? undefined,
    phone: address.phone ?? undefined,
    countryCode: address.countryCodeV2 ?? undefined
  }
}
