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

// A page that opens on a hero with Header over this section on: the root of its first section carries the hero's
// marker, and the header group comes before it, as in the layout. The hero is a dark span, as base.css hides an empty div.
const overHero = (height) => (story) =>
  `<div class="header-group">${story()}</div><main><section class="shopify-section"><span data-header-overlay style="display: block; height: ${height}; background: #18181b"></span></section></main>`;

/**
 * When the page opens on a hero with Header over this section on, as the homepage and About page do, the header sits
 * over the hero photo, so it shows Theme settings > Logo > Light logo in place of the logo. The home link keeps the
 * store's name. The bar only has room for the logo from 1250px.
 */
export const OverHeroPhoto = {
  parameters: { viewport: { options: { wide: { name: 'Wide', styles: { width: '1280px', height: '800px' } } } } },
  globals: { viewport: { value: 'wide' } },
  decorators: [overHero('40rem')],
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'index' }, cart: { item_count: 2 } } }),
  play: async ({ canvas }) => {
    const home = canvas.getByRole('link', { name: 'Fencing Club' });
    await expect(within(home).getByRole('img', { name: 'Fencing Club' })).toHaveAttribute('src', expect.stringContaining('fencing-club-logo-light'));
  },
};

/**
 * Without a menu, the header renders a second search beside the menu button, and both hold the Search block's
 * suggestions. Every id on the page stays unique, so each field's label and panel point at their own copy.
 */
export const WithoutMenu = {
  args: { menu: '' },
  play: async ({ canvasElement, canvas }) => {
    await expect(canvas.getAllByRole('search', { hidden: true })).toHaveLength(2);
    const ids = [...canvasElement.querySelectorAll('[id]')].map((element) => element.id);
    await expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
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

// The homepage's header over a tall dark hero to scroll: the header floats over the hero from 990px.
const overHeroPage = (stickyType) => ({
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  decorators: [overHero('300vh')],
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

// The desktop menu with its script, at a width where it shows. Each item with links opens a mega menu panel whose body
// is the item's Mega menu block in `sections/header-group.json`.
const desktopMenu = (blocks) => ({
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  loaders: [loadScript('details-disclosure.js')],
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'collection' } }, blocks }),
});

/** Opens a top-level item's panel and gives back its `<details>` to look inside. */
const openMenu = async (canvas, userEvent, name) => {
  const summary = canvas.getByText(name, { selector: 'summary span' }).closest('summary');
  await userEvent.click(summary);
  await waitFor(() => expect(summary).toHaveAttribute('aria-expanded', 'true'));
  const details = summary.closest('details');
  await waitFor(() => expect(within(details).getByRole('link', { name: `Shop all ${name}` })).toBeVisible());
  return within(details);
};

/**
 * Mega menu, Columns layout with a Tool feature: Weapons lists its links under their headings beside the Weapon
 * Builder, whose button goes to the menu item's page. Escape closes the panel and puts focus back on the item.
 */
export const MegaMenuColumns = {
  ...desktopMenu(),
  play: async ({ canvas, userEvent }) => {
    const panel = await openMenu(canvas, userEvent, 'Weapons');
    await expect(panel.getByRole('link', { name: 'Blades' })).toBeVisible();
    await expect(panel.getByText('Interactive tool')).toBeVisible();
    await expect(panel.getByText('Weapon Builder')).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Build a weapon' })).toHaveAttribute('href', '/collections/weapons');
    await userEvent.keyboard('{Escape}');
    const summary = canvas.getByText('Weapons', { selector: 'summary span' }).closest('summary');
    await waitFor(() => expect(summary).toHaveAttribute('aria-expanded', 'false'));
    await expect(summary).toHaveFocus();
  },
};

/** Mega menu, Columns layout with a Photo feature: Clothing's sizing guide links to the size charts page. */
export const MegaMenuSizingGuide = {
  ...desktopMenu(),
  play: async ({ canvas, userEvent }) => {
    const panel = await openMenu(canvas, userEvent, 'Clothing');
    await expect(panel.getByRole('link', { name: 'Uniforms' })).toBeVisible();
    const guide = panel.getByRole('link', { name: /Sizing guide/ });
    await expect(guide).toHaveAttribute('href', '/pages/size-charts');
    await expect(guide).toHaveTextContent('Measure once, order the right fit.');
  },
};

/** Mega menu, Cards layout: each of Club Gear's links is a card with the photo and line its Card block picks. */
export const MegaMenuCards = {
  ...desktopMenu(),
  play: async ({ canvas, userEvent }) => {
    const panel = await openMenu(canvas, userEvent, 'Club Gear');
    const kids = panel.getByRole('link', { name: /^Kids/ });
    await expect(kids).toHaveTextContent('Club sets sized for juniors.');
    await expect(kids.querySelector('img')).toHaveAttribute('src', expect.stringContaining('mega-club-kids'));
    await expect(panel.getByRole('link', { name: /^Repair Tools/ })).toHaveTextContent('Testers, tips and spares.');
  },
};

/** Mega menu, Panels layout: Starter Kits lists its kits in both of its panels, beside the kit builder. */
export const MegaMenuPanels = {
  ...desktopMenu(),
  play: async ({ canvas, userEvent }) => {
    const panel = await openMenu(canvas, userEvent, 'Starter Kits');
    await expect(panel.getByText('Practice Kits')).toBeVisible();
    await expect(panel.getByText('Electric Kits')).toBeVisible();
    await expect(panel.getAllByRole('link', { name: 'Foil Kits' })).toHaveLength(2);
    await expect(panel.getByRole('link', { name: 'Build a kit' })).toHaveAttribute('href', '/collections/starter-kits');
  },
};

/**
 * A menu item without a Mega menu block still opens: links with their own links show as columns, and the rest as cards
 * with the collection's image and description, or a placeholder, here where the menu's links carry no collection.
 */
export const MegaMenuWithoutBlocks = {
  ...desktopMenu({ 'mega-weapons': { disabled: true }, 'mega-club-gear': { disabled: true } }),
  play: async ({ canvas, userEvent }) => {
    const weapons = await openMenu(canvas, userEvent, 'Weapons');
    await expect(weapons.getByRole('link', { name: 'Blades' })).toBeVisible();
    await expect(weapons.queryByText('Weapon Builder')).toBeNull();
    await userEvent.keyboard('{Escape}');
    const gear = await openMenu(canvas, userEvent, 'Club Gear');
    await expect(gear.getByRole('link', { name: /^Kids/ })).not.toHaveTextContent('Club sets sized for juniors.');
  },
};
