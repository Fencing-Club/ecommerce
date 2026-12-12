import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Liquid } from 'liquidjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerShopifyLiquid } from './helpers/shopify-liquid.mjs';

const themeRoot = resolve(import.meta.dirname, '..');
const engine = new Liquid({ root: [resolve(themeRoot, 'snippets')], extname: '.liquid' });
registerShopifyLiquid(engine, { locale: JSON.parse(readFileSync(resolve(themeRoot, 'locales/en.default.json'), 'utf8')) });

// Away Dec 24 through Jan 4, shipping Jan 6, with the notice from Dec 17, as Merchant Kit's Vacation page writes it.
const vacation = (orders = 'keep') => ({
  version: 1,
  startsOn: '2026-12-24',
  endsOn: '2027-01-04',
  shipsOn: '2027-01-06',
  timeZone: 'America/Los_Angeles',
  orders,
  notice: { daysBefore: 7, message: 'Traveling to our factories', link: null },
});

/**
 * The words `vacation-text` gives for `text` on `day`, at noon in the store's time zone, as the shopper reads them: a
 * no-break space reads as a space.
 */
const words = (text, day, value = vacation()) => {
  vi.setSystemTime(new Date(`${day}T12:00:00`));
  const container = document.createElement('div');
  container.innerHTML = engine.renderFileSync('vacation-text', { text }, { globals: { shop: { metafields: { 'app--459324915713': { vacation: { value } } } } } });
  return container.textContent.replace(/\s+/g, ' ').trim();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('vacation words', () => {
  it.each([
    ['2026-12-16', ''],
    ['2026-12-17', 'Orders placed Dec 24 to Jan 4 ship Jan 6.'],
    ['2026-12-23', 'Orders placed Dec 24 to Jan 4 ship Jan 6.'],
    ['2026-12-24', 'Orders placed now ship Jan 6.'],
    ['2027-01-04', 'Orders placed now ship Jan 6.'],
    ['2027-01-05', ''],
  ])('runs the notice from its first day through the last day away: on %s, "%s"', (day, line) => {
    expect(words('notice', day)).toBe(line);
  });

  it('says when checkout closes and opens when orders are paused', () => {
    expect(words('notice', '2026-12-20', vacation('pause'))).toBe('Checkout closes Dec 24 to Jan 4.');
    expect(words('notice', '2026-12-28', vacation('pause'))).toBe("We're away through Jan 4. Checkout opens again Jan 5.");
  });

  it.each(['ships', 'away', 'cart', 'ready', 'delivery'])('leaves the %s words out until the store is away', (text) => {
    expect(words(text, '2026-12-23')).toBe('');
    expect(words(text, '2027-01-05')).toBe('');
  });

  it('gives the ship date while away', () => {
    expect(words('ships', '2026-12-24')).toBe('Ships Jan 6');
    expect(words('away', '2026-12-24')).toBe("We're away through Jan 4");
    expect(words('cart', '2027-01-04')).toBe('Shipping, ships Jan 6');
  });

  it('gives the day checkout opens while away with orders paused', () => {
    expect(words('ships', '2026-12-28', vacation('pause'))).toBe('Checkout opens Jan 5');
    expect(words('cart', '2026-12-28', vacation('pause'))).toBe('Checkout opens Jan 5');
  });

  it('dates pickup and local delivery from the ship date while away', () => {
    expect(words('ready', '2026-12-24')).toBe('Ready Jan 6');
    expect(words('delivery', '2027-01-04')).toBe('From Jan 6');
  });

  it('leaves out pickup and local delivery while orders are paused', () => {
    expect(words('ready', '2026-12-28', vacation('pause'))).toBe('');
    expect(words('delivery', '2026-12-28', vacation('pause'))).toBe('');
  });

  it('starts the notice on the day the vacation starts when it runs no days ahead', () => {
    const noNotice = { ...vacation(), notice: { daysBefore: 0, message: '', link: null } };
    expect(words('notice', '2026-12-23', noNotice)).toBe('');
    expect(words('notice', '2026-12-24', noNotice)).toBe('Orders placed now ship Jan 6.');
  });

  it('says nothing without a vacation, or one in a version it does not read', () => {
    expect(words('notice', '2026-12-28', null)).toBe('');
    expect(words('notice', '2026-12-28', { ...vacation(), version: 2 })).toBe('');
  });
});
