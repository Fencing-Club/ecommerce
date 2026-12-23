// Shopify's ID for a product variant, such as gid://shopify/ProductVariant/1. It's apart from the schemas in shopify.ts
// for code every page downloads, such as a link's search params, which can't afford full Zod.
export const variantIdPattern = /^gid:\/\/shopify\/ProductVariant\/\d+$/
