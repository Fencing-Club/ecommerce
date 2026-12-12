// App Bridge's types add its elements to the global JSX namespace, which React reads. Preact reads its own, so the
// ones the app uses are added there too. Polaris's types already add theirs to Preact's.
import type { SAppNavAttributes } from "@shopify/app-bridge-types"

declare module "preact" {
  namespace JSX {
    interface IntrinsicElements {
      "s-app-nav": SAppNavAttributes
      /** The admin's save bar. Its primary button is Save and its other button is Discard. */
      "ui-save-bar": HTMLAttributes<HTMLElement> & {
        /** Present to ask before discarding. */
        discardconfirmation?: ""
      }
    }
  }
}
