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
  packs: [{ quantity: 3, percent: 10 }],
  mixAndMatch: true,
  include: { products: [], collections: [] },
  exclude: { products: [], collections: [] },
  ...overrides,
});

/** The packs Bundle and save offers the grip under the offers given, as Buy counts, or none when it doesn't show. */
const packs = (...offers) => {
  const html = engine.renderFileSync('product-bundle', { product, variant, id_prefix: 'test' }, {
    globals: { shop: { metafields: { custom: { bundle_offers: { value: offers } } } }, cart: { currency: { iso_code: 'USD' } } },
  });
  const radios = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('input[type="radio"]');
  return [...radios].map((radio) => Number(radio.value));
};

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
