/**
 * A gift card's own page (sections/main-gift-card.liquid).
 *
 * `<gift-card-code>` copies the card's code, as Shopify stores it without spaces, when the shopper presses Copy. The
 * button reads Copied for two seconds, and its status line tells screen readers the code was copied. If the browser
 * won't write to the clipboard, the code is selected instead, so the shopper can copy it themselves.
 *
 * Print opens the browser's print dialog, which prints the sheet the section's print styles lay out.
 */
const COPIED_FOR = 2000;

class GiftCardCode extends HTMLElement {
  connectedCallback() {
    this.button = this.querySelector('[data-gift-card-copy]');
    this.status = this.querySelector('[data-gift-card-status]');
    this.value = this.querySelector('[data-gift-card-value]');
    this.button?.addEventListener('click', () => this.copy());
  }

  disconnectedCallback() {
    clearTimeout(this.timer);
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.dataset.code ?? '');
    } catch {
      window.getSelection()?.selectAllChildren(this.value);
      return;
    }
    clearTimeout(this.timer);
    this.button.toggleAttribute('data-copied', true);
    this.status.textContent = this.status.dataset.message ?? '';
    this.timer = setTimeout(() => {
      this.button.removeAttribute('data-copied');
      this.status.textContent = '';
    }, COPIED_FOR);
  }
}

// Once a page, however many times the script loads.
if (!customElements.get('gift-card-code')) {
  customElements.define('gift-card-code', GiftCardCode);
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-gift-card-print]')) window.print();
  });
}
