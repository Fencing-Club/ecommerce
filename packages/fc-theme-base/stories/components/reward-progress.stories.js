import { expect, screen, waitFor } from 'storybook/test';
import { snippet } from '../liquid.js';

// The store's rewards: a gift at $175 and at $275, and free US shipping at $375. `items` is how many items the gift
// holds: point protectors come as a set of 3.
const gift = (name, minimum, items = null) => ({ name: { value: name }, minimum_total: { value: minimum }, available: { value: true }, item_count: { value: items } });
const storeGifts = [gift('Point Protectors', 175, 3), gift('Journal', 275)];
const sentence = 'Point Protectors at $175, Journal at $275, Free US shipping at $375.';

const tooltip = () => screen.getByRole('tooltip', { hidden: true });
// The markers are hidden from screen readers, which read the sentence instead, so they're found by their tooltip.
const markers = (canvasElement) => [...canvasElement.querySelectorAll('[data-tooltip]')];

/**
 * `snippets/ui-reward-progress.liquid`: how far a total is from the store's free gifts and free US shipping, in the
 * product page's buy box, the cart drawer and the cart page. Hovering a marker names its reward. `total` is the total
 * in cents, `country` the shopper's country and `gifts` the Cart gift entries. Without a `total`, it counts the cart:
 * `cart_total` with its `items`.
 */
const meta = {
  title: 'Components/Reward progress',
  render: snippet('ui-reward-progress', {
    globals: ({ total, cart_total = total, items = [{}], country = 'US', gifts = storeGifts }) => ({
      shop: { currency: 'USD', metaobjects: { cart_gift: { values: gifts } } },
      settings: { cart_free_shipping_threshold: 375 },
      localization: { country: { iso_code: country } },
      cart: { total_price: cart_total, item_count: items.length, items, currency: { iso_code: 'USD', symbol: '$' } },
    }),
  }),
  decorators: [(story) => `<div style="max-width: 46.4rem; padding-top: 4rem">${story()}</div>`],
  args: { total: 4000 },
};
export default meta;

/** Short of the first gift, a set of 3: the message names it, each stop's amount sits under its marker, and hovering a
 * marker names its reward. */
export const Start = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('Add $135 to unlock free Point Protectors')).toBeVisible();
    for (const amount of ['$175', '$275', '$375']) await expect(canvas.getByText(amount)).toBeVisible();
    // Screen readers get every reward in one sentence.
    await expect(canvas.getByText(sentence)).toBeInTheDocument();

    const [protectors, , shipping] = markers(canvasElement);
    await userEvent.hover(protectors);
    await waitFor(() => expect(tooltip()).toBeVisible());
    await expect(tooltip()).toHaveTextContent('Point Protectors');
    await userEvent.hover(shipping);
    await waitFor(() => expect(tooltip()).toHaveTextContent('Free US shipping'));
    await userEvent.unhover(shipping);
    await waitFor(() => expect(tooltip()).not.toBeVisible());
  },
};

/** Past the first gift: the message names the next one, a single item. */
export const GiftUnlocked = {
  args: { total: 20000 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $75 to unlock a free Journal')).toBeVisible();
  },
};

export const NearFreeShipping = {
  args: { total: 30000 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $75 to unlock free US shipping')).toBeVisible();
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
    await expect(canvas.getByText('Add $75 to unlock free US shipping')).toBeVisible();
    await expect(canvas.getByText(sentence)).toBeInTheDocument();
  },
};

/** A tier with two or three gifts to choose from names them as a choice, three with a serial comma. */
export const GiftChoice = {
  args: { gifts: [gift('Club Socks', 175), gift('Point Tape', 175), gift('Grip Tape', 175), gift('Journal', 275)] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('Add $135 to unlock a free gift: Club Socks, Point Tape, or Grip Tape')).toBeVisible();
    await expect(canvas.getByText('Club Socks, Point Tape, or Grip Tape at $175, Journal at $275, Free US shipping at $375.')).toBeInTheDocument();
    await userEvent.hover(markers(canvasElement)[0]);
    await waitFor(() => expect(tooltip()).toHaveTextContent('Club Socks, Point Tape, or Grip Tape'));
  },
};

/** From four gifts on, a tier says how many there are, so the message and tooltip stay short. */
export const ManyGifts = {
  args: { gifts: ['Club Socks', 'Point Tape', 'Grip Tape', 'Body Cord Bag'].map((name) => gift(name, 175)).concat(gift('Journal', 275)) },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('Add $135 to unlock a choice of 4 free gifts')).toBeVisible();
    await expect(canvas.getByText('Choice of 4 gifts at $175, Journal at $275, Free US shipping at $375.')).toBeInTheDocument();
    await userEvent.hover(markers(canvasElement)[0]);
    await waitFor(() => expect(tooltip()).toHaveTextContent('Choice of 4 gifts'));
  },
};

/** Free shipping is US only, so a shopper elsewhere sees only the gifts. */
export const OutsideTheUs = {
  args: { country: 'CA' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135 to unlock free Point Protectors')).toBeVisible();
    await expect(canvas.getByText('Point Protectors at $175, Journal at $275.')).toBeInTheDocument();
    await expect(canvas.queryByText('$375')).toBeNull();
  },
};

// A gift card line in the cart, $100 unless given.
const giftCard = (price = 10000) => ({ final_line_price: price, product: { 'gift_card?': true } });
const gear = (price) => ({ final_line_price: price, product: {} });

/** Gift cards earn no gifts, which ship with the order: with a $100 gift card in a $220 cart, $120 counts toward them. */
export const GiftCardInCart = {
  args: { total: null, cart_total: 22000, items: [giftCard(), gear(12000)] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $55 to unlock free Point Protectors')).toBeVisible();
  },
};

/** Gift cards still count toward free shipping, as at checkout: $300 of gear and a $100 gift card unlock everything. */
export const GiftCardTowardShipping = {
  args: { total: null, cart_total: 40000, items: [giftCard(), gear(30000)] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Every reward unlocked')).toBeVisible();
  },
};

/** A cart of only gift cards ships nothing, so it shows no rewards. */
export const OnlyGiftCards = {
  args: { total: null, cart_total: 10000, items: [giftCard()] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent.trim()).toBe('');
  },
};
