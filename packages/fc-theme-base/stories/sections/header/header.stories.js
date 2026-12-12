import { expect, waitFor, within } from 'storybook/test';
import { loadScript, loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/header.liquid` as `sections/header-group.json` sets it up: the utility row's links are `_utility-link`
 * blocks beside the language and currency selectors, over the logo, the main menu and the search, account and cart
 * icons. Shown on a collection page with two items in the cart.
 */
export default {
  title: 'Sections/Header/Header',
  parameters: { layout: 'fullscreen' },
  // The layout loads the localization and search styles. The header loads its drawer and mega menu styles with a
  // print-media swap on load, which never fires for markup a story inserts. Its own styles load ahead too, so which
  // logo shows is settled before a play test reads it. Its sticky script loads ahead, so the header follows the page
  // from the play test's first scroll, here and in the page stories that take these loaders.
  loaders: [
    ...['component-localization-form.css', 'component-predictive-search.css', 'component-menu-drawer.css', 'component-mega-menu.css', 'section-header.css'].map(
      loadStylesheet,
    ),
    loadScript('sticky-header.js'),
  ],
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'collection' }, cart: { item_count: 2 } } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const utility = canvas.getByRole('navigation', { name: 'Store information' });
    await expect(within(utility).getAllByRole('link').map((link) => link.textContent.trim())).toEqual([
      'Home',
      'About us',
      'Contact',
      'Order tracking',
      'Returns',
    ]);
    await expect(within(utility).getByRole('link', { name: 'Returns' })).toHaveAttribute('href', '/pages/refund-policy');
    await expect(canvas.getAllByRole('button', { name: /United States \(USD \$\)/ }).length).toBeGreaterThan(0);
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
  },
};

/**
 * On the homepage and About page the header sits over the hero photo, so it shows Theme settings > Logo > Light logo
 * in place of the logo. The home link keeps the store's name. The bar only has room for the logo from 1250px.
 */
export const OverHeroPhoto = {
  parameters: { viewport: { options: { wide: { name: 'Wide', styles: { width: '1280px', height: '800px' } } } } },
  globals: { viewport: { value: 'wide' } },
  // The header is see-through here; on the page, the hero photo is behind it.
  decorators: [(story) => `<div style="background: #18181b">${story()}</div>`],
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'index' }, cart: { item_count: 2 } } }),
  play: async ({ canvas }) => {
    const home = canvas.getByRole('link', { name: 'Fencing Club' });
    await expect(within(home).getByRole('img', { name: 'Fencing Club' })).toHaveAttribute('src', expect.stringContaining('fencing-club-logo-light'));
  },
};

/** With both selectors switched off, neither the utility row nor the menu offers a language or currency. */
export const WithoutSelectors = {
  args: { enable_language_selector: false, enable_country_selector: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /United States/ })).toBeNull();
    await expect(canvas.queryByRole('button', { name: /English/ })).toBeNull();
  },
};

// The homepage's header over a dark page to scroll: the header floats over the hero from 990px, as the layout's
// `header-group--overlay` sets it up there. base.css hides an empty div, so the page is a span.
const overHeroPage = (stickyType) => ({
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  decorators: [(story) => `<div class="header-group header-group--overlay">${story()}</div><span style="display: block; height: 300vh; background: #18181b"></span>`],
  render: OverHeroPhoto.render,
  args: { sticky_header_type: stickyType },
});

const logo = (canvas) => within(canvas.getByRole('link', { name: 'Fencing Club' })).getByRole('img', { name: 'Fencing Club' });
const onScreen = (canvas) => canvas.getByRole('banner').getBoundingClientRect().bottom > 0;
const atTop = (canvas) => canvas.getByRole('banner').getBoundingClientRect().top >= 0;

/** Scrolls a pixel at a time towards `step`'s sign until `check` passes, so the header sees a scroll in that direction. */
const scrollUntil = async (from, step, check) => {
  let y = from;
  await waitFor(() => {
    window.scrollTo(0, (y += step));
    check();
  });
};

/**
 * Sticky header: On scroll up, the store's setting. The header leaves as the shopper scrolls down and comes back,
 * solid, when they scroll up. At the top of the page it's see-through over the hero again.
 */
export const StickyOnScrollUp = {
  ...overHeroPage('on-scroll-up'),
  play: async ({ canvas }) => {
    await scrollUntil(1200, 1, () => expect(onScreen(canvas)).toBe(false));
    await scrollUntil(1000, -1, () => expect(atTop(canvas) && onScreen(canvas)).toBe(true));
    await expect(logo(canvas)).toHaveAttribute('src', expect.not.stringContaining('fencing-club-logo-light'));
    window.scrollTo(0, 0);
    await waitFor(() => expect(logo(canvas)).toHaveAttribute('src', expect.stringContaining('fencing-club-logo-light')));
  },
};

/** Sticky header: Always. The header stays at the top of the screen and turns solid once the shopper is past it. */
export const StickyAlways = {
  ...overHeroPage('always'),
  play: async ({ canvas }) => {
    await scrollUntil(1200, 1, () => {
      expect(atTop(canvas) && onScreen(canvas)).toBe(true);
      expect(logo(canvas)).toHaveAttribute('src', expect.not.stringContaining('fencing-club-logo-light'));
    });
    window.scrollTo(0, 0);
    await waitFor(() => expect(logo(canvas)).toHaveAttribute('src', expect.stringContaining('fencing-club-logo-light')));
  },
};

/** Sticky header: Off. The header scrolls away with the page and stays see-through over the hero. */
export const StickyOff = {
  ...overHeroPage('none'),
  play: async ({ canvas }) => {
    await scrollUntil(1200, 1, () => expect(onScreen(canvas)).toBe(false));
    await expect(logo(canvas)).toHaveAttribute('src', expect.stringContaining('fencing-club-logo-light'));
    window.scrollTo(0, 0);
  },
};
