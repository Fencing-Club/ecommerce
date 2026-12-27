const WIDE = window.matchMedia('(min-width: 750px)');

/**
 * `<product-details>`: the product page's details section (`sections/product-details.liquid`). From 750px every part
 * shows on the page. On phones every part but Overview is a row, and tapping it opens the part's content in the
 * section's sheet: the content moves into the sheet while it's open and back when it closes, so a part keeps its state,
 * such as a Reviews filter. A link on the page to a part, such as the rating's link to Reviews, opens it the same way.
 * When the buy box's options pick another variant, Specifications shows that variant's weight.
 *
 * `reveal()` and `close()` are public: the theme editor script (theme-editor.js) opens the part a merchant selects
 * and closes it when they move on.
 */
class ProductDetails extends HTMLElement {
  connectedCallback() {
    this.sheet = this.querySelector(':scope > [data-part-sheet]');
    this.addEventListener('click', this.onClick);
    this.sheet?.addEventListener('click', this.onSheetClick);
    this.sheet?.addEventListener('close', this.onSheetClose);
    document.addEventListener('click', this.onLink);
    document.addEventListener('product-options:variant', this.onVariant);
    WIDE.addEventListener('change', this.onLayout);
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.onClick);
    this.sheet?.removeEventListener('click', this.onSheetClick);
    this.sheet?.removeEventListener('close', this.onSheetClose);
    document.removeEventListener('click', this.onLink);
    document.removeEventListener('product-options:variant', this.onVariant);
    WIDE.removeEventListener('change', this.onLayout);
  }

  // A row with each variant's value, such as Weight, shows the chosen variant's, or hides when it has none. A variant
  // from another product, such as a quick view's, isn't in its list.
  onVariant = (event) => {
    const id = String(event.detail?.variant?.id ?? '');
    for (const row of this.querySelectorAll('[data-variant-weights]')) {
      let values;
      try {
        values = JSON.parse(row.dataset.variantWeights);
      } catch {
        continue;
      }
      if (!Object.hasOwn(values, id)) continue;
      row.hidden = !values[id];
      const cell = row.querySelector('td');
      if (cell) cell.textContent = values[id];
    }
  };

  // From 750px the parts show on the page, so an open sheet gives its part back.
  onLayout = () => {
    if (WIDE.matches) this.sheet?.close();
  };

  onClick = (event) => {
    if (!(event.target instanceof Element)) return;
    const row = event.target.closest('[data-part-open]');
    if (row) return this.open(row.closest('.product-details__part'));
    if (event.target.closest('[data-part-close]')) this.sheet?.close();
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
    if (part && this.reveal(part)) event.preventDefault();
  };

  /**
   * On phones, opens the part that holds `element`, such as the part itself or a block inside it, in the sheet, as
   * tapping its row does, and returns true. From 750px, and for Overview, which shows on the page on phones too, the
   * part is already on the page, so it does nothing and returns false.
   */
  reveal(element) {
    const part = element.closest('.product-details__part');
    if (WIDE.matches || !part || !this.contains(part) || !part.querySelector(':scope > [data-part-open]')) return false;
    this.open(part);
    return true;
  }

  /** Closes the sheet. Given an element, only while the sheet shows the part that holds it. */
  close(element) {
    if (element && this.current?.part !== element.closest('.product-details__part')) return;
    this.sheet?.close();
  }

  // The close event comes a moment after the sheet closes. If another part opened the sheet in between, that part
  // stays: open() already gave the last one back.
  onSheetClose = () => {
    if (!this.sheet.open) this.giveBack();
  };

  /** Opens a part in the sheet, under the part's heading. Closing it sends focus back to what opened it. */
  open(part) {
    // A part tapped again straight after the sheet closed, before the close event, still has its content in the sheet.
    if (!this.sheet?.open) this.giveBack();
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
}

if (!customElements.get('product-details')) customElements.define('product-details', ProductDetails);
