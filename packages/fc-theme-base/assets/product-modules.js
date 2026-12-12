/**
 * The buy box's modules: Complete the kit (`snippets/product-kit.liquid`), Add to your order
 * (`snippets/product-add-ons.liquid`) and Bundle and save (`snippets/product-bundle.liquid`). Each keeps its rows of
 * dropdowns on variants in stock and its prices current. `product-form.js` sends the fields marked `data-extra`, each
 * holding a variant's id, with the form. Picking another variant above swaps in the section's fresh markup, and
 * `product-options.js` hands each module marked `data-keep-state` the `state` it had, so ticks, rows and the pack stay.
 */

/** Formats cents in the cart's currency, as Liquid's `money` filter does for the store's default format. */
const money = (cents, currency) =>
  new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency }).format(cents / 100);

/**
 * Shows a variant's price in a `snippets/ui-price.liquid` holder, as that snippet does: on sale, the sale price, then
 * the regular price struck through. The module's `data-sale-label` and `data-regular-label` name the two for screen
 * readers.
 */
const showPrice = (holder, variant, { currency, saleLabel, regularLabel }) => {
  const label = (text) => Object.assign(document.createElement('span'), { className: 'visually-hidden', textContent: text });
  const amount = Object.assign(document.createElement('span'), { className: 'ui-price__amount' });
  const parts = [amount];
  if (variant.compare_at_price > variant.price) {
    amount.classList.add('ui-price__amount--sale');
    amount.append(label(saleLabel), money(variant.price, currency));
    const compare = Object.assign(document.createElement('s'), { className: 'ui-price__compare' });
    compare.append(label(regularLabel), money(variant.compare_at_price, currency));
    parts.push(compare);
  } else {
    amount.textContent = money(variant.price, currency);
  }
  holder.querySelector('.ui-price__row').replaceChildren(...parts);
};

/** How many of this product the buy row's form is set to add. */
const quantityOf = (form) => Math.max(1, Number.parseInt(form?.elements.quantity?.value ?? '1', 10) || 1);

/** Reads the JSON in a module's `<script type="application/json">` that matches `selector`. */
const readJson = (root, selector, fallback) => {
  const data = root.querySelector(selector);
  return data ? JSON.parse(data.textContent) : fallback;
};

/** A row's dropdowns, each naming the option index it picks in `data-option`. */
const selectsOf = (row) => [...row.querySelectorAll('select[data-option]')];

/**
 * Picks variants for rows of dropdowns that all pick from one product, each row one item. Rows come from a
 * `<template data-row-template>` in `root`, whose `[number]` is the row's place, and go in `list`; without a list,
 * `root` is the one row. Each row holds its variant's id in a field marked `data-extra`. `root` holds the product's
 * variants as JSON in `[data-variants]` and, in `[data-settled]`, the values the main item picks for it by option
 * index, null where a dropdown picks. A row keeps to variants for sale whose stock the other rows haven't taken.
 */
class VariantRows {
  constructor(root, list) {
    this.root = root;
    this.list = list;
    this.variants = readJson(root, '[data-variants]', []);
    this.settled = readJson(root, '[data-settled]', []);
    this.template = root.querySelector('template[data-row-template]');
  }

  get rows() {
    return this.list ? [...this.list.querySelectorAll('[data-row]')] : [this.root];
  }

  /** The option indexes the main item settles. */
  get fixed() {
    return this.settled.flatMap((value, index) => (value === null ? [] : [index]));
  }

  /** The values a row picks, by option index: the settled ones and its dropdowns'. */
  picksOf(row) {
    const picks = [...this.settled];
    for (const select of selectsOf(row)) picks[Number(select.dataset.option)] = select.value;
    return picks;
  }

  variantOf(row) {
    const id = row.querySelector('[data-extra]').value;
    return this.variants.find((variant) => String(variant.id) === id);
  }

  /** How many of each variant the rows hold, by id, leaving out `except`. */
  usage(except) {
    const used = new Map();
    for (const row of this.rows) {
      if (row === except) continue;
      const id = row.querySelector('[data-extra]').value;
      used.set(id, (used.get(id) ?? 0) + 1);
    }
    return used;
  }

  /** Whether a variant can fill one more row: for sale, with stock left after `used`, and `picks` at `indexes`. */
  static fits(variant, picks, indexes, used) {
    const left = variant.stock === null ? Infinity : variant.stock - (used.get(String(variant.id)) ?? 0);
    return variant.available && left > 0 && indexes.every((index) => variant.options[index] === picks[index]);
  }

  /** Whether another row could find a variant in stock. */
  get canAdd() {
    const used = this.usage();
    return this.variants.some((variant) => VariantRows.fits(variant, this.settled, this.fixed, used));
  }

  /**
   * Adds a row at the end, on `picks` (values by option index) or else the last row's, or the template's own for the
   * first. Returns false, adding nothing, when no variant is left in stock.
   */
  add(picks = this.rows.at(-1) && this.picksOf(this.rows.at(-1))) {
    const holder = document.createElement('template');
    holder.innerHTML = this.template.innerHTML.replaceAll('[number]', String(this.rows.length + 1));
    const row = holder.content.firstElementChild;
    if (picks) {
      for (const select of selectsOf(row)) {
        const value = picks[Number(select.dataset.option)];
        for (const option of select.options) option.toggleAttribute('selected', option.value === value);
      }
    }
    this.list.append(row);
    if (this.settle(row)) return true;
    row.remove();
    return false;
  }

  /** Swaps the rows for one per entry of `picksList`, numbered from 1, as far as stock allows. */
  rebuild(picksList) {
    this.list.replaceChildren();
    for (const picks of picksList) if (!this.add(picks)) break;
  }

  /**
   * Puts a row on a variant in stock: the one its values pick, else the first that keeps the settled values and as
   * many of the row's first `keep` dropdowns as it can. Returns false when no variant is left.
   */
  settle(row, keep = selectsOf(row).length) {
    const selects = selectsOf(row);
    const order = selects.map((select) => Number(select.dataset.option));
    const picks = this.picksOf(row);
    const used = this.usage(row);
    const most = Math.min(keep, order.length);
    const tries = [order.length, ...Array.from({ length: most + 1 }, (_, index) => most - index)];
    let variant;
    for (const count of tries) {
      variant = this.variants.find((candidate) => VariantRows.fits(candidate, picks, [...this.fixed, ...order.slice(0, count)], used));
      if (variant) break;
    }
    if (!variant) return false;
    for (const select of selects) {
      const value = variant.options[Number(select.dataset.option)];
      if (select.value === value) continue;
      select.value = value;
      // ui-select redraws its button on the select's own input event; it doesn't bubble back here.
      select.dispatchEvent(new Event('input'));
    }
    row.querySelector('[data-extra]').value = String(variant.id);
    return true;
  }

  /** Turns off each value no variant in stock has, given a row's settled values, the dropdowns before it and the other rows. */
  mark() {
    for (const row of this.rows) {
      const picks = this.picksOf(row);
      const used = this.usage(row);
      const indexes = [...this.fixed];
      for (const select of selectsOf(row)) {
        const index = Number(select.dataset.option);
        for (const option of select.options) {
          option.disabled = !this.variants.some(
            (variant) => variant.options[index] === option.value && VariantRows.fits(variant, picks, indexes, used)
          );
        }
        indexes.push(index);
      }
    }
  }
}

/**
 * `<product-kit>`: Complete the kit. Each piece is a row whose dropdowns pick the variant its checkbox adds, and its
 * price follows. The kit button's count follows the ticked pieces and the buy row's quantity.
 */
class ProductKit extends HTMLElement {
  connectedCallback() {
    this.form = document.getElementById(this.dataset.form);
    this.pieces = new Map([...this.querySelectorAll('[data-row]')].map((row) => [row, new VariantRows(row)]));
    for (const piece of this.pieces.values()) piece.mark();
    this.addEventListener('change', this.onChange);
    this.form?.addEventListener('change', this.update);
    this.update();
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
    this.form?.removeEventListener('change', this.update);
  }

  onChange = (event) => {
    const select = event.target.closest('select[data-option]');
    const row = event.target.closest('[data-row]');
    const piece = row && this.pieces.get(row);
    if (select && piece) {
      piece.settle(row, selectsOf(row).indexOf(select) + 1);
      piece.mark();
      showPrice(row.querySelector('[data-price]'), piece.variantOf(row), this.dataset);
    }
    this.update();
  };

  update = () => {
    const label = this.querySelector('.product-kit__add .ui-button__label');
    if (!label) return;
    const count = quantityOf(this.form) + this.querySelectorAll('[data-extra]:checked').length;
    label.textContent = this.dataset.label.replace('[count]', String(count));
  };
}

/**
 * `<product-add-ons>`: Add to your order. Ticking an extra with options gives it a row of dropdowns, and Add another a
 * row more, copying the last; each row is one item. A row's remove button shows once there are two, and unticking the
 * extra clears its rows. The extra's price shows what its rows add up to.
 */
class ProductAddOns extends HTMLElement {
  connectedCallback() {
    this.extras = [...this.querySelectorAll('[data-add-on]')].map((card) => ({
      card,
      rows: card.querySelector('template[data-row-template]') ? new VariantRows(card, card.querySelector('[data-row-list]')) : null,
    }));
    this.addEventListener('change', this.onChange);
    this.addEventListener('click', this.onClick);
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
    this.removeEventListener('click', this.onClick);
  }

  extraOf(element) {
    const card = element.closest('[data-add-on]');
    return this.extras.find((extra) => extra.card === card);
  }

  onChange = (event) => {
    const extra = this.extraOf(event.target);
    if (!extra?.rows) return;
    if (event.target.matches('[data-add-on-toggle]')) {
      if (event.target.checked) extra.rows.add();
      else extra.rows.list.replaceChildren();
    } else if (event.target.matches('select[data-option]')) {
      const row = event.target.closest('[data-row]');
      extra.rows.settle(row, selectsOf(row).indexOf(event.target) + 1);
    } else {
      return;
    }
    this.refresh(extra);
  };

  onClick = (event) => {
    const button = event.target.closest('[data-add-row], [data-remove-row]');
    const extra = button && this.extraOf(button);
    if (!extra?.rows) return;
    const { rows } = extra;
    if (button.matches('[data-add-row]')) {
      rows.add();
      this.refresh(extra);
      const added = rows.rows.at(-1);
      (added?.querySelector('[data-select-trigger]:not([hidden])') ?? added?.querySelector('select'))?.focus();
      return;
    }
    // Rows number from 1, so they're drawn again without the one removed. Focus goes to the row now in its place.
    const row = button.closest('[data-row]');
    const place = rows.rows.indexOf(row);
    rows.rebuild(rows.rows.filter((other) => other !== row).map((other) => rows.picksOf(other)));
    this.refresh(extra);
    const next = rows.rows[Math.min(place, rows.rows.length - 1)];
    (next?.querySelector('[data-remove-row]:not([hidden])') ?? extra.card.querySelector('[data-add-row]')).focus();
  };

  /** Shows the extra's rows, their remove buttons and Add another as they apply, and its price. */
  refresh({ card, rows }) {
    const list = rows.rows;
    card.querySelector('[data-rows]').hidden = list.length === 0;
    for (const button of card.querySelectorAll('[data-remove-row]')) button.hidden = list.length < 2;
    card.querySelector('[data-add-row]').disabled = !rows.canAdd;
    rows.mark();
    const price = list.length > 0 ? list.reduce((sum, row) => sum + rows.variantOf(row).price, 0) : Number(card.dataset.price);
    card.querySelector('.ui-checkbox-field__trailing').textContent = this.dataset.priceLabel.replace(
      '[price]',
      money(price, this.dataset.currency)
    );
  }

  /** Each extra by product id: whether it's ticked, or its rows' values by option index. */
  get state() {
    return Object.fromEntries(
      this.extras.map(({ card, rows }) => [
        card.dataset.addOn,
        rows ? rows.rows.map((row) => rows.picksOf(row)) : card.querySelector('[data-extra]').checked,
      ])
    );
  }

  /** Ticks the extras that were and draws their rows again. Values the main item settles come from its new choice. */
  set state(saved) {
    for (const extra of this.extras) {
      const kept = saved[extra.card.dataset.addOn];
      if (!kept || kept.length === 0) continue;
      if (!extra.rows) {
        extra.card.querySelector('[data-extra]').checked = true;
        continue;
      }
      extra.card.querySelector('[data-add-on-toggle]').checked = true;
      extra.rows.rebuild(kept);
      this.refresh(extra);
    }
  }
}

/**
 * `<product-bundle>`: Bundle and save. Picking a pack sets the product form's quantity, and changing the quantity picks
 * the biggest pack it reaches, as the discount does, so any count can go to the cart; the picked pack's row shows that
 * count. Mix and match gives the count a row of dropdowns per item, starting on the chosen variant: a bigger count adds
 * rows copying the last, a smaller one drops rows from the end. Each pack shows its price per item and total, less its
 * saving; with Mix and match on, the picked pack's come from its rows' own prices. A pack bigger than the stock it
 * could draw on can't be picked.
 */
class ProductBundle extends HTMLElement {
  connectedCallback() {
    this.list = this.querySelector('[data-rows]');
    this.rows = new VariantRows(this, this.list);
    this.form = document.getElementById(this.dataset.form);
    this.addEventListener('change', this.onChange);
    this.form?.addEventListener('change', this.onQuantity);
    this.setCount(this.chosen.value);
    this.update();
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
    this.form?.removeEventListener('change', this.onQuantity);
  }

  /** The product form's quantity field, which the packs follow. */
  get field() {
    return this.form?.elements.namedItem('quantity') ?? null;
  }

  /** Sets the form's quantity, and lets its stepper enable or disable its buttons for it. */
  setCount(count) {
    if (!this.field) return;
    this.field.value = String(count);
    this.field.closest('quantity-input')?.validateQtyRules?.();
  }

  /** How many go to the cart: the form's quantity, or the picked pack's size without one. */
  get count() {
    return this.field ? quantityOf(this.form) : Number(this.chosen.value);
  }

  get packs() {
    return [...this.querySelectorAll('[data-pack] input[type="radio"]')];
  }

  get chosen() {
    return this.packs.find((pack) => pack.checked) ?? this.packs[0];
  }

  get mix() {
    return this.querySelector('[data-mix]')?.checked ?? false;
  }

  onChange = (event) => {
    const { target } = event;
    if (target.matches('select[data-option]')) {
      const row = target.closest('[data-row]');
      this.rows.settle(row, selectsOf(row).indexOf(target) + 1);
    } else if (target.matches('[data-pack] input')) {
      this.setCount(target.value);
    } else if (!target.matches('[data-mix]')) {
      return;
    }
    this.update();
  };

  /** A new quantity picks the biggest pack it reaches. */
  onQuantity = (event) => {
    if (event.target !== this.field) return;
    const count = this.count;
    const reached = this.packs.filter((pack) => !pack.disabled && Number(pack.value) <= count).at(-1) ?? this.packs[0];
    reached.checked = true;
    this.update();
  };

  /** The variant picked above. */
  get chosenVariant() {
    return this.rows.variants.find((variant) => String(variant.id) === this.dataset.variant);
  }

  /** How many items a pack can hold: the chosen variant's stock, or every variant's with Mix and match on. */
  get capacity() {
    const variants = this.mix ? this.rows.variants.filter((variant) => variant.available) : [this.chosenVariant];
    return variants.reduce((sum, variant) => sum + (variant.stock ?? Infinity), 0);
  }

  update() {
    for (const pack of this.packs) pack.disabled = Number(pack.value) > this.capacity;
    if (this.chosen.disabled) {
      this.packs[0].checked = true;
      this.setCount(this.packs[0].value);
    }
    const pack = this.chosen;
    const count = this.count;

    // The rows sit in the chosen pack, one per item while Mix and match is on.
    const want = this.mix ? count : 0;
    while (this.rows.rows.length > want) this.rows.rows.at(-1).remove();
    while (this.rows.rows.length < want) {
      if (!this.rows.add()) break;
    }
    pack.closest('[data-pack]').append(this.list);
    this.list.hidden = want === 0;
    this.rows.mark();

    for (const input of this.packs) {
      const percent = Number(input.dataset.percent);
      const amount = Number(input.dataset.amount);
      // The picked pack shows the count going to the cart, which can be more than the pack.
      const items = input === pack ? count : Number(input.value);
      // A fixed amount comes off each item, down to free. A percentage comes off a cart line as Shopify takes it: once,
      // off the line's total, to the cent. Rows on one variant share a line.
      const lines = new Map();
      const variants = this.mix && input === pack ? this.rows.rows.map((row) => this.rows.variantOf(row)) : Array(items).fill(this.chosenVariant);
      for (const variant of variants) {
        const line = lines.get(variant.id) ?? { subtotal: 0, count: 0 };
        lines.set(variant.id, { subtotal: line.subtotal + variant.price, count: line.count + 1 });
      }
      const saving = ({ subtotal, count }) => (amount > 0 ? Math.min(amount * count, subtotal) : Math.round((subtotal * percent) / 100));
      const total = [...lines.values()].reduce((sum, line) => sum + line.subtotal - saving(line), 0);
      const card = input.closest('[data-pack]');
      card.querySelector('[data-name]').textContent = this.dataset.buyLabel.replace('[count]', String(items));
      card.querySelector('[data-total]').textContent = money(total, this.dataset.currency);
      card.querySelector('[data-each]').textContent = this.dataset.eachLabel.replace(
        '[price]',
        money(Math.round(total / items), this.dataset.currency)
      );
    }
  }

  /** The pack, the count, whether Mix and match is on, and the rows' values by option index. */
  get state() {
    return { pack: this.chosen.value, count: this.count, mix: this.mix, rows: this.rows.rows.map((row) => this.rows.picksOf(row)) };
  }

  set state({ pack, count, mix, rows }) {
    const input = this.packs.find((candidate) => candidate.value === pack);
    if (input) input.checked = true;
    if (count) this.setCount(count);
    const toggle = this.querySelector('[data-mix]');
    if (toggle) toggle.checked = mix;
    if (mix) this.rows.rebuild(rows);
    this.update();
  }
}

if (!customElements.get('product-kit')) customElements.define('product-kit', ProductKit);
if (!customElements.get('product-add-ons')) customElements.define('product-add-ons', ProductAddOns);
if (!customElements.get('product-bundle')) customElements.define('product-bundle', ProductBundle);
