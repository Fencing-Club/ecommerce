import { render } from "preact"
declare const shopify: import("@shopify/ui-extensions/admin.order-index.selection-action.render").Api
export default function show() {
  const ids = shopify.data.selected.map((item) => item.id.replace(/^gid:\/\/shopify\/Order\//, ""))
  const valid =
    ids.length >= 2 && ids.length <= 20 && new Set(ids).size === ids.length && ids.every((id) => /^\d+$/.test(id))
  render(
    <s-admin-action heading="Merge orders">
      <s-text>
        {valid
          ? "Check these " +
            ids.length +
            " orders in Order Merge before creating a shipment. Nothing changes until you confirm."
          : "Select 2 to 20 different orders in Shopify."}
      </s-text>
      {valid && (
        <s-button slot="primary-action" href={"app:order-merge?orders=" + ids.join(",")}>
          Review selected orders
        </s-button>
      )}
      <s-button slot="secondary-actions" onClick={() => shopify.close()}>
        Cancel
      </s-button>
    </s-admin-action>,
    document.body
  )
}
