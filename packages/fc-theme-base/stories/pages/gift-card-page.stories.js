import { expect, waitFor, within } from 'storybook/test';
import { giftCardProduct } from '../fixtures.js';
import { loadModule, loadStylesheet } from '../liquid.js';
import footer from '../sections/footer/footer.stories.js';
import header from '../sections/header/header.stories.js';
import mainProduct from '../sections/product/main-product.stories.js';
import productDetails from '../sections/product/product-details.stories.js';
import { templatePage } from '../templates.js';

/**
 * A gift card's page as `templates/product.gift-card.json` stacks it, between the header and footer groups: the
 * breadcrumbs, the card preview and How it works beside the buy box, the questions, then Gift ideas for fencers from
 * the articles the card links. The card is emailed, so the buy box has no shipping note, no rewards and no buy bar.
 */
export default {
  title: 'Pages/Gift card page',
  parameters: { layout: 'fullscreen' },
  loaders: [
    ...[header, mainProduct, productDetails, footer].flatMap((story) => story.loaders ?? []),
    loadStylesheet('section-gift-card.css'),
    loadStylesheet('section-shell.css'),
    loadModule('product-gift-recipient.js'),
  ],
  render: templatePage('product.gift-card', {
    variables: { product: giftCardProduct() },
    globals: { cart: { currency: { iso_code: 'USD', symbol: '$' } } },
  }),
};

export const GiftCard = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Gift card' })).toBeVisible();
    await expect(canvas.getByText('What you get')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'How it works' })).toBeVisible();
    // The amounts read Amount, without repeating the chosen one, and nothing says shipping is worked out at checkout.
    await expect(canvas.getByRole('group', { name: 'Amount' })).toBeVisible();
    await expect(canvas.getByRole('radio', { name: '$50' })).toBeChecked();
    await expect(canvas.queryByText(/calculated at checkout/)).toBeNull();
    await expect(canvas.getByText('Delivered by email')).toBeVisible();
    await expect(canvas.getByText('Right after checkout')).toBeVisible();
    await expect(canvas.getByText('Never expires')).toBeVisible();
    // The questions show on the page, with no row to open them and no On this page links.
    await expect(canvas.getByRole('heading', { level: 2, name: 'Questions' })).toBeVisible();
    await expect(canvas.getByText('Does it expire?')).toBeVisible();
    await expect(canvas.queryByRole('navigation', { name: 'On this page' })).toBeNull();
    const ideas = canvas.getByRole('heading', { level: 2, name: 'Gift ideas for fencers' }).closest('section');
    await expect(within(ideas).getAllByRole('heading', { level: 3 })).toHaveLength(3);
  },
};

/** Ticking Send as a gift turns the preview and the delivery line to the recipient. */
export const SendingAsAGift = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Send as a gift' }));
    await expect(canvas.getByText('What they get')).toBeVisible();
    await expect(canvas.getByText('On your send date, or right after checkout')).toBeVisible();
    await expect(canvas.getByText('Right after checkout')).not.toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: 'Recipient name' }), 'Sam Lee');
    await waitFor(() => expect(canvas.getByText('What Sam gets')).toBeVisible());
  },
};
