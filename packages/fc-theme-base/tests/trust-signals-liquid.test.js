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

const past = '2000-01-01T00:00:00Z';
const future = '2999-01-01T00:00:00Z';

const signal = (id, text, overrides = {}) => ({
  id,
  enabled: true,
  icon: 'truck',
  text,
  detail: '',
  link: null,
  places: ['product', 'collection', 'cart', 'announcement'],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {},
  ...overrides,
});

// Free US shipping over $375 and 30-day returns in the US and Canada, as Merchant Kit's Rewards and Structured data
// write them.
const rewards = { freeShipping: { startsAt: null, endsAt: null, customers: null, minimums: [{ minimum: 375, countries: ['US'] }] } };
const facts = { version: 1, returns: { window: 'days', days: 30, countries: ['US', 'CA'] } };

/**
 * The text of each signal the snippet shows at `place`, for a shopper in `country` reading `locale` and paying in
 * `currency`, in a store in dollars.
 */
const shown = (place, signals, { country = 'US', locale = 'en', currency = 'USD', email = 'help@fencing.club', phone = '', customer, root = '/', limit, freeShipping = rewards } = {}) => {
  const container = document.createElement('div');
  container.innerHTML = engine.renderFileSync('trust-signals', { place, style: place === 'announcement' ? 'announcement' : 'line', details: place === 'product', limit }, {
    globals: {
      shop: {
        currency: 'USD',
        email,
        phone,
        metafields: {
          'app--459324915713': { trust_signals: { value: { version: 1, signals } }, 'storefront-rewards': { value: freeShipping }, store_facts: { value: facts } },
        },
      },
      localization: { country: { iso_code: country } },
      request: { locale: { iso_code: locale } },
      cart: { currency: { iso_code: currency } },
      routes: { root_url: root },
      customer,
    },
  });
  return container;
};
const texts = (container) => [...container.querySelectorAll('li, [role="group"]')].map((item) => item.textContent.replace(/\s+/g, ' ').trim());

describe('trust signals', () => {
  it('shows the signals set to each place', () => {
    const signals = [
      signal('returns', 'Free {return_days}-day returns', { places: ['product', 'cart'] }),
      signal('stock', 'In stock and packed by our team', { places: ['collection'] }),
      signal('checkout', 'Secure checkout', { places: ['cart'] }),
      signal('holiday', 'Order by Dec 18 for delivery by Christmas', { places: ['announcement'] }),
    ];
    expect(texts(shown('product', signals))).toEqual(['Free 30-day returns']);
    expect(texts(shown('collection', signals))).toEqual(['In stock and packed by our team']);
    expect(texts(shown('cart', signals))).toEqual(['Free 30-day returns', 'Secure checkout']);
    expect(texts(shown('announcement', signals))).toEqual(['Order by Dec 18 for delivery by Christmas']);
  });

  it('gives the detail after the sentence, and links a sentence with a link', () => {
    const signals = [signal('returns', 'Free returns', { detail: 'Prepaid label on US returns', link: '/policies/refund-policy' })];
    const product = shown('product', signals, { root: '/en-ca' });
    const [item, ...others] = product.querySelectorAll('li');
    expect(others).toEqual([]);
    expect(item.textContent).toContain('Prepaid label on US returns');
    const link = product.querySelector('a');
    expect(link.textContent).toBe('Free returns');
    expect(link.getAttribute('href')).toBe('/en-ca/policies/refund-policy');
  });

  it('gives an announcement slide the sentence, the detail and a Details link named for its signal', () => {
    const slides = shown('announcement', [signal('shipping', 'Free US shipping over {free_shipping_minimum}', { detail: 'Orders ship in 1 business day', link: '/policies/shipping-policy' })]);
    const [slide, ...others] = slides.querySelectorAll('[role="group"]');
    expect(others).toEqual([]);
    expect(slide.textContent).toContain('Free US shipping over $375');
    expect(slide.textContent).toContain('Orders ship in 1 business day');
    expect(slides.querySelector('a').textContent.replace(/\s+/g, ' ').trim()).toBe('Details Free US shipping over $375');
    expect(slides.querySelector('a').getAttribute('href')).toBe('/policies/shipping-policy');
  });

  it('shows a signal only in the countries it lists', () => {
    const signals = [signal('shipping', 'Ships from Woodinville', { countries: ['US'] }), signal('pricing', 'Club and team pricing')];
    expect(texts(shown('collection', signals))).toEqual(['Ships from Woodinville', 'Club and team pricing']);
    expect(texts(shown('collection', signals, { country: 'CA' }))).toEqual(['Club and team pricing']);
  });

  it('shows the translation while it matches the default language, and the default language once it does not', () => {
    const translated = signal('pricing', 'Club and team pricing', {
      translations: { fr: { text: 'Tarifs clubs et équipes', detail: '', sourceText: 'Club and team pricing', sourceDetail: '' } },
    });
    const stale = signal('stock', 'In stock and packed by our team', {
      translations: { fr: { text: 'En stock', detail: '', sourceText: 'In stock', sourceDetail: '' } },
    });
    expect(texts(shown('collection', [translated, stale], { locale: 'fr' }))).toEqual(['Tarifs clubs et équipes', 'In stock and packed by our team']);
    expect(texts(shown('collection', [translated, stale]))).toEqual(['Club and team pricing', 'In stock and packed by our team']);
  });

  it('leaves out signals that are off, not started or ended', () => {
    const signals = [
      signal('off', 'Off', { enabled: false }),
      signal('later', 'Not yet', { startsAt: future }),
      signal('ended', 'Ended', { endsAt: past }),
      signal('running', 'Running', { startsAt: past, endsAt: future }),
    ];
    expect(texts(shown('cart', signals))).toEqual(['Running']);
  });

  it('leaves out a signal when the shopper lacks a store value it uses', () => {
    const signals = [
      signal('shipping', 'Free shipping over {free_shipping_minimum}'),
      signal('returns', '{return_days}-day returns'),
      signal('email', 'Write to {support_email}'),
      signal('phone', 'Call {support_phone}'),
    ];
    expect(texts(shown('cart', signals, { phone: '425 260 2501' }))).toEqual([
      'Free shipping over $375',
      '30-day returns',
      'Write to help@fencing.club',
      'Call 425 260 2501',
    ]);
    // A shopper in Germany gets neither free shipping nor the return window, and the store has no phone.
    expect(texts(shown('cart', signals, { country: 'DE' }))).toEqual(['Write to help@fencing.club']);
    // A shopper paying in another currency never sees an amount in dollars.
    expect(texts(shown('cart', signals, { currency: 'CAD' }))).toEqual(['30-day returns', 'Write to help@fencing.club']);
    // Without an email, the email signal goes.
    expect(texts(shown('cart', signals, { email: '' }))).toEqual(['Free shipping over $375', '30-day returns']);
  });

  it('takes the free shipping minimum only while free shipping runs for the shopper', () => {
    const signals = [signal('shipping', 'Free shipping over {free_shipping_minimum}')];
    const clubsOnly = { freeShipping: { ...rewards.freeShipping, customers: { match: 'any', tags: ['club'] } } };
    expect(texts(shown('cart', signals, { freeShipping: clubsOnly }))).toEqual([]);
    expect(texts(shown('cart', signals, { freeShipping: clubsOnly, customer: { tags: ['club'] } }))).toEqual(['Free shipping over $375']);
    const ended = { freeShipping: { ...rewards.freeShipping, endsAt: past } };
    expect(texts(shown('cart', signals, { freeShipping: ended }))).toEqual([]);
    const restOfWorld = { freeShipping: { ...rewards.freeShipping, minimums: [{ minimum: 500, countries: ['*'] }] } };
    expect(texts(shown('cart', signals, { freeShipping: restOfWorld, country: 'DE' }))).toEqual(['Free shipping over $500']);
  });

  it('shows at most the limit given', () => {
    const signals = ['One', 'Two', 'Three', 'Four', 'Five'].map((text) => signal(text.toLowerCase(), text));
    expect(texts(shown('collection', signals, { limit: 4 }))).toEqual(['One', 'Two', 'Three', 'Four']);
  });

  it('escapes the copy and keeps unknown braces as typed', () => {
    expect(texts(shown('cart', [signal('copy', '<b>Fast</b> {shipping}')]))).toEqual(['<b>Fast</b> {shipping}']);
  });
});
