import { expect, screen, waitFor } from 'storybook/test';
import { snippet } from '../liquid.js';

// Merchant Kit's Rewards copy, as the storefront-rewards app metafield holds it: free shipping at $375 in the US and
// these gift tiers. `count` is how many items a gift holds: point protectors come as a set of 3. `rules` adds a tier's
// own amounts in other currencies, dates and customer rule, which copy saved before them leaves out.
const gift = (name, count = 1) => ({ id: name, type: 'custom', name, image: null, description: '', count, value: null });
const soldOut = (custom) => ({ ...custom, available: false });
const tier = (minimum, ...gifts) => ({ id: `t${minimum}`, minimum, attribute: `Free gift at $${minimum}`, gifts });
const ruled = (rules, minimum, ...gifts) => ({ ...tier(minimum, ...gifts), ...rules });
const rewardsShop = (tiers, counting = null) => ({
  currency: 'USD',
  metafields: {
    'app--459324915713': {
      'storefront-rewards': {
        value: {
          freeShipping: { startsAt: null, endsAt: null, customers: null, minimums: [{ minimum: 375, countries: ['US'] }] },
          gifts: { startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, counting, tiers },
        },
      },
    },
  },
});
// The store's collections a counting rule names, as Liquid gives a product's collections.
const sale = { id: 450123456789, handle: 'sale', title: 'Sale' };
const weapons = { id: 450123456791, handle: 'weapons', title: 'Weapons' };
const uniforms = { id: 450123456792, handle: 'uniforms', title: 'Uniforms' };
// A counting rule as the copy holds it, with its collections' IDs as text.
const counting = (mode, ...collections) => ({ mode, collections: collections.map((collection) => ({ ...collection, id: String(collection.id) })) });
// A cart line worth `price` cents, in the given collections, and a gift card line, $100 unless given.
const gear = (price, collections = []) => ({ original_line_price: price, final_line_price: price, properties: {}, product: { collections } });
const giftCard = (price = 10000) => ({ ...gear(price), product: { 'gift_card?': true } });
const storeTiers = [tier(175, gift('Point Protectors', 3)), tier(275, gift('Journal'))];
const sentence = 'Point Protectors at $175, Journal at $275, Free US shipping at $375.';
const countingNote = /count toward free gifts/;

const tooltip = () => screen.getByRole('tooltip', { hidden: true });
// The markers are hidden from screen readers, which read the sentence instead, so they're found by their tooltip.
const markers = (canvasElement) => [...canvasElement.querySelectorAll('[data-tooltip]')];

/**
 * `snippets/ui-reward-progress.liquid`: how far a total is from the store's free gifts and free US shipping, in the
 * product page's buy box, the cart drawer and the cart page. Hovering a marker names its reward. `total` is the total
 * in cents, `country` the shopper's country, `tiers` the Rewards copy's gift tiers and `rule` what counts toward them.
 * Without a `total`, it counts the cart: `cart_total` with its `items`, in `currency`. `tags` signs in a customer
 * with those tags.
 */
const meta = {
  title: 'Components/Reward progress',
  render: snippet('ui-reward-progress', {
    globals: ({ total, cart_total = total, items = [gear(cart_total)], country = 'US', tiers = storeTiers, rule = null, currency = 'USD', tags }) => ({
      shop: rewardsShop(tiers, rule),
      localization: { country: { iso_code: country } },
      cart: { total_price: cart_total, item_count: items.length, items, currency: { iso_code: currency, symbol: '$' } },
      ...(tags && { customer: { tags } }),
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
  args: { tiers: [tier(175, gift('Club Socks'), gift('Point Tape'), gift('Grip Tape')), tier(275, gift('Journal'))] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('Add $135 to unlock a free gift: Club Socks, Point Tape, or Grip Tape')).toBeVisible();
    await expect(canvas.getByText('Club Socks, Point Tape, or Grip Tape at $175, Journal at $275, Free US shipping at $375.')).toBeInTheDocument();
    await userEvent.hover(markers(canvasElement)[0]);
    await waitFor(() => expect(tooltip()).toHaveTextContent('Club Socks, Point Tape, or Grip Tape'));
  },
};

/** From four gifts on, a tier says how many there are, so the message and tooltip stay short. */
export const ManyGifts = {
  args: { tiers: [tier(175, ...['Club Socks', 'Point Tape', 'Grip Tape', 'Body Cord Bag'].map((name) => gift(name))), tier(275, gift('Journal'))] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('Add $135 to unlock a choice of 4 free gifts')).toBeVisible();
    await expect(canvas.getByText('Choice of 4 gifts at $175, Journal at $275, Free US shipping at $375.')).toBeInTheDocument();
    await userEvent.hover(markers(canvasElement)[0]);
    await waitFor(() => expect(tooltip()).toHaveTextContent('Choice of 4 gifts'));
  },
};

/** Free shipping follows the free rate's zones, here the US only, so a shopper elsewhere sees only the gifts. */
export const OutsideTheUs = {
  args: { country: 'CA' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135 to unlock free Point Protectors')).toBeVisible();
    await expect(canvas.getByText('Point Protectors at $175, Journal at $275.')).toBeInTheDocument();
    await expect(canvas.queryByText('$375')).toBeNull();
  },
};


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

// The Pen's Rewards / Storefront / Items that don't count board: a $189 jacket that counts and a $64 mask from Sale
// that doesn't.
const jacket = gear(18900);
const saleMask = gear(6400, [sale]);
const boardTiers = [tier(175, gift('Club Socks'), gift('Training Towel')), tier(275, gift('Journal'), gift('Point Protectors', 3))];

/**
 * Sale items don't count toward gifts, so the bar counts $189 of the $253 cart and a note under the message says why.
 * Free shipping still counts the whole cart.
 */
export const ItemsThatDontCount = {
  args: { total: null, cart_total: 25300, items: [jacket, saleMask], tiers: boardTiers, rule: counting('except', sale) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $86 to unlock a free gift: Journal or Point Protectors')).toBeVisible();
    await expect(canvas.getByText("Sale items don't count toward free gifts.")).toBeVisible();
    await expect(canvas.getByText('Club Socks or Training Towel at $175, Journal or Point Protectors at $275, Free US shipping at $375.')).toBeInTheDocument();
  },
};

/** Only products in some collections count: a $120 foil does and $20 socks don't, and the note names the collections. */
export const OnlySomeItemsCount = {
  args: { total: null, cart_total: 14000, items: [gear(12000, [weapons]), gear(2000)], rule: counting('only', weapons, uniforms) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $55 to unlock free Point Protectors')).toBeVisible();
    await expect(canvas.getByText('Only Weapons and Uniforms items count toward free gifts.')).toBeVisible();
  },
};

/** With a counting rule but nothing from Sale in the cart, every line counts and no note shows. */
export const EveryItemCounts = {
  args: { total: null, cart_total: 25300, items: [jacket, gear(6400)], rule: counting('except', sale) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $22 to unlock a free Journal')).toBeVisible();
    await expect(canvas.queryByText(countingNote)).toBeNull();
  },
};

/**
 * A cart in Canadian dollars compares its total with a tier's own CAD amount and shows that amount. Liquid can't
 * convert, so a tier without a CAD amount and free shipping, set in US dollars, don't show. Stories print every amount
 * with a dollar sign.
 */
export const OwnCurrencyAmount = {
  args: {
    total: null,
    cart_total: 20000,
    currency: 'CAD',
    tiers: [ruled({ amounts: { CAD: 250, EUR: 160 } }, 175, gift('Point Protectors', 3)), tier(275, gift('Journal'))],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $50 to unlock free Point Protectors')).toBeVisible();
    await expect(canvas.getByText('$250')).toBeVisible();
    await expect(canvas.getByText('Point Protectors at $250.')).toBeInTheDocument();
    for (const amount of ['$175', '$275', '$375']) await expect(canvas.queryByText(amount)).toBeNull();
  },
};

/** A tier runs only within its own dates: one that ended and one that hasn't started yet don't show. */
export const TierOutsideItsDates = {
  args: {
    tiers: [
      ruled({ startsAt: null, endsAt: '2020-01-01T00:00:00Z' }, 175, gift('Point Protectors', 3)),
      tier(275, gift('Journal')),
      ruled({ startsAt: '2999-01-01T00:00:00Z', endsAt: null }, 325, gift('Club Socks')),
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $235 to unlock a free Journal')).toBeVisible();
    await expect(canvas.getByText('Journal at $275, Free US shipping at $375.')).toBeInTheDocument();
    for (const amount of ['$175', '$325']) await expect(canvas.queryByText(amount)).toBeNull();
  },
};

const membersTiers = [ruled({ customers: { match: 'any', tags: ['Club member'] } }, 175, gift('Point Protectors', 3)), tier(275, gift('Journal'))];

/** A tier for customers tagged Club member, on top of the gifts' own rule, doesn't show to a guest. */
export const TierForMembers = {
  args: { tiers: membersTiers },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $235 to unlock a free Journal')).toBeVisible();
    await expect(canvas.queryByText('$175')).toBeNull();
  },
};

/** A signed-in Club member sees the members' tier. */
export const TierForMembersSignedIn = {
  args: { tiers: membersTiers, tags: ['Club member'] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135 to unlock free Point Protectors')).toBeVisible();
    await expect(canvas.getByText(sentence)).toBeInTheDocument();
  },
};

/**
 * A custom gift whose tracked stock ran out isn't offered, as a sold-out product gift isn't: the first tier names only
 * the towel, and the second, whose only gift ran out, doesn't show.
 */
export const CustomGiftOutOfStock = {
  args: { tiers: [tier(175, soldOut(gift('Club Socks')), gift('Training Towel')), tier(275, soldOut(gift('Journal')))] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135 to unlock a free Training Towel')).toBeVisible();
    await expect(canvas.getByText('Training Towel at $175, Free US shipping at $375.')).toBeInTheDocument();
    await expect(canvas.queryByText('$275')).toBeNull();
  },
};
