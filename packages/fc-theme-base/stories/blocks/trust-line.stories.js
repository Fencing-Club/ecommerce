import { expect } from 'storybook/test';
import { giftCardProduct } from '../fixtures.js';
import { block, loadStylesheet, shop } from '../liquid.js';

// A US shopper paying in dollars, who gets free shipping over Merchant Kit's Rewards minimum.
const usStore = { shop: { ...shop, currency: 'USD' }, cart: { currency: { iso_code: 'USD', symbol: '$' } } };
const canada = { country: { iso_code: 'CA', name: 'Canada', currency: { iso_code: 'CAD', symbol: '$' } } };

/**
 * `blocks/trust-line.liquid`: one line of reassurance through `snippets/ui-trust-line.liquid`, an icon and a short
 * sentence, the free shipping line, which reads the minimum from Merchant Kit's Rewards, or a gift card's email
 * delivery line.
 */
export default {
  title: 'Blocks/Trust line',
  render: block('trust-line', { globals: usStore }),
  args: { content: 'custom', icon: 'users', text: 'Club and team pricing', detail: '' },
  argTypes: {
    content: { control: 'inline-radio', options: ['custom', 'free_shipping', 'gift_delivery'] },
    icon: { control: 'select', options: ['truck', 'package-check', 'users', 'shield-check', 'rotate-ccw', 'badge-check', 'message-circle', 'infinity'] },
  },
};

export const Text = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Club and team pricing')).toBeVisible();
  },
};

/** With a detail, the text reads as a title and the detail follows it. */
export const WithDetail = {
  args: { icon: 'rotate-ccw', text: 'Free returns', detail: '30 days in the US' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Free returns')).toBeVisible();
    await expect(canvas.getByText('30 days in the US')).toBeVisible();
  },
};

export const FreeShipping = {
  args: { content: 'free_shipping', icon: 'truck' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Free US shipping over $375')).toBeVisible();
    await expect(canvas.queryByText('Club and team pricing')).toBeNull();
  },
};

/** Free shipping is US only, so a shopper in Canada sees no line at all. */
export const FreeShippingOutsideTheUs = {
  render: block('trust-line', { globals: { ...usStore, localization: canada } }),
  args: { content: 'free_shipping', icon: 'truck' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent.trim()).toBe('');
  },
};

/**
 * On a gift card, the delivery line says it's emailed right after checkout. With Send as a gift ticked, the detail
 * says it's emailed on the send date instead; the product page story ticks it.
 */
export const GiftCardDelivery = {
  loaders: [loadStylesheet('section-gift-card.css')],
  render: block('trust-line', { globals: { ...usStore, product: giftCardProduct() } }),
  args: { content: 'gift_delivery' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Delivered by email')).toBeVisible();
    await expect(canvas.getByText('Right after checkout')).toBeVisible();
    await expect(canvas.getByText('On your send date, or right after checkout')).not.toBeVisible();
  },
};

/** The delivery line belongs to gift cards, so any other product shows no line at all. */
export const GiftCardDeliveryOnOtherProducts = {
  render: block('trust-line', { globals: { ...usStore, product: { 'gift_card?': false } } }),
  args: { content: 'gift_delivery' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent.trim()).toBe('');
  },
};

/** The infinity icon goes with Never expires on the gift card page. */
export const NeverExpires = {
  args: { icon: 'infinity', text: 'Never expires', detail: 'What’s left carries over to the next order' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Never expires')).toBeVisible();
    await expect(canvas.getByText('What’s left carries over to the next order')).toBeVisible();
  },
};
