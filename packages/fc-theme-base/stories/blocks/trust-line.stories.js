import { expect } from 'storybook/test';
import { block } from '../liquid.js';

// A US shopper paying in dollars, who gets free shipping over the theme's minimum.
const usStore = { shop: { currency: 'USD' }, cart: { currency: { iso_code: 'USD', symbol: '$' } } };
const canada = { country: { iso_code: 'CA', name: 'Canada', currency: { iso_code: 'CAD', symbol: '$' } } };

/**
 * `blocks/trust-line.liquid`: one line of reassurance through `snippets/ui-trust-line.liquid`, an icon and a short
 * sentence, or the free shipping line, which reads the cart's minimum from Theme settings > Cart.
 */
export default {
  title: 'Blocks/Trust line',
  render: block('trust-line', { globals: usStore }),
  args: { content: 'custom', icon: 'users', text: 'Club and team pricing', detail: '' },
  argTypes: {
    content: { control: 'inline-radio', options: ['custom', 'free_shipping'] },
    icon: { control: 'select', options: ['truck', 'package-check', 'users', 'shield-check', 'rotate-ccw', 'badge-check', 'message-circle'] },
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
