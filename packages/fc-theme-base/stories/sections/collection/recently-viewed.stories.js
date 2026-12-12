import { expect, waitFor } from 'storybook/test';
import { loadModule, loadStylesheet } from '../../liquid.js';
import { squarePhotos, product as storeProduct } from '../../store.js';
import { templateSection } from '../../templates.js';

const storageKey = 'fc:recently-viewed';
const mask = 'novus-epee-fencing-mask-350n';
const glove = '3-weapon-washable-pro-grip-glove';
const longName = 'saber-electric-800n-pro-grip-glove-fie';
const socks = 'standard-socks-2-pack';
const foil = 'plastic-kids-training-foil';

/** A store product as Shopify's product JSON gives it, with its first square photo. */
const productJson = (handle) => {
  const { title, url, price } = storeProduct(handle);
  return { handle, title, url, price, featured_image: squarePhotos(handle)[0].src };
};
const products = Object.fromEntries([mask, glove, longName, socks, foil].map((handle) => [handle, productJson(handle)]));

/** Stands in for Shopify's product JSON while a story runs, and puts the given handles in this browser's history. */
const history = (handles) => () => {
  const realFetch = window.fetch;
  window.fetch = async (url) => {
    const handle = String(url).match(/products\/([^.]+)\.js/)?.[1];
    return products[handle] ? new Response(JSON.stringify(products[handle])) : new Response('', { status: 404 });
  };
  localStorage.setItem(storageKey, JSON.stringify(handles));
  return () => {
    window.fetch = realFetch;
    localStorage.removeItem(storageKey);
  };
};

/**
 * `sections/recently-viewed.liquid` as `templates/collection.json` sets it up, with `assets/recently-viewed.js`: up to four
 * of the products this shopper looked at last, kept
 * in their browser and read from Shopify's product JSON so prices stay current. Hidden until there's one to show. A
 * long name wraps to two lines, then cuts off.
 */
export default {
  title: 'Sections/Collection/Recently viewed',
  parameters: { layout: 'fullscreen' },
  loaders: [loadModule('recently-viewed.js')],
  render: templateSection('collection', 'recently-viewed'),
};

export const Products = {
  beforeEach: history([mask, 'gone', glove, longName]),
  play: async ({ canvas, userEvent }) => {
    await waitFor(() => expect(canvas.getByRole('heading', { level: 2, name: 'Recently viewed' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: /Novus Epee Mask 350N/ })).toHaveAttribute('href', '/products/novus-epee-fencing-mask-350n');
    await expect(canvas.getByText('$75.95')).toBeVisible();
    await expect(canvas.getByText('$14.95')).toBeVisible();
    // A long name is cut off on screen, and its link still reads the whole name.
    await expect(canvas.getByRole('link', { name: /^Saber Electric Pro-Grip Glove 800N \(FIE\)/ })).toBeVisible();
    // A product that no longer exists drops out of the history.
    await expect(JSON.parse(localStorage.getItem(storageKey))).toEqual([mask, glove, longName]);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(canvas.queryByRole('heading', { name: 'Recently viewed' })).toBeNull();
    await expect(localStorage.getItem(storageKey)).toBeNull();
  },
};

/** Products to show caps the row: the newest four of five show. */
export const NewestFour = {
  beforeEach: history([mask, glove, longName, socks, foil]),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole('heading', { level: 2, name: 'Recently viewed' })).toBeVisible());
    await waitFor(() => expect(canvas.getAllByRole('listitem')).toHaveLength(4));
    await expect(canvas.queryByRole('link', { name: new RegExp(storeProduct(foil).title) })).toBeNull();
  },
};

export const NothingViewed = {
  beforeEach: history([]),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: 'Recently viewed' })).toBeNull();
  },
};

const themeEditor = { globals: { request: { page_type: 'collection', design_mode: true } } };

/**
 * In the theme editor a shopper's history isn't there to show, so a placeholder says what shows here and lets the
 * merchant select the section. Shoppers never get it.
 */
export const InTheThemeEditor = {
  beforeEach: history([]),
  render: templateSection('collection', 'recently-viewed', themeEditor),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Recently viewed' })).toBeVisible();
    await expect(canvas.getByText('The products a shopper viewed last show here')).toBeVisible();
    await expect(canvas.getByText('Shoppers see this section once they’ve viewed a product.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Clear' })).toBeNull();
  },
};

/** With history in the editor's browser, the list shows in the placeholder's place. */
export const InTheThemeEditorWithHistory = {
  beforeEach: history([mask, glove]),
  loaders: [loadStylesheet('section-recently-viewed.css')],
  render: templateSection('collection', 'recently-viewed', themeEditor),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole('link', { name: /Novus Epee Mask 350N/ })).toBeVisible());
    await expect(canvas.getAllByRole('heading', { name: 'Recently viewed' })).toHaveLength(1);
    await expect(canvas.getByText('The products a shopper viewed last show here')).not.toBeVisible();
  },
};
