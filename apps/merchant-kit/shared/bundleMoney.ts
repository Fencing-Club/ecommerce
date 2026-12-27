export type Money = { amount: number; currencyCode: string }

// Keep currency precision available in the Function runtime, where Intl isn't available.
const wholeUnit = new Set("BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF".split(" "))
const thousandth = new Set("BHD IQD JOD KWD LYD OMR TND".split(" "))

export function currencyPrecision(currency: string) {
  if (wholeUnit.has(currency)) {
    return 0
  }
  return thousandth.has(currency) ? 3 : 2
}

/** Round positive amounts once after conversion, including a half-unit lost to floating-point arithmetic. */
export function bundleUnits(amount: number, scale: number) {
  return Math.round(amount * scale * (1 + Number.EPSILON))
}
