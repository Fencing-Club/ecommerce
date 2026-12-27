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

// The hex nut's photos as the store describes them: Red's, the first, and Yellow's, the fifth.
const firstPhoto = 'Ultralight Hex Nut';
const yellowPhoto = 'Ultralight Hex Nut - alternate view 5';

// The store's floor cable wire, sold by the foot, with a unit price.
const cableWire = product('body-cord-and-floor-cable-wire');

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
    await expect(canvas.getByRole('heading', { name: 'Saber Electric Pro-Grip Glove 800N (FIE)' })).toBeVisible();
    for (const link of canvas.getAllByRole('link', { name: 'Saber Electric Pro-Grip Glove 800N (FIE)' })) {
      await expect(link).toHaveAttribute('href', '#product-811');
    }
    await expect(canvas.getByText('800N FIE')).toBeVisible();
    await expect(canvas.getByText('11% off')).toBeVisible();
    await expect(canvas.getByText('$42.95')).toBeVisible();
    await expect(canvas.getByText('$48')).toBeVisible();
    await expect(canvas.queryByText('Unit price')).toBeNull();
  },
};

/** A product with a unit price shows it under the price. */
export const UnitPrice = {
  args: { product: cableWire, card_id: `card-${cableWire.id}` },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Unit price').parentElement).toHaveTextContent('Unit price$1.00/ft');
  },
};

/** The card steps through every one of the glove's six photos. */
export const PhotoCarousel = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const segments = canvasElement.querySelectorAll('.ui-product-card__segment');
    await expect(segments).toHaveLength(6);
    await expect(segments[0]).toHaveAttribute('data-current');

    // The arrows draw their chevrons at the icon's default size.
    for (const arrow of canvas.getAllByRole('button', { name: /photo$/ })) {
      await expect(arrow.querySelector('svg')).toHaveAttribute('width', '16');
    }

    // Photos after the first aren't on the page until the shopper reaches for them. Pointing builds them and readies
    // the next one, and moving on gives the rest their sources.
    const photoAlt = /^Saber Electric Pro-Grip Glove 800N \(FIE\)/;
    await expect(canvas.getAllByAltText(photoAlt)).toHaveLength(1);
    await expect(canvas.getByAltText(photoAlt)).toHaveAttribute('src');

    await userEvent.hover(canvas.getAllByRole('link', { name: 'Saber Electric Pro-Grip Glove 800N (FIE)' })[0]);
    const photos = canvas.getAllByAltText(photoAlt);
    await expect(photos).toHaveLength(6);
    await expect(photos[1]).toHaveAttribute('src');
    await expect(photos[2]).not.toHaveAttribute('src');
    await userEvent.click(canvas.getByRole('button', { name: 'Next photo' }));
    for (const photo of photos) await expect(photo).toHaveAttribute('src');
    await expect(segments[1]).toHaveAttribute('data-current');
    await expect(segments[0]).not.toHaveAttribute('data-current');

    // Going back from the first photo wraps round to the last.
    await userEvent.click(canvas.getByRole('button', { name: 'Previous photo' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Previous photo' }));
    await expect(segments[5]).toHaveAttribute('data-current');
  },
};

/** A product in colors lists them, shows up to three and counts the rest. */
export const Colors = {
  args: { product: cardProducts.colors, card_id: 'card-816' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('49% off')).toBeVisible();
    await expect(canvas.getByText('5 colors: Red, Silver, Yellow, Blue, Black')).toBeInTheDocument();
    await expect(canvas.getByText('+2')).toBeVisible();
  },
};

/** Pointing at a color shows its photo without choosing it; moving away puts the photo back. */
export const ColorPreview = {
  args: { product: cardProducts.colors, card_id: 'card-816' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const segments = canvasElement.querySelectorAll('.ui-product-card__segment');
    const red = canvas.getByRole('button', { name: 'Show Red' });
    const yellow = canvas.getByRole('button', { name: 'Show Yellow' });

    await userEvent.hover(canvas.getByRole('button', { name: 'Show Silver' }));
    await expect(segments[1]).toHaveAttribute('data-current');
    await expect(red).toHaveAttribute('aria-pressed', 'true');

    // The card shows every photo, so pointing at Yellow moves to its photo, the fifth.
    await userEvent.hover(yellow);
    await expect(canvas.getByAltText(yellowPhoto)).toBeInTheDocument();
    await expect(segments[4]).toHaveAttribute('data-current');

    await userEvent.unhover(yellow);
    await expect(segments[0]).toHaveAttribute('data-current');
    await expect(red).toHaveAttribute('aria-pressed', 'true');
    for (const link of canvas.getAllByRole('link', { name: 'Ultralight Hex Nut' })) {
      await expect(link).toHaveAttribute('href', '#product-816');
    }

    // Moving from Yellow to Silver and choosing it keeps Silver's photo.
    await userEvent.hover(yellow);
    await userEvent.click(canvas.getByRole('button', { name: 'Show Silver' }));
    await expect(canvas.getByAltText(firstPhoto)).toBeInTheDocument();
    await expect(segments[1]).toHaveAttribute('data-current');
  },
};

/** Tabbing onto a color shows its photo, Enter chooses it, and tabbing past the colors puts back the chosen photo. */
export const ColorPreviewByKeyboard = {
  args: { product: cardProducts.colors, card_id: 'card-816' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const segments = canvasElement.querySelectorAll('.ui-product-card__segment');
    const red = canvas.getByRole('button', { name: 'Show Red' });
    const silver = canvas.getByRole('button', { name: 'Show Silver' });

    // The photo link and the name come first.
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await expect(red).toHaveFocus();
    await userEvent.tab();
    await expect(silver).toHaveFocus();
    await expect(segments[1]).toHaveAttribute('data-current');
    await expect(red).toHaveAttribute('aria-pressed', 'true');

    await userEvent.tab();
    await expect(segments[4]).toHaveAttribute('data-current');
    await userEvent.tab({ shift: true });
    await expect(silver).toHaveFocus();
    await expect(segments[1]).toHaveAttribute('data-current');

    await userEvent.keyboard('{Enter}');
    await expect(silver).toHaveAttribute('aria-pressed', 'true');
    await expect(red).toHaveAttribute('aria-pressed', 'false');

    await userEvent.tab();
    await userEvent.tab();
    await expect(segments[1]).toHaveAttribute('data-current');
  },
};

/** A color with its own photo is a button that moves the card to that photo. */
export const ColorPhotos = {
  args: { product: cardProducts.colors, card_id: 'card-816' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const red = canvas.getByRole('button', { name: 'Show Red' });
    const silver = canvas.getByRole('button', { name: 'Show Silver' });
    await expect(red).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(silver);
    await expect(silver).toHaveAttribute('aria-pressed', 'true');
    await expect(red).toHaveAttribute('aria-pressed', 'false');
    await expect(canvasElement.querySelectorAll('.ui-product-card__segment')[1]).toHaveAttribute('data-current');
    for (const link of canvas.getAllByRole('link', { name: 'Ultralight Hex Nut' })) {
      await expect(link).toHaveAttribute('href', '#product-816?variant=81601');
    }

    await userEvent.click(canvas.getByRole('button', { name: 'Show Yellow' }));
    await expect(canvas.getByAltText(yellowPhoto)).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('.ui-product-card__segment')[4]).toHaveAttribute('data-current');
  },
};

/** A color without its own photo is a plain swatch, not a button. */
export const ColorsWithoutPhotos = {
  args: { product: cardProducts.longName, card_id: 'card-815' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Show White/Black' })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.queryByRole('button', { name: 'Show Black/Gunmetal' })).not.toBeInTheDocument();
    await expect(canvas.getByText('4 colors: White/Black, Black/Gunmetal, White/Grey, Blue/White')).toBeInTheDocument();
  },
};

export const OwnBrand = {
  args: { product: cardProducts.ownBrand, card_id: 'card-812' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('350N')).toBeVisible();
    await expect(canvas.getByText('$75.95')).toBeVisible();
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
    await expect(canvas.queryByText(/\$60/)).not.toBeInTheDocument();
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
    await expect(canvas.getByRole('heading', { name: 'ASICS Mens Gel-Rocket 12 Volleyball Shoe' })).toBeInTheDocument();
    await expect(canvas.getByRole('img', { name: 'ASICS' })).toBeVisible();
  },
};

export const NoImage = {
  args: { product: { ...products[1], featured_image: null, media: [] }, card_id: 'card-802' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('img')).not.toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: '3-Weapon Washable Pro-Grip Glove' })).toBeVisible();
  },
};

export const Search = {
  args: { variant: 'search' },
  play: async ({ canvas }) => {
    const card = canvas.getByRole('article');
    await expect(card).toHaveClass('ui-product-card--search');
    // The predictive search row shows the photo, name and price only.
    await expect(within(card).queryByText('800N FIE')).not.toBeInTheDocument();
    await expect(within(card).queryByText('11% off')).not.toBeInTheDocument();
  },
};

/** The predictive search row has no room for a unit price. */
export const SearchUnitPrice = {
  args: { variant: 'search', product: cableWire, card_id: `card-${cableWire.id}` },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('$1')).toBeVisible();
    await expect(canvas.queryByText('Unit price')).toBeNull();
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
