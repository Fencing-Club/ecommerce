import { readFileSync } from 'node:fs';
import { Liquid } from 'liquidjs';
import { afterEach, expect, it, vi } from 'vitest';
import { registerShopifyLiquid } from './helpers/shopify-liquid.mjs';
import '../assets/product-restock.js';

const read = (path) => readFileSync(path, 'utf8');
const engine = new Liquid({ root: 'snippets', extname: '.liquid', globals: {
  customer: { email: 'shopper@example.com' }, localization: { country: { iso_code: 'CA' } }, section: { id: 'main', settings: {} }
} });
registerShopifyLiquid(engine, {
  locale: JSON.parse(read('locales/en.default.json')),
  readAsset: (name) => read('assets/' + name),
  readBlock: (name) => read('blocks/' + name + '.liquid'),
});
const source = read('blocks/_buy-buttons.liquid').split("{%- content_for 'block'")[0];
function mount(template = 'product', available = false) {
  const section = JSON.parse(read('templates/' + template + '.json')).sections.main;
  const current = { id: 12, available, options: ['XL'], price: 1000 };
  const product = { id: 7, selected_or_first_available_variant: current, options_with_values: [{ name: 'Size' }] };
  const fragment = document.createElement('template');
  fragment.innerHTML = engine.parseAndRenderSync(source, {
    product, section: { id: 'main', settings: section.settings }, block: { id: 'buy_buttons' },
  });
  document.body.replaceChildren(fragment.content.cloneNode(true));
  return document.querySelector('product-restock');
}
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it('keeps the native signup below the buy row on the enabled template only', () => {
  expect(mount('product', true)).toBeNull();
  expect(mount('product.gift-card')).toBeNull();
  const host = mount();
  expect(document.querySelectorAll('product-restock')).toHaveLength(1);
  expect(host.previousElementSibling.tagName).toBe('PRODUCT-FORM');
  expect(host.closest('form')).toBeNull();
  expect(host.textContent).toContain('Email me when size XL is back');
  expect(host.dataset.mkRestockNative).toBe('7');
  expect(host.querySelector('input').value).toBe('shopper@example.com');
});
it('shows validation, busy, retry and success states without treating a proxy error page as success', async () => {
  const response = Promise.withResolvers();
  const fetch = vi.fn().mockReturnValueOnce(response.promise).mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  const host = mount();
  const field = host.querySelector('input');
  const button = host.querySelector('button');
  field.value = 'invalid';
  button.click();
  expect(document.activeElement).toBe(field);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  field.value = 'shopper@example.com';
  button.click();
  button.click();
  expect(button.classList.contains('loading')).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
  response.resolve(new Response('<html>Error</html>'));
  await vi.waitFor(() => expect(host.textContent).toContain('We couldn’t sign you up.'));
  button.click();
  await vi.waitFor(() => expect(host.textContent).toContain('Thanks.'));
  expect(fetch.mock.calls[1][0]).toBe('/apps/merchant-kit/restock');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ host: window.location.hostname, root: '/', product_id: '7', variant_id: '12', country: 'CA', email: 'shopper@example.com' });
  expect(host.querySelector('form')).toBeNull();
});

