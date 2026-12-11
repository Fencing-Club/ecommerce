/**
 * The buy box's modules under Add to cart (`snippets/product-kit.liquid`, `snippets/product-add-ons.liquid`). Each
 * keeps its button's count and total current as extras are ticked or changed. `product-form.js` reads the ticked
 * extras, the checkboxes marked `data-extra`, when the form is sent.
 */

/** Formats cents in the cart's currency, as Liquid's `money` filter does for the store's default format. */
const money = (cents, currency) =>
  new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency }).format(cents / 100);

/** How many of this product the buy row's form is set to add. */
const quantityOf = (form) => Math.max(1, Number.parseInt(form?.elements.quantity?.value ?? '1', 10) || 1);

/**
 * `<product-kit>`: Complete the kit. A piece has a picker for each option; together they choose the variant its
 * checkbox adds and the price it shows. A value with no variant in stock, given the options picked before it, can't be
 * picked, and a later option moves to one in stock when the current pick runs out.
 */
class ProductKit extends HTMLElement {
  connectedCallback() {
    this.form = document.getElementById(this.dataset.form);
    this.addEventListener('change', this.onChange);
    this.form?.addEventListener('change', this.update);
    for (const row of this.querySelectorAll('[data-kit-row]')) this.markInStock(row);
    this.update();
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
    this.form?.removeEventListener('change', this.update);
  }

  onChange = (event) => {
    const select = event.target.closest('select');
    const row = event.target.closest('[data-kit-row]');
    if (select && row) this.pick(row, select);
    this.update();
  };

  /** A row's option pickers and its variants: `{ id, price, available, options }`, options in the pickers' order. */
  pieceOf(row) {
    const selects = [...row.querySelectorAll('.product-kit__options select')];
    const data = row.querySelector('[data-kit-variants]');
    return { selects, variants: data ? JSON.parse(data.textContent) : [] };
  }

  /** Whether a variant is in stock and has the values picked in the first `count` pickers. */
  static fits(variant, selects, count) {
    return variant.available && selects.slice(0, count).every((select, index) => variant.options[index] === select.value);
  }

  /** Turns off each value that no variant in stock has, given the values picked before it. */
  markInStock(row) {
    const { selects, variants } = this.pieceOf(row);
    selects.forEach((select, index) => {
      for (const option of select.options) {
        option.disabled = !variants.some((variant) => variant.options[index] === option.value && ProductKit.fits(variant, selects, index));
      }
    });
  }

  /** After a pick, finds the variant: the one picked, or else the first in stock that keeps this pick and those before. */
  pick(row, changed) {
    const { selects, variants } = this.pieceOf(row);
    const position = selects.indexOf(changed);
    const variant = variants.find((candidate) => ProductKit.fits(candidate, selects, selects.length)) ?? variants.find((candidate) => ProductKit.fits(candidate, selects, position + 1));
    if (!variant) return;
    selects.forEach((select, index) => {
      if (select.value === variant.options[index]) return;
      select.value = variant.options[index];
      // ui-select redraws its button on the select's own input event; it doesn't bubble back here.
      select.dispatchEvent(new Event('input'));
    });
    this.markInStock(row);
    const piece = row.querySelector('[data-extra]');
    piece.value = String(variant.id);
    piece.dataset.price = String(variant.price);
    row.querySelector('[data-kit-price]').textContent = money(variant.price, this.dataset.currency);
  }

  update = () => {
    const quantity = quantityOf(this.form);
    const pieces = [...this.querySelectorAll('[data-extra]:checked')];
    const total = pieces.reduce((sum, piece) => sum + Number(piece.dataset.price), Number(this.dataset.price) * quantity);
    const label = this.querySelector('.product-kit__add .ui-button__label');
    if (!label) return;
    label.textContent = this.dataset.label
      .replace('[count]', String(quantity + pieces.length))
      .replace('[total]', money(total, this.dataset.currency));
  };
}

/** `<product-add-ons>`: Add to your order. Ticked extras add their total to the form's Add to cart button. */
class ProductAddOns extends HTMLElement {
  connectedCallback() {
    this.form = this.closest('form');
    this.form?.addEventListener('change', this.update);
    this.update();
  }

  disconnectedCallback() {
    this.form?.removeEventListener('change', this.update);
  }

  update = () => {
    const label = this.form?.querySelector('button[name="add"] .ui-button__label');
    if (!label) return;
    this.plain ??= label.textContent;
    const extras = [...this.querySelectorAll('[data-extra]:checked')];
    if (extras.length === 0) {
      label.textContent = this.plain;
      return;
    }
    const total = extras.reduce((sum, extra) => sum + Number(extra.dataset.price), Number(this.dataset.price) * quantityOf(this.form));
    label.textContent = this.dataset.label.replace('[total]', money(total, this.dataset.currency));
  };
}

if (!customElements.get('product-kit')) customElements.define('product-kit', ProductKit);
if (!customElements.get('product-add-ons')) customElements.define('product-add-ons', ProductAddOns);
