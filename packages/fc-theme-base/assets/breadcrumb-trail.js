/**
 * Breadcrumbs: when the whole trail won't fit on one line, as on phones, the levels between the root and the page fold
 * into …, a button that opens a popover menu of them. Escape or a tap outside closes it. The trail checks again
 * whenever its width changes, and once the fonts load.
 */
if (!customElements.get('breadcrumb-trail')) {
  customElements.define(
    'breadcrumb-trail',
    class BreadcrumbTrail extends HTMLElement {
      connectedCallback() {
        this.nav = this.querySelector(':scope > .ui-breadcrumbs');
        this.menu = this.nav?.querySelector('.ui-breadcrumbs__menu');
        if (!this.menu) return;
        this.observer = new ResizeObserver(() => this.fit());
        this.observer.observe(this.nav);
        document.fonts?.ready.then(() => this.fit());
      }

      disconnectedCallback() {
        this.observer?.disconnect();
      }

      fit() {
        this.nav.classList.remove('ui-breadcrumbs--folded');
        const folded = this.nav.scrollWidth > this.nav.clientWidth;
        this.nav.classList.toggle('ui-breadcrumbs--folded', folded);
        if (!folded && this.menu.matches(':popover-open')) this.menu.hidePopover();
      }
    }
  );
}
