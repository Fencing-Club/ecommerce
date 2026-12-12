/**
 * How the header follows the page, from the header's Sticky header setting (`data-sticky-type` on `sticky-header`):
 *
 * - `on-scroll-up`: the header scrolls away as the shopper scrolls down and slides back in when they scroll up.
 * - `always`: the header stays at the top of the screen.
 * - `none`: the header stays at the top of the page and scrolls away with it.
 *
 * A pinned header is compact and solid once the shopper has scrolled past it. Over a hero photo it's see-through
 * only while the page is at the top: the script takes `header-wrapper--translucent` off while the header is pinned,
 * and `section-header.css` applies that class only over a hero with Header over this section on. The other classes go
 * on the header's section element; `section-header.css` and `base.css` style them.
 */
if (!customElements.get('sticky-header')) {
  class StickyHeader extends HTMLElement {
    connectedCallback() {
      this.header = document.querySelector('.section-header');
      this.stickyType = this.dataset.stickyType;
      this.headerBounds = {};

      // The observer reports the header's height after the browser lays it out, so measuring it never forces a layout.
      this.resizeObserver = new ResizeObserver(([entry]) => this.setHeaderHeight(entry.borderBoxSize[0].blockSize));
      this.resizeObserver.observe(this.header);
      if (this.stickyType === 'none') return;

      this.currentScrollTop = 0;
      this.preventReveal = false;
      this.predictiveSearches = this.querySelectorAll('predictive-search');

      this.onScrollHandler = this.onScroll.bind(this);
      this.hideHeaderOnScrollUp = () => (this.preventReveal = true);

      this.addEventListener('preventHeaderReveal', this.hideHeaderOnScrollUp);
      window.addEventListener('scroll', this.onScrollHandler, false);

      this.createObserver();
    }

    disconnectedCallback() {
      this.resizeObserver.disconnect();
      if (this.stickyType === 'none') return;
      this.removeEventListener('preventHeaderReveal', this.hideHeaderOnScrollUp);
      window.removeEventListener('scroll', this.onScrollHandler);
    }

    setHeaderHeight(height) {
      const value = `${Math.round(height)}px`;
      const style = document.documentElement.style;
      if (style.getPropertyValue('--header-height') !== value) style.setProperty('--header-height', value);
    }

    setTranslucentState(translucent) {
      this.classList.toggle('header-wrapper--translucent', translucent);
    }

    createObserver() {
      const observer = new IntersectionObserver((entries) => {
        this.headerBounds = entries[0].intersectionRect;
        observer.disconnect();
      });

      observer.observe(this.header);
    }

    onScroll() {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;

      if ([...this.predictiveSearches].some((predictiveSearch) => predictiveSearch.isOpen)) return;

      if (this.stickyType === 'always') this.followAlways(scrollTop);
      else this.followOnScrollUp(scrollTop);

      this.currentScrollTop = scrollTop;
    }

    /**
     * Pinned from the moment the page above it scrolls away: CSS keeps it there, and over a hero photo, where the
     * header floats, `shopify-section-header-pinned` fixes it. Compact and solid once the shopper is past it.
     */
    followAlways(scrollTop) {
      const pinned = scrollTop > this.headerBounds.top;
      requestAnimationFrame(() => this.header.classList.toggle('shopify-section-header-pinned', pinned));

      if (scrollTop > this.headerBounds.bottom) {
        this.header.classList.add('scrolled-past-header');
        requestAnimationFrame(this.reveal.bind(this));
      } else if (scrollTop <= this.headerBounds.top) {
        this.header.classList.remove('scrolled-past-header');
        requestAnimationFrame(this.reset.bind(this));
      }
    }

    /** Hidden while the shopper scrolls down past it, back on scroll up, and in the page again at the top. */
    followOnScrollUp(scrollTop) {
      if (scrollTop > this.currentScrollTop && scrollTop > this.headerBounds.bottom) {
        this.header.classList.add('scrolled-past-header');
        if (this.preventHide) return;
        requestAnimationFrame(this.hide.bind(this));
      } else if (scrollTop < this.currentScrollTop && scrollTop > this.headerBounds.bottom) {
        this.header.classList.add('scrolled-past-header');
        if (!this.preventReveal) {
          requestAnimationFrame(this.reveal.bind(this));
        } else {
          window.clearTimeout(this.isScrolling);

          this.isScrolling = setTimeout(() => {
            this.preventReveal = false;
          }, 66);

          requestAnimationFrame(this.hide.bind(this));
        }
      } else if (scrollTop <= this.headerBounds.top) {
        this.header.classList.remove('scrolled-past-header');
        requestAnimationFrame(this.reset.bind(this));
      }
    }

    hide() {
      this.setTranslucentState(false);
      this.header.classList.add('shopify-section-header-hidden', 'shopify-section-header-sticky');
      this.closeMenuDisclosure();
      this.closeSearchModal();
      this.closeAccountMenu();
    }

    reveal() {
      this.setTranslucentState(false);
      this.header.classList.add('shopify-section-header-sticky', 'animate');
      this.header.classList.remove('shopify-section-header-hidden');
    }

    reset() {
      this.setTranslucentState(true);
      this.header.classList.remove('shopify-section-header-hidden', 'shopify-section-header-sticky', 'animate');
    }

    // Each menu closes through its own element, and only once that element is defined: a page may load the header
    // without its menu, search or account scripts.
    closeMenuDisclosure() {
      this.disclosures = this.disclosures || this.header.querySelectorAll('header-menu');
      this.disclosures.forEach((disclosure) => disclosure.close?.());
    }

    closeAccountMenu() {
      this.accountMenus = this.accountMenus || this.header.querySelectorAll('account-menu');
      this.accountMenus.forEach((menu) => menu.hide?.());
    }

    closeSearchModal() {
      this.searchModals = this.searchModals || this.header.querySelectorAll('details-modal');
      this.searchModals.forEach((searchModal) => searchModal.close?.(false));
    }
  }

  customElements.define('sticky-header', StickyHeader);
}
