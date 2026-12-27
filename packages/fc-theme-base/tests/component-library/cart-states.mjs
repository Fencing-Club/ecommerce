import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Drop } from 'liquidjs';

// Cart fixtures for the cart state lab. Every state renders the production flyout or cart page section;
// states that only exist in the browser are applied by cart-states.js through the production controllers.
// Lines and gifts are the store's own products, from the snapshot the stories read, with their first square photos
// from Shopify's CDN.
const catalog = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../stories/store-catalog.json'), 'utf8'));
const storeProduct = handle => catalog.products.find(entry => entry.handle === handle);
const cents = amount => (amount === null ? null : Math.round(Number(amount) * 100));
const storePhoto = handle => {
  const { url, width, height } = storeProduct(handle).images.find(photo => photo.width === photo.height);
  return { src: url, alt: '', width, height };
};
// The theme's own images, such as the collection banners.
const image = name => ({ src: `/assets/${name}`, alt: '' });
// The store's own gift photos, served from tests/component-library/images.
const labImage = name => ({ src: `/lab/images/${name}`, alt: '' });

// Shopify's cart equals `empty` when it has no items; liquidjs compares a drop by its value.
class CartDrop extends Drop {
  constructor(fields) {
    super();
    Object.assign(this, fields);
  }

  valueOf() {
    return this.items;
  }
}

// A line for one of the store's products, at its first variant's price.
function line(index, { key, productId, variantId, handle, options = [], quantity = 1, available = true, stock = null, components = [], properties = {} }) {
  const { title, variants: [first] } = storeProduct(handle);
  const price = cents(first.price);
  const compareAt = cents(first.compareAtPrice);
  return {
    index, key, quantity, url: '#product', url_to_remove: '#remove', product_id: productId, variant_id: variantId, properties,
    product: { id: productId, title, has_only_default_variant: options.length === 0 },
    variant: {
      id: variantId, available, price, compare_at_price: compareAt, quantity_price_breaks: [],
      quantity_rule: { min: 1, increment: 1, max: null },
      inventory_management: stock === null ? null : 'shopify', inventory_policy: 'deny', inventory_quantity: stock,
    },
    image: storePhoto(handle), options_with_values: options.map(([name, value]) => ({ name, value })),
    original_line_price: price * quantity, final_line_price: price * quantity, item_components: components,
    instructions: { can_update_quantity: true, can_remove: true },
  };
}

const component = (title, variant, quantity = 1) => ({ quantity, product: { title, has_only_default_variant: !variant }, variant: { title: variant || 'Default Title' } });
const jacket = (index, quantity = 1) => line(index, { key: '8011:jacket', productId: 801, variantId: 8011, handle: 'novus-mens-fencing-jacket-350n', options: [['Hand Orientation', 'Right'], ['Size', '48']], quantity });
// The kids training kit holds an epee, a mask and a vest.
const kit = index => line(index, {
  key: '8021:kit', productId: 802, variantId: 8021, handle: 'kids-plastic-training-epee-kit', options: [['Color', 'Red']],
  components: [component('Kids Plastic Training Epee', 'Red'), component('Kids Plastic Training Mask', 'Red'), component('Kids Plastic Training Vest', 'Red')],
});
const glove = (index, stock = 20) => line(index, { key: '8031:glove', productId: 803, variantId: 8031, handle: '3-weapon-washable-pro-grip-glove', options: [['Hand Orientation', 'Right'], ['Size', '8']], quantity: 2, stock });
const mask = index => line(index, { key: '8051:mask', productId: 805, variantId: 8051, handle: 'novus-epee-fencing-mask-350n', options: [['Size', 'M']] });
const bag = index => line(index, { key: '8061:bag', productId: 806, variantId: 8061, handle: 'wheel-bag', options: [['Color', 'Black']] });
const tapeGift = index => line(index, { key: '8071:tape', productId: 807, variantId: 8071, handle: 'point-tape', properties: { _reward: 't250' } });
const plastron = index => line(index, { key: '8041:plastron', productId: 804, variantId: 8041, handle: 'novus-fencing-underarm-protector-350n', options: [['Hand Orientation', 'Right'], ['Size', 'M']], available: false });

function cart(items, { note = '', discounts = [], codes = [], attributes = {} } = {}) {
  const subtotal = items.reduce((sum, item) => sum + item.final_line_price, 0);
  const applications = discounts.map(([title, amount, type = 'discount_code']) => ({ title, type, total_allocated_amount: amount, target_selection: 'all', target_type: 'line_item' }));
  return {
    liquid: new CartDrop({
      items, note, attributes, item_count: items.reduce((sum, item) => sum + item.quantity, 0), items_subtotal_price: subtotal,
      total_price: subtotal - applications.reduce((sum, application) => sum + application.total_allocated_amount, 0),
      cart_level_discount_applications: applications, discount_applications: applications, requires_shipping: items.length > 0,
      taxes_included: false, currency: { symbol: '$', iso_code: 'USD' },
    }),
    json: {
      note, attributes, item_count: items.reduce((sum, item) => sum + item.quantity, 0),
      items: items.map(item => ({ key: item.key, quantity: item.quantity, product_title: item.product.title })),
      discount_codes: codes.map(code => ({ code, applicable: true })),
    },
  };
}

const standard = () => cart([jacket(0), kit(1), glove(2)]);
// $275.75 reaches the $250 gift; $540.65 reaches both gifts; the standard cart ($199.80) is under the first, past free
// shipping at $150.
const giftCart = (options = {}) => cart([jacket(0), kit(1), glove(2), mask(3)], options);
const bothGiftsCart = () => cart([jacket(0, 2), kit(1), glove(2), mask(3), bag(4)]);
const socks = { 'Free gift at $250': 'Standard Socks' };

// Merchant Kit's Rewards copy, shaped like the storefront-rewards app metafield. A custom gift has its own name and
// photo; a product gift names one of the store's products, which all_products gives the theme.
const custom = (id, name, value, picture, description = '', count = 1) => ({
  id, type: 'custom', name, value, description, count, image: typeof picture === 'string' ? storePhoto(picture).src : picture.src,
});
const tier = (id, minimum, gifts) => ({ id, minimum, attribute: `Free gift at $${minimum}`, gifts });
// Point Tape is a product gift, so it can sell out: variant 8071, White.
export const tapeVariant = 8071;
const tape = { id: 'g-tape', type: 'product', handle: 'point-tape', variantId: String(tapeVariant), description: '', count: 1 };
// Two gifts to choose from at $250 and at $500.
export const cartGifts = () => [
  tier('t250', 250, [custom('g-socks', 'Standard Socks', 11.95, 'standard-socks', 'Knee-high socks for training.'), tape]),
  tier('t500', 500, [custom('g-bag', 'Single Weapon Bag', 8.95, 'single-weapon-bag'), custom('g-rewire', 'Epee Rewire Kit (FIE)', 8.95, 'epee-rewire-kit')]),
];
// One gift per tier, as the store runs it: each is added without a choice.
export const singleGifts = () => [
  tier('t175', 175, [custom('g-protectors', 'Harut point protectors', null, labImage('harut-point-protectors.jpg'), 'A set of 3 to keep your point safe in your bag.', 3)]),
  tier('t375', 375, [custom('g-journal', 'The Fencing Journal', null, labImage('fencing-journal.jpg'), 'Log bouts, drills and goals in one place.')]),
];
// The store's products a product gift can name, as all_products has them.
export const giftProducts = (tapeAvailable = true) => {
  const { title, variants: [first] } = storeProduct('point-tape');
  const photo = storePhoto('point-tape');
  return { 'point-tape': { title, featured_image: photo, variants: [{ id: tapeVariant, price: cents(first.price), available: tapeAvailable, image: null }] } };
};
// The copy with free shipping over $150 in the United States and these gift tiers.
export const rewardsCopy = (tiers = cartGifts()) => ({
  freeShipping: { startsAt: null, endsAt: null, customers: null, minimums: [{ minimum: 150, countries: ['US'] }] },
  gifts: { startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, tiers },
});
// The shop as the theme reads it, with the copy in Merchant Kit's app metafield, beside any of the app's other ones.
export const rewardsShop = (copy, metafields = {}) => ({
  currency: 'USD',
  metafields: { ...metafields, 'app--459324915713': { ...metafields['app--459324915713'], 'storefront-rewards': { value: copy } } },
});

// Each state names the cart it starts from. `client` states are finished by cart-states.js in the browser.
export const cartStates = [
  { id: 'ready', group: 'Flyout and cart page', label: 'Items', cart: standard },
  { id: 'below-free-shipping', group: 'Reward progress', label: 'Below free shipping', cart: () => cart([glove(0)]) },
  { id: 'gift-ready', group: 'Gifts', label: 'Choose a gift', cart: giftCart },
  { id: 'gift-unavailable', group: 'Gifts', label: 'Choose a gift, one unavailable', cart: giftCart, tapeAvailable: false },
  { id: 'gift-two-ready', group: 'Gifts', label: 'Two gifts to choose', cart: bothGiftsCart },
  { id: 'gift-chosen', group: 'Gifts', label: 'Free gift line', cart: () => giftCart({ attributes: socks }) },
  { id: 'gift-product', group: 'Gifts', label: 'Product gift line', cart: () => cart([jacket(0), kit(1), glove(2), mask(3), tapeGift(4)]) },
  { id: 'gift-changing', group: 'Gifts', label: 'Changing gift', cart: () => giftCart({ attributes: socks }), client: true },
  { id: 'gift-change-error', group: 'Gifts', label: 'Gift change failed', cart: () => giftCart({ attributes: socks }), client: true },
  { id: 'gift-removed', group: 'Gifts', label: 'Gift removed', cart: () => cart([jacket(0), kit(1), glove(2)], { attributes: socks }) },
  { id: 'gift-added', group: 'Gifts', label: 'One gift per tier, added', cart: bothGiftsCart, gifts: singleGifts },
  { id: 'gift-added-removed', group: 'Gifts', label: 'One gift per tier, removed', cart: () => cart([glove(0)], { attributes: { 'Free gift at $175': 'Harut point protectors' } }), gifts: singleGifts },
  { id: 'updating', group: 'Line item', label: 'Updating quantity', cart: standard, client: true },
  { id: 'stock-limit', group: 'Line item', label: 'Stock limit', cart: () => cart([jacket(0), kit(1), glove(2, 2)]) },
  { id: 'quantity-error', group: 'Line item', label: 'Quantity change failed', cart: standard, client: true },
  { id: 'remove-error', group: 'Line item', label: 'Remove failed', cart: standard, client: true },
  { id: 'unavailable', group: 'Line item', label: 'Unavailable item', cart: () => cart([jacket(0), plastron(1), glove(2)]) },
  { id: 'kit-open', group: 'Line item', label: 'Kit contents open', cart: standard, client: true },
  { id: 'discount-open', group: 'Discount code', label: 'Entering a code', cart: standard, client: true },
  { id: 'discount-applying', group: 'Discount code', label: 'Applying', cart: standard, client: true },
  { id: 'discount-invalid', group: 'Discount code', label: 'Code not accepted', cart: standard, client: true },
  { id: 'discount-error', group: 'Discount code', label: 'Check failed', cart: standard, client: true },
  { id: 'discounts-applied', group: 'Discount code', label: 'Codes applied', cart: () => cart([jacket(0), kit(1), glove(2)], { discounts: [['WELCOME10', 1998]], codes: ['WELCOME10', 'FREESHIP'] }) },
  { id: 'discount-remove-error', group: 'Discount code', label: 'Remove failed', cart: () => cart([jacket(0), kit(1), glove(2)], { discounts: [['WELCOME10', 1998]], codes: ['WELCOME10'] }), client: true },
  { id: 'note-open', group: 'Order note', label: 'Writing a note', cart: standard, client: true },
  { id: 'note-unsaved', group: 'Order note', label: 'Unsaved note blocks checkout', cart: standard, client: true },
  { id: 'note-saving', group: 'Order note', label: 'Saving', cart: standard, client: true },
  { id: 'note-error', group: 'Order note', label: 'Save failed', cart: standard, client: true },
  { id: 'note-saved', group: 'Order note', label: 'Saved note', cart: () => cart([jacket(0), kit(1), glove(2)], { note: 'Please ship the foil and mask together. Club pickup on Thursday.' }) },
  { id: 'checkout-waiting', group: 'Summary and checkout', label: 'Waiting for changes', cart: standard, client: true },
  { id: 'checkout-opening', group: 'Summary and checkout', label: 'Opening checkout', cart: standard, client: true },
  { id: 'checkout-failed', group: 'Summary and checkout', label: 'Checkout did not open', cart: standard, client: true },
  { id: 'empty', group: 'Cart message', label: 'Empty', cart: () => cart([]) },
  { id: 'loading', group: 'Cart message', label: 'Loading', cart: standard, client: true },
  { id: 'load-failed', group: 'Cart message', label: 'Load failed', cart: standard, client: true },
];

export const cartPageStates = ['ready', 'below-free-shipping', 'gift-ready', 'gift-chosen', 'empty', 'loading', 'load-failed'];

export function cartState(id) {
  return cartStates.find(state => state.id === id) || cartStates[0];
}

const collection = (title, picture) => ({ title, url: '#collection', featured_image: image(picture) });
export const cartSettings = {
  show_cart_note: true,
  popular_collections: [
    collection('Starter kits', 'mega-club-kids.jpg'),
    collection('Uniforms', 'collection-fie-800n-jacket.jpg'),
    collection('Weapons', 'mega-club-reels.jpg'),
  ],
  cart_empty_link: '#collection',
};

