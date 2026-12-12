import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "tests/**/*.test.ts",
      "extensions/*/tests/**/*.test.ts",
      "admin/tests/**/*.test.ts",
      "worker/tests/**/*.test.ts"
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "shared/offer.ts",
        "shared/preview.ts",
        "shared/storefrontOffers.ts",
        "shared/vacation.ts",
        "extensions/bundle-discount/src/**/*.ts",
        "extensions/vacation-delivery/src/**/*.ts",
        "extensions/vacation-checkout/src/**/*.ts",
        "extensions/bundle-offer-settings/src/offerDraft.ts",
        "admin/src/offers/offerIndex.ts",
        "worker/src/**/*.ts"
      ]
    }
  }
})
