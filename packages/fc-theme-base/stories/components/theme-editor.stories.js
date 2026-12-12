import { expect, waitFor, within } from 'storybook/test';
import { collectionMenu, detailsJacket, detailsParts, storeCart } from '../fixtures.js';
import { loadModule, loadScript, loadStylesheet, section } from '../liquid.js';
import { templateSection } from '../templates.js';
import { withoutScripts } from '../sections/cart/cart-items.stories.js';
import header, { OverHeroPhoto } from '../sections/header/header.stories.js';

/** Fires a theme editor event as Shopify does: on the section's or block's element, bubbling to the document. */
const editor = (type, target, detail) => target.dispatchEvent(new CustomEvent(`shopify:${type}`, { bubbles: true, detail }));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `assets/theme-editor.js`, which `layout/theme.liquid` loads only in the theme editor: it hands Shopify's editor
 * events to the components on the page, so the preview follows what the merchant selects. These stories fire the same
 * events, with the detail Shopify sends, on the elements Shopify fires them on.
 */
export default {
  title: 'Components/Theme editor',
  parameters: { layout: 'fullscreen' },
  loaders: [
    loadStylesheet('section-home.css'),
    loadStylesheet('section-product-details.css'),
    loadStylesheet('component-protection-levels.css'),
    loadScript('fc-carousel.js'),
    loadModule('product-details.js'),
    loadModule('theme-editor.js'),
  ],
};

const hero = templateSection('index', 'home-hero');
const heroSection = { sectionId: 'template--index__hero' };

/**
 * The hero, as the homepage has it but turning every fifth of a second. In the editor it holds still, and selecting a
 * slide, or a block on one, shows that slide. When the editor renders the section again after a change, it comes back
 * still and working, and when the merchant moves it, each arrow press still moves one slide.
 */
export const HeroSlides = {
  args: { autoplay: true, autoplay_speed: 0.2 },
  render: hero,
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const tab = (number) => canvas.getByRole('tab', { name: `Slide ${number}` });
    // It turns on its own until the editor's script takes over. If it doesn't, the failure shows what holds it.
    const carousel = canvasElement.querySelector('fc-carousel');
    const state = () => ({
      firstSlideSelected: tab(1).getAttribute('aria-selected'),
      autoplay: carousel.dataset.autoplay,
      timer: String(carousel.timer),
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      hovered: carousel.matches(':hover'),
      focused: carousel.matches(':focus-within'),
    });
    await waitFor(() => expect(state()).toEqual(expect.objectContaining({ firstSlideSelected: 'false' })), { timeout: 3000 });
    let shell = canvasElement.querySelector('.shopify-section');
    editor('section:load', shell, heroSection);
    const shown = canvas.getAllByRole('tab').find((dot) => dot.getAttribute('aria-selected') === 'true');
    await wait(600);
    await expect(shown).toHaveAttribute('aria-selected', 'true');

    const slides = [...shell.querySelectorAll('[data-carousel-slide]')];
    editor('block:select', slides.at(-1), { ...heroSection, blockId: 'slide-3', load: false });
    await waitFor(() => expect(canvas.getByRole('group', { name: `${slides.length} of ${slides.length}` })).toBeVisible());
    await expect(tab(slides.length)).toHaveAttribute('aria-selected', 'true');
    // A block on the second slide, such as its link, shows that slide.
    editor('block:select', within(slides[1]).getAllByRole('link', { hidden: true })[0], { ...heroSection, blockId: 'slide-2-button', load: false });
    await waitFor(() => expect(canvas.getByRole('group', { name: `2 of ${slides.length}` })).toBeVisible());

    // The editor renders the section again: it takes the old one away and puts the new one in its place.
    editor('section:unload', shell, heroSection);
    shell.insertAdjacentHTML('afterend', hero(args));
    const fresh = shell.nextElementSibling;
    shell.remove();
    shell = fresh;
    editor('section:load', shell, heroSection);
    await wait(600);
    await expect(tab(1)).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Next slide' }));
    await expect(tab(2)).toHaveAttribute('aria-selected', 'true');

    // Moving the section takes it off the page and puts it back. It starts again from the first slide, still.
    shell.parentElement.append(shell);
    await expect(tab(1)).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Next slide' }));
    await expect(tab(2)).toHaveAttribute('aria-selected', 'true');
    await wait(600);
    await expect(tab(2)).toHaveAttribute('aria-selected', 'true');
  },
};

/** Testimonials, as the homepage has them: selecting a quote moves the rail to the page that shows it. */
export const TestimonialSelected = {
  render: templateSection('index', 'testimonials'),
  play: async ({ canvas, canvasElement }) => {
    const detail = { sectionId: 'template--index__testimonials', load: false };
    const quotes = [...canvasElement.querySelectorAll('[data-carousel-slide]')];
    editor('block:select', quotes.at(-1), { ...detail, blockId: 'quote-4' });
    await waitFor(() => expect(canvas.getAllByRole('tab').at(-1)).toHaveAttribute('aria-selected', 'true'));
    editor('block:select', quotes[0], { ...detail, blockId: 'quote-1' });
    await waitFor(() => expect(canvas.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true'));
  },
};

const details = section('product-details', {
  blocks: detailsParts.filter(({ type }) => ['_product-overview', '_product-specs', '_product-care'].includes(type)),
  variables: { product: detailsJacket },
});
const detailsSection = { sectionId: 'template--product__details', load: false };

/**
 * Product details on a phone, where every part but Overview is a row. Selecting a part opens it in the sheet, as tapping
 * its row does, and deselecting it closes the sheet. Overview already shows on the page.
 */
export const ProductPartOnPhone = {
  globals: { viewport: { value: 'mobile2' } },
  render: () => details({}),
  play: async ({ canvas }) => {
    const care = canvas.getByRole('region', { name: 'Care' });
    const specs = canvas.getByRole('region', { name: 'Specifications' });
    editor('block:select', care, { ...detailsSection, blockId: 'care' });
    const sheet = await waitFor(() => canvas.getByRole('dialog', { name: 'Care' }));
    await expect(within(sheet).getByText('Machine wash cold')).toBeVisible();

    // Moving to another part deselects this one first.
    editor('block:deselect', care, { ...detailsSection, blockId: 'care' });
    editor('block:select', specs, { ...detailsSection, blockId: 'specs' });
    await waitFor(() => expect(canvas.getByRole('dialog', { name: 'Specifications' })).toBeVisible());
    editor('block:deselect', specs, { ...detailsSection, blockId: 'specs' });
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());

    editor('block:select', canvas.getByRole('region', { name: 'Overview' }), { ...detailsSection, blockId: 'overview' });
    await wait(100);
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

/** From 750px every part shows on the page, so selecting one opens nothing; the editor scrolls to it. */
export const ProductPartOnDesktop = {
  parameters: { viewport: { options: { wide: { name: 'Wide', styles: { width: '1280px', height: '800px' } } } } },
  globals: { viewport: { value: 'wide' } },
  render: () => details({}),
  play: async ({ canvas }) => {
    editor('block:select', canvas.getByRole('region', { name: 'Care' }), { ...detailsSection, blockId: 'care' });
    await wait(100);
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Care' })).toBeVisible();
  },
};

const cartDrawer = templateSection('overlay-group', 'cart-drawer', { globals: { cart: storeCart(), routes: collectionMenu.routes } });
const drawerSection = { sectionId: 'sections--overlay-group__cart-drawer' };

/**
 * The cart drawer, as the Overlays group has it. It opens when the merchant selects its section or one of its blocks,
 * stays open while they move from one block to the next, and closes when they move on. The cart scripts need Shopify's
 * standard events, which the store loads from its CDN, so this story stands in for them.
 */
export const CartDrawer = {
  loaders: [
    loadStylesheet('cart-experience.css'),
    loadStylesheet('component-cart-items.css'),
    // Storybook runs loaders together, and cart-drawer.js builds on cart.js, so the scripts load in turn.
    async () => {
      window.StandardEvents ??= { createViewEventElement: (Base = HTMLElement) => class extends Base { connectedCallback() {} dispatchViewEvent() {} } };
      for (const file of ['motion.js', 'cart.js', 'cart-drawer.js']) await loadScript(file)();
    },
  ],
  render: () => withoutScripts(cartDrawer()),
  play: async ({ canvas, canvasElement }) => {
    const shell = canvasElement.querySelector('.shopify-section');
    const dialog = () => canvas.queryByRole('dialog', { name: /Your cart/ });
    await expect(dialog()).toBeNull();

    const [returns, checkout] = [canvas.getByText('Free 30-day returns', { exact: false }), canvas.getByText('Secure checkout')].map((text) => text.closest('.ui-trust-line'));
    editor('block:select', checkout, { ...drawerSection, blockId: 'checkout', load: false });
    await waitFor(() => expect(dialog()).toBeVisible());

    // Moving to another line deselects this one first; the drawer stays open.
    editor('block:deselect', checkout, { ...drawerSection, blockId: 'checkout' });
    editor('block:select', returns, { ...drawerSection, blockId: 'returns', load: false });
    await wait(300);
    await expect(dialog()).toBeVisible();

    editor('section:deselect', shell, drawerSection);
    await waitFor(() => expect(dialog()).toBeNull());

    // Before the editor renders the section again, the drawer closes, so the page isn't left locked.
    editor('section:select', shell, { ...drawerSection, load: false });
    await waitFor(() => expect(dialog()).toBeVisible());
    editor('section:unload', shell, drawerSection);
    await waitFor(() => expect(dialog()).toBeNull());
    await expect(document.body).not.toHaveClass('overflow-hidden');
  },
};

const headerSection = { sectionId: 'sections--header-group__header' };

/**
 * The header's mega menu at desktop width. Selecting a block in a menu item's panel, such as the Weapon Builder feature,
 * opens that panel, and moving on closes it. Selecting a block in another item's panel, such as a Club Gear card,
 * switches to that panel.
 */
export const MegaMenu = {
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  loaders: [...header.loaders, loadScript('details-disclosure.js')],
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'collection' } } }),
  play: async ({ canvas }) => {
    const item = (name) => canvas.getByText(name, { selector: 'summary span' }).closest('summary');
    // Each block's element is its root, which carries its shopify_attributes on the store.
    const builder = canvas.getByText('Weapon Builder').parentElement;
    editor('block:select', builder, { ...headerSection, blockId: 'weapon-builder', load: false });
    await waitFor(() => expect(item('Weapons')).toHaveAttribute('aria-expanded', 'true'));
    await waitFor(() => expect(canvas.getByRole('link', { name: 'Build a weapon' })).toBeVisible());

    const kids = canvas.getByText('Kids', { selector: '.ui-mega-card__title' }).closest('a');
    editor('block:deselect', builder, { ...headerSection, blockId: 'weapon-builder' });
    editor('block:select', kids, { ...headerSection, blockId: 'kids', load: false });
    await waitFor(() => expect(item('Club Gear')).toHaveAttribute('aria-expanded', 'true'));
    await expect(item('Weapons')).toHaveAttribute('aria-expanded', 'false');

    editor('block:deselect', kids, { ...headerSection, blockId: 'kids' });
    await waitFor(() => expect(item('Club Gear')).toHaveAttribute('aria-expanded', 'false'));
    await waitFor(() => expect(canvas.queryByRole('link', { name: /^Kids/ })).toBeNull());
  },
};

/**
 * The header's Search block. Selecting it opens the search on the suggestions a shopper sees before typing, and moving
 * on closes it.
 */
export const SearchBlock = {
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  // Storybook runs loaders at once, and predictive-search.js extends the class search-form.js defines, so those two
  // load in turn.
  loaders: [
    ...header.loaders,
    loadScript('details-modal.js'),
    async () => {
      await loadScript('search-form.js')();
      await loadScript('predictive-search.js')();
    },
  ],
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'collection' } } }),
  play: async ({ canvas }) => {
    const search = canvas.getByRole('button', { name: 'Search' });
    // The block's element is the suggestions panel, which carries its shopify_attributes on the store.
    const suggestions = canvas.getByText('Popular categories').closest('[role="region"]');
    editor('block:select', suggestions, { ...headerSection, blockId: 'search', load: false });
    await waitFor(() => expect(search).toHaveAttribute('aria-expanded', 'true'));
    await waitFor(() => expect(canvas.getByRole('region', { name: 'Popular categories' })).toBeVisible());

    editor('block:deselect', suggestions, { ...headerSection, blockId: 'search' });
    await waitFor(() => expect(search).toHaveAttribute('aria-expanded', 'false'));
    await waitFor(() => expect(suggestions).not.toBeVisible());
  },
};
