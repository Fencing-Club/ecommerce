import { expect, within } from 'storybook/test';
import brands from '../../content/brands-source.json';
import { cardProducts, products } from '../fixtures.js';
import { snippet } from '../liquid.js';
import catalog from '../store-catalog.json';
import { product } from '../store.js';

// Every other brand with a logo, each with its first product in the store snapshot.
const brandVendors = Object.keys(brands).filter((vendor) => brands[vendor]);
const brandProducts = brandVendors.map((vendor) => {
  const entry = catalog.products.find((candidate) => candidate.vendor === vendor);
  if (!entry) throw new Error(`The store snapshot has no ${vendor} product.`);
  return product(entry.handle);
});

/**
 * `snippets/ui-product-card.liquid`: the one product card for the homepage, collections, search and the product
 * page's recommendations. The protection level sits top left, Sale or Sold out top right and another brand's logo
 * bottom left. Hovering fades those out, grows the photo a little and shows arrows and a progress bar; touch screens
 * swipe and get quick add. A color with its own photo shows it when pointed at or focused, and keeps it when chosen.
 */
export default {
  title: 'Components/Product card',
  render: (args) => `<div style="max-width: 23rem">${snippet('ui-product-card')(args)}</div>`,
  args: { product: cardProducts.sale, card_id: 'card-811', show_price: true },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'FIE 800N Competition Jacket' })).toBeVisible();
    for (const link of canvas.getAllByRole('link', { name: 'FIE 800N Competition Jacket' })) {
      await expect(link).toHaveAttribute('href', '#product-811');
    }
    await expect(canvas.getByText('800N FIE')).toBeVisible();
    await expect(canvas.getByText('20% off')).toBeVisible();
    await expect(canvas.getByText('$239.20')).toBeVisible();
    await expect(canvas.getByText('$299')).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'Fence With Fun (FWF)' })).toBeVisible();
    await expect(canvas.getByText('5 colors: White, Black, Navy, Red, Blue')).toBeInTheDocument();
    await expect(canvas.getByText('+2')).toBeVisible();
  },
};

export const PhotoCarousel = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const segments = canvasElement.querySelectorAll('.ui-product-card__segment');
    await expect(segments).toHaveLength(4);
    await expect(segments[0]).toHaveAttribute('data-current');

    // The arrows draw their chevrons at the icon's default size.
    for (const arrow of canvas.getAllByRole('button', { name: /photo$/ })) {
      await expect(arrow.querySelector('svg')).toHaveAttribute('width', '16');
    }

    await userEvent.hover(canvas.getAllByRole('link', { name: 'FIE 800N Competition Jacket' })[0]);
    await userEvent.click(canvas.getByRole('button', { name: 'Next photo' }));
    await expect(segments[1]).toHaveAttribute('data-current');
    await expect(segments[0]).not.toHaveAttribute('data-current');

    // Going back from the first photo wraps round to the last.
    await userEvent.click(canvas.getByRole('button', { name: 'Previous photo' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Previous photo' }));
    await expect(segments[3]).toHaveAttribute('data-current');
  },
};

/** Pointing at a color shows its photo without choosing it; moving away puts the photo back. */
export const ColorPreview = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const segments = canvasElement.querySelectorAll('.ui-product-card__segment');
    const white = canvas.getByRole('button', { name: 'Show White' });
    const navy = canvas.getByRole('button', { name: 'Show Navy' });

    await userEvent.hover(canvas.getByRole('button', { name: 'Show Black' }));
    await expect(segments[1]).toHaveAttribute('data-current');
    await expect(white).toHaveAttribute('aria-pressed', 'true');

    // Navy's photo isn't among the card's four, so it takes the first place while it shows.
    await userEvent.hover(navy);
    await expect(canvas.getByAltText('FIE 800N Competition Jacket, photo 5')).toBeInTheDocument();
    await expect(segments[0]).toHaveAttribute('data-current');

    await userEvent.unhover(navy);
    await expect(canvas.queryByAltText('FIE 800N Competition Jacket, photo 5')).not.toBeInTheDocument();
    await expect(canvas.getByAltText('FIE 800N Competition Jacket, photo 1')).toBeInTheDocument();
    await expect(white).toHaveAttribute('aria-pressed', 'true');
    for (const link of canvas.getAllByRole('link', { name: 'FIE 800N Competition Jacket' })) {
      await expect(link).toHaveAttribute('href', '#product-811');
    }

    // Moving from Navy to Black and choosing it puts the card's own first photo back.
    await userEvent.hover(navy);
    await userEvent.click(canvas.getByRole('button', { name: 'Show Black' }));
    await expect(canvas.queryByAltText('FIE 800N Competition Jacket, photo 5')).not.toBeInTheDocument();
    await expect(canvas.getByAltText('FIE 800N Competition Jacket, photo 1')).toBeInTheDocument();
    await expect(segments[1]).toHaveAttribute('data-current');
  },
};

/** Tabbing onto a color shows its photo, Enter chooses it, and tabbing past the colors puts back the chosen photo. */
export const ColorPreviewByKeyboard = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const segments = canvasElement.querySelectorAll('.ui-product-card__segment');
    const white = canvas.getByRole('button', { name: 'Show White' });
    const black = canvas.getByRole('button', { name: 'Show Black' });

    // The photo link and the name come first.
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await expect(white).toHaveFocus();
    await userEvent.tab();
    await expect(black).toHaveFocus();
    await expect(segments[1]).toHaveAttribute('data-current');
    await expect(white).toHaveAttribute('aria-pressed', 'true');

    await userEvent.tab();
    await expect(canvas.getByAltText('FIE 800N Competition Jacket, photo 5')).toBeInTheDocument();
    await userEvent.tab({ shift: true });
    await expect(black).toHaveFocus();
    await expect(canvas.queryByAltText('FIE 800N Competition Jacket, photo 5')).not.toBeInTheDocument();
    await expect(segments[1]).toHaveAttribute('data-current');

    await userEvent.keyboard('{Enter}');
    await expect(black).toHaveAttribute('aria-pressed', 'true');
    await expect(white).toHaveAttribute('aria-pressed', 'false');

    await userEvent.tab();
    await userEvent.tab();
    await expect(canvas.queryByAltText('FIE 800N Competition Jacket, photo 5')).not.toBeInTheDocument();
    await expect(segments[1]).toHaveAttribute('data-current');
  },
};

/** A color with its own photo is a button: one among the card's photos moves there, any other takes the first place. */
export const ColorPhotos = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const white = canvas.getByRole('button', { name: 'Show White' });
    const black = canvas.getByRole('button', { name: 'Show Black' });
    await expect(white).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(black);
    await expect(black).toHaveAttribute('aria-pressed', 'true');
    await expect(white).toHaveAttribute('aria-pressed', 'false');
    await expect(canvasElement.querySelectorAll('.ui-product-card__segment')[1]).toHaveAttribute('data-current');
    for (const link of canvas.getAllByRole('link', { name: 'FIE 800N Competition Jacket' })) {
      await expect(link).toHaveAttribute('href', '#product-811?variant=8111');
    }

    await userEvent.click(canvas.getByRole('button', { name: 'Show Navy' }));
    await expect(canvas.getByAltText('FIE 800N Competition Jacket, photo 5')).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('.ui-product-card__segment')[0]).toHaveAttribute('data-current');
  },
};

export const OwnBrand = {
  args: { product: cardProducts.ownBrand, card_id: 'card-812' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('350N')).toBeVisible();
    await expect(canvas.getByText('$89')).toBeVisible();
    // Our own brand shows no logo, and one photo needs no arrows.
    await expect(canvas.queryByRole('img', { name: 'Fencing Club' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Next photo' })).not.toBeInTheDocument();
    await expect(canvas.queryByText(/% off/)).not.toBeInTheDocument();
  },
};

export const SoldOut = {
  args: { product: cardProducts.soldOut, card_id: 'card-813', show_add: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Sold out')).toBeVisible();
    await expect(canvas.queryByText(/% off/)).not.toBeInTheDocument();
    // A sold-out card shows its price without the sale, and offers nothing to add.
    await expect(canvas.queryByText('$99.00')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument();
  },
};

export const QuickAdd = {
  args: { product: cardProducts.single, card_id: 'card-814', show_add: true, section_id: 'story' },
  play: async ({ canvasElement }) => {
    // Quick add shows on touch screens only, so pointer screens hide it. A single-variant product goes straight in
    // the cart.
    const add = canvasElement.querySelector('.ui-product-card__quick-add button');
    await expect(add).toHaveAttribute('type', 'submit');
    await expect(add).toHaveAttribute('aria-label', 'Add to cart');
    await expect(add).toHaveAttribute('aria-describedby', 'card-814');
  },
};

export const QuickAddWithOptions = {
  args: { show_add: true, section_id: 'story' },
  play: async ({ canvasElement }) => {
    // With sizes or colors to pick, quick add leads to them instead.
    const choose = canvasElement.querySelector('a.ui-product-card__quick-add');
    await expect(choose).toHaveAttribute('href', '#product-811');
    await expect(choose).toHaveAttribute('aria-label', 'Choose options');
    await expect(choose).toHaveAttribute('aria-describedby', 'card-811');
  },
};

export const QuickView = {
  args: { show_add: true, quick_view: true, section_id: 'story' },
  play: async ({ canvas, canvasElement }) => {
    // Pointers get the eye button on hover; touch screens get + instead, which pointer screens hide. Both open quick
    // view.
    const quickView = canvas.getByRole('button', { name: 'Quick view' });
    await expect(quickView).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(quickView).toHaveAttribute('aria-describedby', 'card-811');
    await expect(quickView).toHaveAttribute('data-quick-view', '#product-811');
    const touch = canvasElement.querySelector('button.ui-product-card__quick-add');
    await expect(touch).toHaveAttribute('aria-label', 'Choose options');
    await expect(touch).toHaveAttribute('data-quick-view', '#product-811');
  },
};

export const LongName = {
  args: { product: cardProducts.longName, card_id: 'card-815' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Stretch Fencing Pants 800N FIE with Adjustable Suspenders and Reinforced Knees' }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole('img', { name: 'Blaise Freres (BF)' })).toBeVisible();
  },
};

export const NoImage = {
  args: { product: { ...products[1], featured_image: null }, card_id: 'card-802' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('img')).not.toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: 'Fencing glove' })).toBeVisible();
  },
};

export const Search = {
  args: { variant: 'search' },
  play: async ({ canvas }) => {
    const card = canvas.getByRole('article');
    await expect(card).toHaveClass('ui-product-card--search');
    // The predictive search row shows the photo, name and price only.
    await expect(within(card).queryByText('800N FIE')).not.toBeInTheDocument();
    await expect(within(card).queryByText('20% off')).not.toBeInTheDocument();
  },
};

/** Every other brand's logo, each on one of its own products, from the Brand entries the content pack installs. */
export const AllBrands = {
  render: () =>
    `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr)); gap: 2.4rem 1.6rem">${brandProducts
      .map((entry) => snippet('ui-product-card')({ product: entry, card_id: `card-${entry.id}`, show_price: true }))
      .join('')}</div>`,
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('article')).toHaveLength(brandVendors.length);
    for (const vendor of brandVendors) await expect(canvas.getByRole('img', { name: vendor })).toBeVisible();
  },
};
