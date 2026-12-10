const WIDE = window.matchMedia('(min-width: 750px)');

/**
 * `<product-details>`: the product page's details section (`sections/product-details.liquid`). From 750px every part
 * shows on the page. On phones every part but Overview is a row, and tapping it opens the part's content in the
 * section's sheet: the content moves into the sheet while it's open and back when it closes, so a part keeps its state,
 * such as a Reviews filter. A link on the page to a part, such as the rating's link to Reviews, opens it the same way.
 * Show more questions reveals the questions after the first five, which a find in page reveals too.
 */
class ProductDetails extends HTMLElement {
  connectedCallback() {
    this.sheet = this.querySelector(':scope > [data-part-sheet]');
    this.addEventListener('click', this.onClick);
    this.addEventListener('beforematch', this.onBeforeMatch, true);
    this.sheet?.addEventListener('click', this.onSheetClick);
    this.sheet?.addEventListener('close', this.onSheetClose);
    document.addEventListener('click', this.onLink);
    WIDE.addEventListener('change', this.onLayout);
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.onClick);
    this.removeEventListener('beforematch', this.onBeforeMatch, true);
    this.sheet?.removeEventListener('click', this.onSheetClick);
    this.sheet?.removeEventListener('close', this.onSheetClose);
    document.removeEventListener('click', this.onLink);
    WIDE.removeEventListener('change', this.onLayout);
  }

  // From 750px the parts show on the page, so an open sheet gives its part back.
  onLayout = () => {
    if (WIDE.matches) this.sheet?.close();
  };

  onClick = (event) => {
    if (!(event.target instanceof Element)) return;
    const row = event.target.closest('[data-part-open]');
    if (row) return this.open(row.closest('.product-details__part'));
    if (event.target.closest('[data-part-close]')) return this.sheet?.close();
    const more = event.target.closest('[data-action="show-more-questions"]');
    if (more) this.showMoreQuestions(more);
  };

  // A click on the backdrop, outside the sheet's box, closes it.
  onSheetClick = (event) => {
    if (event.target !== this.sheet) return;
    const box = this.sheet.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) this.sheet.close();
  };

  onLink = (event) => {
    if (WIDE.matches || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    const part = link && link.hash.length > 1 ? this.querySelector(`.product-details__part#${CSS.escape(link.hash.slice(1))}`) : null;
    if (!part?.querySelector(':scope > [data-part-open]')) return;
    event.preventDefault();
    this.open(part);
  };

  // The close event comes a moment after the sheet closes. If another part opened the sheet in between, that part
  // stays: open() already gave the last one back.
  onSheetClose = () => {
    if (!this.sheet.open) this.giveBack();
  };

  onBeforeMatch = (event) => {
    // The browser shows the questions itself and scrolls to the match, so only the button goes.
    if (event.target instanceof Element && event.target.matches('[data-questions-more]')) {
      const button = event.target.nextElementSibling;
      if (button) button.hidden = true;
    }
  };

  /** Opens a part in the sheet, under the part's heading. Closing it sends focus back to what opened it. */
  open(part) {
    const content = part?.querySelector('[data-part-content]');
    if (!this.sheet || !content) return;
    this.giveBack();
    this.sheet.querySelector('[data-part-sheet-title]').textContent = part.querySelector('.product-details__heading')?.textContent ?? '';
    const body = this.sheet.querySelector('[data-part-sheet-body]');
    body.append(content);
    this.current = { part, content };
    if (!this.sheet.open) this.sheet.showModal();
    body.scrollTop = 0;
    this.sheet.querySelector('[data-part-close]')?.focus();
  }

  // Puts the open part's content back on the page.
  giveBack() {
    if (!this.current) return;
    this.current.part.querySelector('[data-part-body]')?.append(this.current.content);
    this.current = null;
  }

  // Moves focus to the first question it reveals, so a keyboard user carries on from there.
  showMoreQuestions(button) {
    const more = button.previousElementSibling;
    if (!more?.matches('[data-questions-more]')) return;
    more.hidden = false;
    button.hidden = true;
    more.querySelector('summary')?.focus();
  }
}

if (!customElements.get('product-details')) customElements.define('product-details', ProductDetails);
