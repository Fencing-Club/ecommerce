class CartDrawer extends HTMLElement {
  constructor() {
    super();
    this.addEventListener('keyup', event => event.code === 'Escape' && !event.defaultPrevented && this.close());
    this.addEventListener('click', event => {
      if (event.target.closest('#CartDrawer-Overlay, .drawer__close')) this.close();
    });
    this.setHeaderCartIconAccessibility();
  }

  setHeaderCartIconAccessibility() {
    const cartLink = document.querySelector('#cart-icon-bubble');
    if (!cartLink) return;
    cartLink.setAttribute('role', 'button');
    cartLink.setAttribute('aria-haspopup', 'dialog');
    cartLink.setAttribute('aria-controls', 'CartDrawer');
    cartLink.setAttribute('aria-expanded', 'false');
    cartLink.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      this.open(cartLink);
    });
    cartLink.addEventListener('keydown', event => {
      if (event.code.toUpperCase() === 'SPACE') {
        event.preventDefault();
        this.open(cartLink);
      }
    });
  }

  get items() {
    return this.querySelector('cart-drawer-items');
  }

  /** The drawer's section in the Overlays group, by its group section id, as the Section Rendering API names it. */
  get sectionId() {
    return this.dataset.sectionId;
  }

  open(triggeredBy) {
    if (triggeredBy) this.setActiveElement(triggeredBy);
    if (this.dataset.loadState === 'failed' || this.hasAttribute('data-stale')) this.items?.refresh({ visible: true });
    if (this.classList.contains('active')) return;
    document.querySelector('#cart-icon-bubble')?.setAttribute('aria-expanded', 'true');
    this.classList.add('animate', 'active');
    this.focusFrame = requestAnimationFrame(() => {
      if (!this.classList.contains('active')) return;
      const container = this.querySelector('.fc-flyout');
      trapFocus(container, container.querySelector('.drawer__close'));
    });
    document.body.classList.add('overflow-hidden');
    // cart-drawer-items skips the automatic view event; it fires when the drawer opens.
    this.items?.dispatchViewEvent();
  }

  close() {
    cancelAnimationFrame(this.focusFrame);
    this.classList.remove('active');
    document.querySelector('#cart-icon-bubble')?.setAttribute('aria-expanded', 'false');
    removeTrapFocus(this.activeElement);
    document.body.classList.remove('overflow-hidden');
  }

  /**
   * Called by product forms after /cart/add.js with the sections from getSectionsToRender. The drawer takes the new
   * cart and opens when `open` is set, as it is when the theme settings pick Open the cart after an add. Otherwise it
   * stays closed and the form confirms the add with a toast.
   */
  renderContents(parsedState, { open = false } = {}) {
    this.productId = parsedState.id;
    const items = this.items;
    if (!parsedState.sections?.[this.sectionId]) items?.refresh({ visible: open });
    else items.renderSections(parsedState.sections, items.getSectionsToRender());
    if (open) this.open();
  }

  getSectionsToRender() {
    return [{ id: this.sectionId, selector: '#CartDrawer' }, { id: 'cart-icon-bubble' }];
  }

  getSectionInnerHTML(html, selector = '.shopify-section') {
    return new DOMParser().parseFromString(html, 'text/html').querySelector(selector).innerHTML;
  }

  setActiveElement(element) {
    this.activeElement = element;
  }
}

if (!customElements.get('cart-drawer')) customElements.define('cart-drawer', CartDrawer);

class CartDrawerItems extends CartItems {
  /**
   * The drawer renders nothing on the cart page, and `/cart` renders sections as the cart page, so the drawer asks the
   * store's root for its section.
   */
  get sectionsUrl() {
    return routes.root_url;
  }

  getSectionsToRender() {
    return [
      { id: 'CartDrawer', section: this.closest('cart-drawer').sectionId, selector: '[data-cart-state]' },
      { id: 'cart-icon-bubble', section: 'cart-icon-bubble', selector: '.shopify-section' },
    ];
  }
}

if (!customElements.get('cart-drawer-items')) customElements.define('cart-drawer-items', CartDrawerItems);
