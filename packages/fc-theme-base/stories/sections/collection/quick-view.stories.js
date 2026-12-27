import { expect, waitFor, within } from 'storybook/test';
import { quickViewProduct } from '../../fixtures.js';
import { loadModule, loadScript, renderLiquid, shop } from '../../liquid.js';
import { product as storeProduct } from '../../store.js';

// A US shopper paying in dollars, who gets free shipping from Merchant Kit's Rewards.
const store = { shop: { ...shop, currency: 'USD' }, cart: { currency: { iso_code: 'USD', symbol: '$' } } };

// The store's floor cable wire, sold by the foot, with a unit price.
const cableWireUrl = '/products/body-cord-and-floor-cable-wire';
// Whether the story being shown has size M on sale, so a variant it loads keeps that.
let mOnSale = false;

/** The protector with size M on sale at $21.95, down from $24.95, when the story being shown asks for it. */
const protector = (variantId) => {
  const product = quickViewProduct(variantId);
  if (!mOnSale) return product;
  const onSale = (variant) => (variant?.options[1] === 'M' ? { ...variant, compare_at_price: 2495 } : variant);
  return {
    ...product,
    variants: product.variants.map(onSale),
    selected_variant: onSale(product.selected_variant),
    selected_or_first_available_variant: onSale(product.selected_or_first_available_variant),
  };
};

/**
 * Answers quick view's requests as the store would, by rendering `sections/product-quick-view.liquid` for the product
 * and the `?variant=` asked for. A product URL with `missing` in it fails, and one with `loading` in it never answers.
 */
const serveQuickView = () => {
  if (window.quickViewStoryFetch) return;
  window.quickViewStoryFetch = true;
  const storeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.searchParams.get('section_id') !== 'product-quick-view') return storeFetch(input, init);
    if (url.pathname.includes('missing')) return new Response('', { status: 500 });
    if (url.pathname.includes('loading')) return new Promise(() => {});
    const product = url.pathname === cableWireUrl ? storeProduct('body-cord-and-floor-cable-wire') : protector(Number(url.searchParams.get('variant')) || undefined);
    try {
      return new Response(renderLiquid('product-quick-view', { product }, store), { headers: { 'Content-Type': 'text/html' } });
    } catch (error) {
      // Quick view shows its own error, so the cause goes to the console.
      console.error(error);
      throw error;
    }
  };
};

const dialog = (canvasElement) => within(canvasElement.querySelector('[data-quick-view-dialog]'));

/**
 * `sections/product-quick-view.liquid` in `snippets/quick-view-dialog.liquid`: the product a card's Quick view button
 * opens, fetched into the page's dialog. Desktop shows the photos beside the buy box; phones get a sheet from the
 * bottom. Every option starts on the first variant in stock, Size guide goes to the size chart page, and a request
 * that fails offers Try again and
 * the product page.
 */
export default {
  title: 'Sections/Collection/Quick view',
  parameters: { layout: 'fullscreen' },
  loaders: [loadScript('product-form.js'), loadModule('photo-gallery.js'), loadModule('product-options.js'), loadModule('quick-view.js'), serveQuickView],
  render: ({ url, m_on_sale = false }) => {
    mOnSale = m_on_sale;
    const product = url === cableWireUrl ? storeProduct('body-cord-and-floor-cable-wire') : { ...quickViewProduct(), url };
    const card = renderLiquid('ui-product-card', { product, card_id: 'card-9001', show_price: true, show_add: true, quick_view: true });
    return `<div style="max-width: 23rem; padding: 2.4rem">${card}</div>${renderLiquid('quick-view-dialog', {}, store)}`;
  },
  args: { url: '/products/novus-underarm-protector', m_on_sale: false },
};

export const PickASize = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    await waitFor(() => expect(view.getByRole('heading', { level: 2, name: 'Novus Underarm Protector 350N' })).toBeVisible());
    await expect(canvas.getByRole('dialog', { name: 'Novus Underarm Protector 350N' })).toBeVisible();
    // The head is the product page's: the brand links to its products and the review count to the reviews.
    await expect(view.getByRole('link', { name: 'Shop all FWF' })).toBeVisible();
    await expect(view.getByRole('img', { name: 'Rated 4.8 out of 5' })).toBeVisible();
    await expect(view.getByRole('link', { name: '126 reviews' })).toHaveAttribute('href', '/products/novus-underarm-protector#product-reviews');
    await expect(view.getByText('Free US shipping over $375')).toBeVisible();

    // Every option starts on the first variant in stock, as in Dawn.
    await expect(view.getByRole('group', { name: 'Hand Right' })).toBeVisible();
    await expect(view.getByRole('group', { name: 'Size XS' })).toBeVisible();
    await expect(view.getByRole('button', { name: 'Add to cart' })).toBeVisible();

    // Picking a size loads that variant and keeps the choice.
    await userEvent.click(view.getByRole('radio', { name: 'M' }));
    await waitFor(() => expect(view.getByRole('group', { name: 'Size M' })).toBeVisible());
    await expect(view.getByRole('radio', { name: 'M' })).toBeChecked();
    await expect(view.getByText('In stock in Woodinville, WA')).toBeVisible();
    await expect(view.queryByText('Unit price')).toBeNull();
  },
};

/** The price follows the size picked: size M is on sale, and size S isn't. */
export const PriceFollowsTheSize = {
  args: { m_on_sale: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    await view.findByRole('group', { name: 'Size XS' });
    await expect(view.queryByText('Regular price')).toBeNull();
    await userEvent.click(view.getByRole('radio', { name: 'M' }));
    await waitFor(() => expect(view.getByText('Regular price').parentElement).toHaveTextContent('Regular price$24.95'));
    await expect(view.getByText('Sale price').parentElement).toHaveTextContent('Sale price$21.95');
    await userEvent.click(view.getByRole('radio', { name: 'S' }));
    await waitFor(() => expect(view.queryByText('Regular price')).toBeNull());
  },
};

/** A product with a unit price, as the store's floor cable wire has, shows it under the price. */
export const UnitPrice = {
  args: { url: cableWireUrl },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    await view.findByRole('heading', { level: 2, name: 'Body Cord and Floor Cable Wire' });
    await expect(view.getByText('Unit price').parentElement).toHaveTextContent('Unit price$1.00/ft');
  },
};

/**
 * A thumbnail under the photo shows its photo straight away and is marked, Next photo goes from the last round to the
 * first, and two quick clicks go on two photos even before the first slide ends.
 */
export const Photos = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    await waitFor(() => expect(view.getByRole('button', { name: 'Show photo 1' })).toHaveAttribute('aria-current', 'true'));
    await userEvent.click(view.getByRole('button', { name: 'Show photo 3' }));
    await waitFor(() => expect(view.getByRole('button', { name: 'Show photo 3' })).toHaveAttribute('aria-current', 'true'));
    await userEvent.click(view.getByRole('button', { name: 'Next photo' }));
    await waitFor(() => expect(view.getByRole('button', { name: 'Show photo 1' })).toHaveAttribute('aria-current', 'true'), { timeout: 5000 });
    await userEvent.dblClick(view.getByRole('button', { name: 'Next photo' }));
    await waitFor(() => expect(view.getByRole('button', { name: 'Show photo 3' })).toHaveAttribute('aria-current', 'true'), { timeout: 5000 });
  },
};

/** Size guide goes to the product's size chart page. */
export const SizeGuide = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    await expect(await view.findByRole('link', { name: 'Size guide' })).toHaveAttribute('href', '/pages/size-charts/underarm-protectors');
  },
};

export const Close = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const opener = canvas.getByRole('button', { name: 'Quick view' });
    await userEvent.click(opener);
    const view = dialog(canvasElement);
    await view.findByRole('heading', { level: 2, name: 'Novus Underarm Protector 350N' });
    await userEvent.click(view.getByRole('button', { name: 'Close' }));
    await expect(canvasElement.querySelector('[data-quick-view-dialog]')).not.toHaveAttribute('open');
    await expect(opener).toHaveFocus();
  },
};

/** While the product loads, skeletons hold its place in quick view's own layout. */
export const Loading = {
  args: { url: '/products/loading' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    await expect(view.getByRole('status')).toHaveTextContent('Loading product');
    await expect(canvas.getByRole('dialog', { name: 'Quick view' })).toBeVisible();
  },
};

export const Failed = {
  args: { url: '/products/missing' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Quick view' }));
    const view = dialog(canvasElement);
    const title = "We couldn't load this product";
    await expect(await view.findByRole('heading', { level: 2, name: title })).toBeVisible();
    await expect(canvas.getByRole('dialog', { name: title })).toBeVisible();
    await expect(view.getByRole('link', { name: 'View full details' })).toHaveAttribute('href', '/products/missing');
    // Trying again fails again here, and focus comes back to Try again.
    await userEvent.click(view.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(view.getByRole('button', { name: 'Try again' })).toHaveFocus());
  },
};
