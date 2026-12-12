// App Bridge's types add its elements to the global JSX namespace, which React reads. Preact reads its own, so the
// ones the app uses are added there too. Polaris's types already add theirs to Preact's.
import type { SAppNavAttributes, UISaveBarAttributes } from "@shopify/app-bridge-types"
import type { ComponentChildren, Ref } from "preact"

declare module "preact" {
  namespace JSX {
    interface IntrinsicElements {
      "s-app-nav": SAppNavAttributes
      "ui-save-bar": Omit<UISaveBarAttributes, "children"> & {
        ref?: Ref<UISaveBarElement>
        children?: ComponentChildren
      }
    }
    /** The save bar reads these on its buttons: `variant="primary"` marks Save, and `loading` shows it saving. */
    interface ButtonHTMLAttributes<T extends EventTarget = HTMLButtonElement> {
      variant?: "primary"
      loading?: boolean | ""
    }
  }
}
