import { defineConfig } from "vitest/config"
import { structuredDataEmail } from "./structuredDataEmail.tsx"

export default defineConfig({
  plugins: [structuredDataEmail],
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
        "shared/rewards.ts",
        "shared/rewardsCheckout.ts",
        "shared/rewardsShipping.ts",
        "shared/rewardsAdmin.ts",
        "shared/rewardsResults.ts",
        "shared/storeFacts.ts",
        "shared/storeFactsSync.ts",
        "shared/storefrontCheck.ts",
        "shared/pageMarkup.ts",
        "shared/jsonSyntax.ts",
        "shared/markupRules.ts",
        "shared/checkPlan.ts",
        "shared/issueReport.ts",
        "shared/issuesApi.ts",
        "shared/trustSignals.ts",
        "shared/trustSignalValues.ts",
        "shared/vacation.ts",
        "extensions/bundle-discount/src/**/*.ts",
        "extensions/rewards-*/src/**/*.ts",
        "extensions/vacation-delivery/src/**/*.ts",
        "extensions/vacation-checkout/src/**/*.ts",
        "extensions/bundle-offer-settings/src/offerDraft.ts",
        "admin/src/offers/offerIndex.ts",
        "admin/src/rewards/{rewardsForm,results,themeRewards}.ts",
        "admin/src/themeFiles.ts",
        "admin/src/structured-data/issues/issueWords.ts",
        "admin/src/trustSignals/{signalRules,storeValues,themeStatus,trustSignalsApi}.ts",
        "extensions/trust-signals-checkout/src/thankYouSignals.ts",
        "worker/src/**/*.ts"
      ]
    }
  }
})
