import type { CartDeliveryOptionsTransformRunResult, CartInput } from "../generated/api"

/** The pinned option schema has no proven Admin method identity. Restricted rates must be
 * disabled before rollout. Even an exact title or handle match could hide another rate. */
export function cartDeliveryOptionsTransformRun(_input: CartInput): CartDeliveryOptionsTransformRunResult {
  return { operations: [] }
}
