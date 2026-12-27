import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Liquid } from 'liquidjs';
import { describe, expect, it } from 'vitest';
import { registerShopifyLiquid } from './helpers/shopify-liquid.mjs';

const themeRoot = resolve(import.meta.dirname, '..');
const engine = new Liquid({ root: [resolve(themeRoot, 'snippets')], extname: '.liquid' });
registerShopifyLiquid(engine, {
  readAsset: (name) => readFileSync(resolve(themeRoot, 'assets', name), 'utf8'),
  locale: JSON.parse(readFileSync(resolve(themeRoot, 'locales/en.default.json'), 'utf8')),
});

// A grip in two colors, in the Grips (11) and Saber (12) collections.
const variant = { id: 71, title: 'Black', price: 545, available: true, options: ['Black'] };
const product = {
  id: 7,
  title: 'Rubber saber grip',
  has_only_default_variant: false,
  collections: [{ id: 11 }, { id: 12 }],
  options_with_values: [{ name: 'Color', position: 1, values: [{ name: 'Black' }, { name: 'Red' }] }],
  variants: [variant, { ...variant, id: 72, title: 'Red', options: ['Red'] }],
};

const offer = (overrides = {}) => ({
  id: 'gid://shopify/DiscountAutomaticNode/1',
  title: 'Small parts',
  startsAt: '2026-01-01T00:00:00Z',
  endsAt: null,
  count: 'product',
  defaultQuantity: null,
  popularQuantity: null,
  packs: [{ quantity: 3, percent: 10 }],
  include: { products: [], collections: [] },
  exclude: { products: [], collections: [] },
  ...overrides,
});

/**
 * Bundle and save for the grip under the offers given, for a shopper paying in `currency` in a store in dollars, with
 * the cart's order discounts.
 */
const renderIn = (currency, offers, extra = {}, orderDiscounts = []) => {
  const cart = { currency: { iso_code: currency }, cart_level_discount_applications: orderDiscounts };
  const html = engine.renderFileSync('product-bundle', { product, variant, id_prefix: 'test', ...extra }, {
    globals: { shop: { currency: 'USD', metafields: { custom: { bundle_offers: { value: offers } } } }, cart },
  });
  return new DOMParser().parseFromString(html, 'text/html');
};

/** Bundle and save for the grip under the offers given, for a shopper paying in dollars. */
const render = (...offers) => renderIn('USD', offers);

/** The packs Bundle and save offers the grip under the offers given, as Buy counts, or none when it doesn't show. */
const packs = (...offers) => [...render(...offers).querySelectorAll('input[type="radio"]')].map((radio) => Number(radio.value));

describe('which bundle offer covers a product', () => {
  it('takes an offer that names one of its collections or the product itself', () => {
    expect(packs(offer({ include: { collections: ['12'], products: [] } }))).toEqual([1, 3]);
    expect(packs(offer({ include: { collections: [], products: ['7'] } }))).toEqual([1, 3]);
    expect(packs(offer({ include: { collections: ['99'], products: ['8'] } }))).toEqual([]);
  });

  it('skips an offer that excludes the product or one of its collections', () => {
    expect(packs(offer({ include: { collections: ['11'], products: [] }, exclude: { collections: [], products: ['7'] } }))).toEqual([]);
    expect(packs(offer({ include: { collections: ['11'], products: [] }, exclude: { collections: ['12'], products: [] } }))).toEqual([]);
  });

  it('skips an offer before it starts and after it ends', () => {
    const covering = { include: { collections: ['11'], products: [] } };
    expect(packs(offer({ ...covering, startsAt: '2999-01-01T00:00:00Z' }))).toEqual([]);
    expect(packs(offer({ ...covering, endsAt: '2001-01-01T00:00:00Z' }))).toEqual([]);
    expect(packs(offer({ ...covering, endsAt: '2999-01-01T00:00:00Z' }))).toEqual([1, 3]);
  });

  it('takes the first offer that covers the product, with its packs smallest first', () => {
    const later = offer({ include: { collections: ['11'], products: [] }, packs: [{ quantity: 10, percent: 20 }, { quantity: 5, percent: 15 }] });
    const ended = offer({ include: { collections: ['11'], products: [] }, endsAt: '2001-01-01T00:00:00Z' });
    expect(packs(ended, later, offer({ include: { collections: ['11'], products: [] } }))).toEqual([1, 5, 10]);
  });
});

describe('how a bundle offer shapes the packs', () => {
  const covering = { include: { collections: ['11'], products: [] } };

  it("starts on the offer's default pack, or Buy 1 without one", () => {
    const picked = (...offers) => render(...offers).querySelector('input[type="radio"]:checked')?.value;
    expect(picked(offer({ ...covering }))).toBe('1');
    expect(picked(offer({ ...covering, defaultQuantity: 3 }))).toBe('3');
    expect(picked(offer({ ...covering, defaultQuantity: 4 }))).toBe('1');
  });

  it('allows Mix and match when the offer counts by product or by offer', () => {
    const mix = (count) => Boolean(render(offer({ ...covering, count })).querySelector('[data-mix]'));
    expect([mix('variant'), mix('product'), mix('offer')]).toEqual([false, true, true]);
  });

  it("marks the offer's Most popular pack, and no other", () => {
    const page = render(offer({ ...covering, popularQuantity: 3, packs: [{ quantity: 3, percent: 10 }, { quantity: 5, percent: 15 }] }));
    const names = [...page.querySelectorAll('[data-pack]')].map((pack) => pack.querySelector('.product-bundle__text').textContent.replace(/\s+/g, ' ').trim());
    expect(names[1]).toContain('Most popular');
    expect(names.filter((name) => name.includes('Most popular'))).toHaveLength(1);
  });
});

describe('pack prices and the product form', () => {
  const covering = { include: { collections: ['11'], products: [] } };
  const amounts = offer({ ...covering, packs: [{ quantity: 3, amount: 0.5 }, { quantity: 10, amount: 6 }] });
  const totals = (page) => [...page.querySelectorAll('[data-total]')].map((total) => total.textContent.trim());

  it('takes a fixed amount off each item, down to free', () => {
    const page = renderIn('USD', [amounts]);
    expect(totals(page)).toEqual(['$5.45', '$14.85', '$0.00']);
    expect(page.querySelector('[data-pack]:nth-child(2)').textContent).toContain('Save $0.50 each');
  });

  it('takes a percentage off each item, rounded down to the cent, as the cart does', () => {
    // 5% of $5.45 is 27.25 cents, so each grip is $5.18 and five are $25.90, not $25.89 off the line's total.
    const page = render(offer({ ...covering, packs: [{ quantity: 5, percent: 5 }, { quantity: 10, percent: 10 }] }));
    expect(totals(page)).toEqual(['$5.45', '$25.90', '$49.10']);
    expect(page.querySelector('[data-pack]:nth-child(2)').textContent).toContain('$5.18 each');
  });

  it("doesn't show an offer of fixed amounts to a shopper paying in another currency", () => {
    expect(renderIn('CAD', [amounts]).querySelector('[data-pack]')).toBeNull();
    expect(renderIn('CAD', [offer(covering)]).querySelectorAll('[data-pack]')).toHaveLength(2);
  });

  it('follows the product form it names and joins its rows to it', () => {
    const page = renderIn('USD', [offer(covering)], { form_id: 'ProductForm-main' });
    expect(page.querySelector('product-bundle').dataset.form).toBe('ProductForm-main');
    expect(page.querySelector('template').content.querySelector('[data-extra]').getAttribute('form')).toBe('ProductForm-main');
    expect(render(offer(covering)).querySelector('template').content.querySelector('[data-extra]').hasAttribute('form')).toBe(false);
  });
});

describe('an order discount in the cart', () => {
  // The grip is $5.45, so Buy 3 at 10% off saves 54 cents on each grip and $1.62 in all.
  const covering = { include: { collections: ['11'], products: [] }, combinesWithOrderDiscounts: false };
  const discount = (value_type, value, target_type = 'line_item') => ({ type: 'discount_code', title: 'CODE', value_type, value, target_type });
  /** The packs the grip shows under the offer, changed as given, while the cart has the order discounts given. */
  const packsWith = (changes, ...orderDiscounts) =>
    [...renderIn('USD', [offer({ ...covering, ...changes })], {}, orderDiscounts).querySelectorAll('input[type="radio"]')].map((radio) => Number(radio.value));

  it("hides an offer that doesn't combine with it while it saves at least as much as the offer's best pack", () => {
    expect(packsWith({}, discount('percentage', 10))).toEqual([]);
    expect(packsWith({}, discount('fixed_amount', 1.62))).toEqual([]);
  });

  it('keeps the offer while the order discount saves less', () => {
    expect(packsWith({}, discount('percentage', 9))).toEqual([1, 3]);
    expect(packsWith({}, discount('fixed_amount', 1.61))).toEqual([1, 3]);
  });

  it('keeps an offer that combines with order discounts, or whose setting the copy lacks', () => {
    expect(packsWith({ combinesWithOrderDiscounts: true }, discount('percentage', 50))).toEqual([1, 3]);
    expect(packsWith({ combinesWithOrderDiscounts: undefined }, discount('percentage', 50))).toEqual([1, 3]);
  });

  it('ignores a shipping discount', () => {
    expect(packsWith({}, discount('percentage', 100, 'shipping_line'))).toEqual([1, 3]);
  });
});
