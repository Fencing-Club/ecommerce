import { expect, waitFor } from 'storybook/test';
import { snippet } from '../liquid.js';

// The store's rewards: a gift at $175 and at $275, and free US shipping at $375.
const gift = (name, minimum) => ({ name: { value: name }, minimum_total: { value: minimum }, available: { value: true } });
const storeGifts = [gift('Point protectors', 175), gift('Journal', 275)];
const sentence = 'Point protectors at $175, journal at $275, free US shipping at $375.';

/**
 * `snippets/ui-reward-progress.liquid`: how far a total is from the store's free gifts and free US shipping, in the
 * product page's buy box, the cart drawer and the cart page. `total` is the total in cents, `country` the shopper's
 * country and `gifts` the Cart gift entries.
 */
const meta = {
  title: 'Components/Reward progress',
  render: snippet('ui-reward-progress', {
    globals: ({ total, country = 'US', gifts = storeGifts }) => ({
      shop: { currency: 'USD', metaobjects: { cart_gift: { values: gifts } } },
      settings: { cart_free_shipping_threshold: 375 },
      localization: { country: { iso_code: country } },
      cart: { total_price: total, item_count: 1, items: [{}], currency: { iso_code: 'USD', symbol: '$' } },
    }),
  }),
  decorators: [(story) => `<div style="max-width: 46.4rem">${story()}</div>`],
  args: { total: 4000 },
};
export default meta;

/** Short of the first gift: each stop's amount sits over its reward's name. */
export const Start = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135.00 to unlock a free gift')).toBeVisible();
    for (const name of ['$175', 'Point protectors', '$275', 'Journal', '$375', 'Free US shipping']) {
      await expect(canvas.getByText(name)).toBeVisible();
    }
    // Screen readers get every reward in one sentence.
    await expect(canvas.getByText(sentence)).toBeInTheDocument();
  },
};

/** Past the first gift: the message points at the next one, without naming it. */
export const GiftUnlocked = {
  args: { total: 20000 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $75.00 to unlock a free gift')).toBeVisible();
  },
};

export const NearFreeShipping = {
  args: { total: 30000 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $75.00 to unlock free US shipping')).toBeVisible();
  },
};

export const AllUnlocked = {
  args: { total: 40000 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Every reward unlocked')).toBeVisible();
  },
};

/** The cart drawer's version: a band across the drawer, under its header. */
export const Band = {
  args: { total: 30000, surface: 'band' },
  decorators: [(story) => `<div style="max-width: 52rem">${story()}</div>`],
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $75.00 to unlock free US shipping')).toBeVisible();
    await expect(canvas.getByText('Free US shipping')).toBeVisible();
  },
};

/** Under 400px wide, as on a phone, only the amounts show under the track and the sentence names every reward. */
export const Narrow = {
  decorators: [(story) => `<div style="max-width: 34.3rem">${story()}</div>`],
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText('Journal')).not.toBeVisible());
    await expect(canvas.getByText('$275')).toBeVisible();
    await expect(canvas.getByText(sentence)).toBeVisible();
  },
};

/** A tier with several gifts to choose from reads Free gift. */
export const GiftChoice = {
  args: { gifts: [gift('Club socks', 175), gift('Training towel', 175), gift('Journal', 275)] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Free gift')).toBeVisible();
    await expect(canvas.getByText('A free gift at $175, journal at $275, free US shipping at $375.')).toBeInTheDocument();
  },
};

/** Free shipping is US only, so a shopper elsewhere sees only the gifts. */
export const OutsideTheUs = {
  args: { country: 'CA' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135.00 to unlock a free gift')).toBeVisible();
    await expect(canvas.getByText('$275')).toBeVisible();
    await expect(canvas.queryByText('Free US shipping')).toBeNull();
    await expect(canvas.queryByText('$375')).toBeNull();
  },
};
