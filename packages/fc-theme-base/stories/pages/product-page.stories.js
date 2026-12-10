import { expect, waitFor, within } from 'storybook/test';
import { articles, cardProducts, detailsJacket, detailsParts, kitPieces, productPageProduct, sectionHeader } from '../fixtures.js';
import { assetUrl, loadModule, section } from '../liquid.js';
import footer from '../sections/footer/footer.stories.js';
import header from '../sections/header/header.stories.js';
import mainProduct from '../sections/product/main-product.stories.js';
import productDetails from '../sections/product/product-details.stories.js';

// The product with every part's data: the main product story's options and stock with the details story's specs,
// care, questions and reviews, plus a kit and linked Journal articles.
const product = () => {
  const main = productPageProduct(9204);
  return {
    ...main,
    metafields: {
      ...detailsJacket.metafields,
      custom: { ...detailsJacket.metafields.custom, ...main.metafields.custom, kit: { value: kitPieces }, articles: { value: articles } },
      reviews: main.metafields.reviews,
    },
  };
};

const storageKey = 'fc:recently-viewed';
const viewed = {
  'grip-glove': { handle: 'grip-glove', title: 'Grip Fencing Glove', url: '#grip-glove', price: 3450, featured_image: assetUrl('collection-grip-fencing-glove.jpg') },
};

/** Puts a product in this browser's history and answers Shopify's product JSON for it while the story runs. */
const recentlyViewed = () => {
  const storeFetch = window.fetch;
  window.fetch = async (input, init) => {
    const handle = String(input instanceof Request ? input.url : input).match(/products\/([^.?]+)\.js/)?.[1];
    if (handle) return viewed[handle] ? new Response(JSON.stringify(viewed[handle])) : new Response('', { status: 404 });
    return storeFetch(input, init);
  };
  localStorage.setItem(storageKey, JSON.stringify(Object.keys(viewed)));
  return () => {
    window.fetch = storeFetch;
    localStorage.removeItem(storageKey);
  };
};

/**
 * The product page as `templates/product.json` stacks it, between the header and footer: the buy box with Complete
 * the kit, then Overview, Specs, Care, Reviews and Questions, You might also like, From the Journal and Recently
 * viewed. You might also like renders Shopify's recommendations as the server would; its script's fetch for fresh ones
 * fails here and leaves them.
 */
export default {
  title: 'Pages/Product page',
  parameters: { layout: 'fullscreen' },
  loaders: [...(mainProduct.loaders ?? []), ...(productDetails.loaders ?? []), loadModule('recently-viewed.js')],
  beforeEach: recentlyViewed,
  render: () =>
    [
      header.render(header.args),
      mainProduct.render({ variant: 9204, kit: kitPieces, spacer: false }),
      section('product-details', { blocks: detailsParts, variables: { product: product(), pages: { contact: { url: '/pages/contact' } } } })({}),
      section('related-products', {
        variables: {
          product: product(),
          recommendations: { performed: true, products_count: 4, products: [cardProducts.ownBrand, cardProducts.sale, cardProducts.single, cardProducts.soldOut] },
        },
      })({ heading: 'You might also like', products_to_show: 4, columns_desktop: 4, columns_mobile: '2', padding_top: 36, padding_bottom: 28 }),
      section('journal-highlights', {
        staticBlocks: [sectionHeader(null, 'From the Journal', { label: 'View all', link: '#journal' }, 'md')],
        variables: { product: product() },
      })({ source: 'product', read_label: 'Read more' }),
      section('recently-viewed')({ limit: 6 }),
      footer.render({}),
    ].join(''),
};

export const EveryPart = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Novus Underarm Protector 350N' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add 3 to cart, $179.95' })).toBeVisible();
    await expect(canvas.getByRole('navigation', { name: 'On this page' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'You might also like' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'From the Journal' })).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { level: 2, name: 'Recently viewed' })).toBeVisible());
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};

/** Once the buy bar shows, its link to the section under it is marked as the current one. */
export const BuyBarMarksSection = {
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector('[data-product-sticky]');
    const specs = canvasElement.querySelector('#product-specs');
    window.scrollTo(0, specs.getBoundingClientRect().top + window.scrollY - 40);
    await waitFor(() => expect(bar).toBeVisible());
    // Its own name, apart from the details section's On this page.
    await expect(within(bar).getByRole('navigation', { name: 'Jump to a section' })).toBeVisible();
    await waitFor(() => expect(within(bar).getByRole('link', { name: 'Specs' })).toHaveAttribute('aria-current', 'true'));
    await expect(within(bar).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
    window.scrollTo(0, 0);
  },
};

/** The buy bar covers whatever scrolls under it, including positioned content further down the page. */
export const BuyBarAbovePage = {
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector('[data-product-sticky]');
    const specs = canvasElement.querySelector('#product-specs');
    // Positioned content after the buy box, as review apps and sticky parts add.
    specs.style.position = 'relative';
    window.scrollTo(0, specs.getBoundingClientRect().top + window.scrollY - 30);
    await waitFor(() => expect(bar).toBeVisible());
    const box = bar.getBoundingClientRect();
    for (const x of [0.25, 0.5, 0.75].map((share) => box.left + box.width * share)) {
      await expect(bar.contains(document.elementFromPoint(x, box.top + box.height / 2))).toBe(true);
    }
    specs.style.position = '';
    window.scrollTo(0, 0);
  },
};

/**
 * On desktop the header and the buy bar take turns at the top. Scrolling back up brings the header back, which marks
 * itself shopify-section-header-sticky, and the bar slides away until the header hides again. The header's scroll script
 * is inline in its section and doesn't run here, so the story sets the classes the script sets.
 */
export const HeaderAndBuyBarTakeTurns = {
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector('[data-product-sticky]');
    const header = canvasElement.querySelector('.section-header');
    const specs = canvasElement.querySelector('#product-specs');
    window.scrollTo(0, specs.getBoundingClientRect().top + window.scrollY);
    await waitFor(() => expect(bar).toBeVisible());
    header.classList.add('shopify-section-header-sticky');
    await waitFor(() => expect(bar).not.toBeVisible());
    header.classList.add('shopify-section-header-hidden');
    await waitFor(() => expect(bar).toBeVisible());
    header.classList.remove('shopify-section-header-sticky', 'shopify-section-header-hidden');
    window.scrollTo(0, 0);
  },
};

/** An open mega menu covers the buy box and photos under it, rather than sliding beneath them. */
export const MenuOverPage = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByText('Club Gear', { selector: 'summary span' }));
    const panel = canvasElement.querySelector('details[open] .mega-menu__content');
    await waitFor(() => expect(panel).toBeVisible());
    const box = panel.getBoundingClientRect();
    // Points over the photos and over the buy box, both under the panel.
    for (const x of [box.left + box.width * 0.2, box.left + box.width * 0.7]) {
      await expect(panel.contains(document.elementFromPoint(x, box.top + box.height * 0.6))).toBe(true);
    }
  },
};
