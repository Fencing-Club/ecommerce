import { expect, waitFor, within } from 'storybook/test';
import { cardProducts, detailsJacket, kitPieces, productPageProduct } from '../fixtures.js';
import { loadModule } from '../liquid.js';
import footer from '../sections/footer/footer.stories.js';
import header from '../sections/header/header.stories.js';
import mainProduct from '../sections/product/main-product.stories.js';
import productDetails from '../sections/product/product-details.stories.js';
import relatedProducts from '../sections/product/related-products.stories.js';
import { templatePage } from '../templates.js';

// The product with every part's data: the main product story's options and stock with the details story's specs,
// care, questions, reviews and linked Journal articles, plus a kit.
const product = () => {
  const main = productPageProduct(9204);
  return {
    ...main,
    metafields: {
      ...detailsJacket.metafields,
      custom: { ...detailsJacket.metafields.custom, ...main.metafields.custom, buy_box_module: { value: 'Complete the kit' }, sold_with: { value: kitPieces } },
      reviews: main.metafields.reviews,
    },
  };
};

const storageKey = 'fc:recently-viewed';

/** Starts this browser's Recently viewed history with another product, and clears it after the story. */
const viewedBefore = () => {
  localStorage.setItem(storageKey, JSON.stringify(['grip-glove']));
  return () => localStorage.removeItem(storageKey);
};

/**
 * The product page as `templates/product.json` stacks it, between the header and footer groups: the breadcrumbs, the
 * buy box with Complete the kit, then Overview, Specifications, Care, Reviews, Questions and Related guides, then You
 * might also like. The product has no disclosures, so the Disclosures part shows nothing. Recently viewed isn't on the page,
 * but the visit still joins its history. You might also like renders Shopify's recommendations as the server would;
 * its script's fetch for fresh ones fails here and leaves them.
 */
export default {
  title: 'Pages/Product page',
  parameters: { layout: 'fullscreen' },
  loaders: [...[header, mainProduct, productDetails, relatedProducts, footer].flatMap((story) => story.loaders ?? []), loadModule('recently-viewed.js')],
  beforeEach: viewedBefore,
  render: templatePage('product', {
    variables: {
      product: product(),
      recommendations: { performed: true, products_count: 4, products: [cardProducts.ownBrand, cardProducts.sale, cardProducts.single, cardProducts.soldOut] },
    },
    // A US shopper paying in dollars, so the ships line gives arrival dates.
    globals: { cart: { currency: { iso_code: 'USD', symbol: '$' } } },
  }),
};

export const EveryPart = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 1, name: 'Novus Underarm Protector 350N' })).toBeVisible();
    await expect(canvas.getByText('Free 30-day returns')).toBeVisible();
    await expect(canvas.getByRole('list', { name: 'Complete the kit' })).toBeVisible();
    await expect(canvas.getByRole('navigation', { name: 'On this page' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'You might also like' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Related guides' })).toBeVisible();
    await expect(canvas.queryByRole('heading', { level: 2, name: 'Recently viewed' })).toBeNull();
    // The visit still puts this product at the front of the history that collection pages show.
    await waitFor(() => expect(JSON.parse(localStorage.getItem(storageKey))).toEqual(['novus-underarm-protector', 'grip-glove']));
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
    await waitFor(() => expect(within(bar).getByRole('link', { name: 'Specifications' })).toHaveAttribute('aria-current', 'true'));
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
 * On desktop the header and the buy bar take turns at the top. Scrolling down hides the header and the bar slides in.
 * Scrolling back up brings the header back, and the bar slides away until the header hides again. The page scrolls
 * smoothly, so the story jumps a few pixels at a time, and the header sees each scroll's direction. It keeps jumping
 * until the page settles, since the header measures itself and moves on the next frame.
 */
export const HeaderAndBuyBarTakeTurns = {
  play: async ({ canvas, canvasElement }) => {
    const bar = canvasElement.querySelector('[data-product-sticky]');
    const headerOnScreen = () => canvas.getByRole('banner').getBoundingClientRect().bottom > 0;
    let top = window.scrollY + canvasElement.querySelector('#product-specs').getBoundingClientRect().top;
    const scrollUntil = (step, check) =>
      waitFor(
        () => {
          window.scrollTo({ top: (top += step), behavior: 'instant' });
          check();
        },
        { timeout: 3000 },
      );
    await scrollUntil(4, () => {
      expect(headerOnScreen()).toBe(false);
      expect(bar).toBeVisible();
    });
    await scrollUntil(-4, () => {
      expect(headerOnScreen()).toBe(true);
      expect(bar).not.toBeVisible();
    });
    await scrollUntil(4, () => {
      expect(headerOnScreen()).toBe(false);
      expect(bar).toBeVisible();
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  },
};

/** An open mega menu covers the buy box and photos under it, rather than sliding beneath them. */
export const MenuOverPage = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByText('Club Gear', { selector: 'summary span' }));
    const panel = canvasElement.querySelector('details[open] .mega-menu__content');
    await waitFor(() => expect(panel).toBeVisible());
    // The panel slides in, so it's measured once it has, and again while the page around it settles.
    await Promise.all(panel.getAnimations().map((animation) => animation.finished));
    await waitFor(() => {
      const box = panel.getBoundingClientRect();
      // Points over the photos and over the buy box, both under the panel.
      for (const x of [box.left + box.width * 0.2, box.left + box.width * 0.7]) {
        expect(panel.contains(document.elementFromPoint(x, box.top + box.height * 0.6))).toBe(true);
      }
    });
  },
};
