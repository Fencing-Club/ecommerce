import { expect, within } from 'storybook/test';
import { collectionMenu, storeCart } from '../fixtures.js';
import cartItems, { withoutScripts } from '../sections/cart/cart-items.stories.js';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, cartItems, newsletter, footer];

/**
 * The cart page as `templates/cart.json` lays it out, between the header and footer groups, with three lines in the
 * cart. The header's cart icon counts them.
 */
export default {
  title: 'Pages/Cart page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: () => withoutScripts(templatePage('cart', { globals: { cart: storeCart(), routes: collectionMenu.routes } })()),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: /Your cart/ })).toBeVisible();
    await expect(within(main).getByRole('link', { name: 'Competition jacket 350N' })).toBeVisible();
    await expect(within(main).getByRole('region', { name: 'Order summary' })).toBeVisible();
    // Testing Library counts the cart's own <header> as a banner too, so the site header is the first.
    await expect(within(canvas.getAllByRole('banner')[0]).getByRole('link', { name: /Cart/ })).toHaveTextContent('4 items');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
