/**
 * Makes the page follow the merchant in the theme editor. `layout/theme.liquid` loads this script only there
 * (`request.design_mode`), so shoppers never download it, and components hold no editor code: each entry in
 * `components` drives one component through its public methods. docs/theme-editor.md says how to add one.
 *
 * Shopify fires its editor events on the section's or the block's element, and they bubble to the document
 * (https://shopify.dev/docs/storefronts/themes/best-practices/editor/integrate-sections-and-blocks):
 *
 * - `shopify:section:load`, `{ sectionId }`: a section was added or rendered again, after a setting changed.
 * - `shopify:section:unload`, `{ sectionId }`: a section is about to be removed or rendered again.
 * - `shopify:section:select`, `{ sectionId, load }` and `shopify:section:deselect`, `{ sectionId }`.
 * - `shopify:block:select`, `{ blockId, sectionId, load }` and `shopify:block:deselect`, `{ blockId, sectionId }`, on
 *   the element that carries the block's `shopify_attributes`.
 */

/**
 * One component the editor drives. Every hook is optional and runs once the custom element is defined.
 *
 * @typedef {object} EditorComponent
 * @property {string} element The component's custom element name.
 * @property {(element: HTMLElement) => void} [ready] Each one on the page when the editor opens it, and each one in a
 *   section the editor adds or renders again.
 * @property {(element: HTMLElement) => void} [unload] Each one in a section the editor is about to remove or render
 *   again.
 * @property {(element: HTMLElement) => void} [sectionSelect] Each one in a section the merchant selects.
 * @property {(element: HTMLElement) => void} [sectionDeselect] Each one in a section the merchant deselects.
 * @property {(element: HTMLElement, block: Element) => void} [blockSelect] The one around a block the merchant selects,
 *   with the block's element.
 * @property {(element: HTMLElement, block: Element) => void} [blockDeselect] The one around a block the merchant
 *   deselects, with the block's element.
 */

/** @type {EditorComponent[]} */
const components = [
  {
    // The announcement bar, the hero and testimonials hold still while the merchant edits, and show the slide they
    // select, or the slide a selected block is on.
    element: 'fc-carousel',
    ready: (carousel) => carousel.stopAutoplay(),
    blockSelect: (carousel, block) => carousel.show(block),
  },
  {
    // On phones, a selected product details part opens in its sheet, as tapping its row does, and closes when the
    // merchant moves on.
    element: 'product-details',
    blockSelect: (details, block) => details.reveal(block),
    blockDeselect: (details, block) => details.close(block),
  },
  {
    // The cart drawer opens while the merchant edits its section or one of its blocks, and closes when they move on.
    // The editor deselects one block before it selects the next, so the close waits a moment and a select in the
    // drawer cancels it. Before the editor renders the section again, the drawer closes, so the page doesn't stay
    // locked; the select that follows opens the new one.
    element: 'cart-drawer',
    sectionSelect: (drawer) => keepOpen(drawer),
    blockSelect: (drawer) => keepOpen(drawer),
    sectionDeselect: (drawer) => closeSoon(drawer),
    blockDeselect: (drawer) => closeSoon(drawer),
    unload: (drawer) => drawer.close(),
  },
  {
    // A selected Mega menu block, or a card, panel or feature in one, opens its menu item's panel, and the panel
    // closes when the merchant moves on. Selecting a block in another item's panel switches to that one.
    element: 'header-menu',
    blockSelect: (menu) => menu.open(),
    blockDeselect: (menu) => menu.close(),
  },
  {
    // The header's Search block is its search's suggestions panel: selecting it opens the search on the suggestions a
    // shopper sees before typing, and the search closes when the merchant moves on.
    element: 'details-modal',
    blockSelect: (modal) => modal.isOpen() || modal.open(),
    blockDeselect: (modal) => modal.close(false),
  },
];

/** Drawers waiting to close after a deselect, each with its timer. */
const closing = new WeakMap();

function keepOpen(drawer) {
  clearTimeout(closing.get(drawer));
  drawer.open();
}

function closeSoon(drawer) {
  clearTimeout(closing.get(drawer));
  closing.set(drawer, setTimeout(() => drawer.close(), 100));
}

/** Runs each component's `hook` on the elements `find` gives for its name, once that element is defined. */
function run(hook, find, ...args) {
  for (const component of components) {
    if (!component[hook]) continue;
    const call = () => find(component.element).forEach((element) => component[hook](element, ...args));
    // A defined element runs at once, so an unload hook runs before the editor takes the section away.
    if (customElements.get(component.element)) call();
    else customElements.whenDefined(component.element).then(call);
  }
}

const inside = (root) => (name) => root.querySelectorAll(name);
const around = (block) => (name) => [block.closest(name)].filter(Boolean);

run('ready', inside(document));

document.addEventListener('shopify:section:load', (event) => run('ready', inside(event.target)));
document.addEventListener('shopify:section:unload', (event) => run('unload', inside(event.target)));
document.addEventListener('shopify:section:select', (event) => run('sectionSelect', inside(event.target)));
document.addEventListener('shopify:section:deselect', (event) => run('sectionDeselect', inside(event.target)));
document.addEventListener('shopify:block:select', (event) => run('blockSelect', around(event.target), event.target));
document.addEventListener('shopify:block:deselect', (event) => run('blockDeselect', around(event.target), event.target));
