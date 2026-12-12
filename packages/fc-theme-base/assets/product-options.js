/**
 * `<product-options>` wraps a product's option pickers, its add to cart form and what depends on the chosen variant.
 * Every option starts with a value. Picking another names it in the option's label, finds the variant and swaps in the
 * section's fresh markup for it, so price, stock and the button come from Liquid. It announces the variant with a
 * `product-options:variant` event, and the fresh markup with `product-options:render`, whose `detail.page` is the
 * whole fetched section for what sits outside it. With `data-update-url`, as on the product page, the address follows
 * the variant. Each element marked `data-keep-state`, such as the buy box's modules, gets back the `state` it had, so
 * the extras and rows a shopper set stay.
 */
class ProductOptions extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', this.onChange);
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
  }

  get variants() {
    try {
      return JSON.parse(this.querySelector('[data-product-variants]')?.textContent ?? '[]');
    } catch {
      return [];
    }
  }

  get pickers() {
    return [...this.querySelectorAll('fieldset[data-option-position]')];
  }

  onChange = (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.matches('[data-option-value-id]')) return;
    const picker = input.closest('fieldset');
    const label = picker?.querySelector('[data-option-selected]');
    if (label) label.textContent = input.dataset.optionLabel ?? input.value;

    // Each picker fills its option's position, which a hidden one-value picker keeps too.
    const chosen = [];
    for (const fieldset of this.pickers) {
      chosen[Number(fieldset.dataset.optionPosition) - 1] = fieldset.querySelector('input:checked')?.value;
    }
    if (this.pickers.length === 0 || chosen.length !== this.pickers.length || chosen.includes(undefined)) return;
    const variant = this.variants.find((candidate) => candidate.options.every((value, index) => value === chosen[index]));
    if (!variant) return;
    this.dispatchEvent(new CustomEvent('product-options:variant', { bubbles: true, detail: { variant } }));
    this.load(variant.id, input.id);
  };

  async load(variantId, focusId) {
    const address = new URL(this.dataset.url, window.location.origin);
    address.searchParams.set('variant', variantId);
    address.searchParams.set('section_id', this.dataset.section);
    this.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(address);
      if (!response.ok) throw new Error(`Loading the variant failed with ${response.status}`);
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const fresh = page.querySelector(`product-options[data-section="${this.dataset.section}"]`);
      if (!fresh) return;
      const kept = [...this.querySelectorAll('[data-keep-state]')].map((element) => [element.dataset.keepState, element.state]);
      this.innerHTML = fresh.innerHTML;
      for (const [key, state] of kept) {
        const element = this.querySelector(`[data-keep-state="${key}"]`);
        if (element && 'state' in element) element.state = state;
      }
      if (this.hasAttribute('data-update-url')) {
        const pageUrl = new URL(window.location.href);
        pageUrl.searchParams.set('variant', variantId);
        history.replaceState(history.state, '', pageUrl);
      }
      this.dispatchEvent(new CustomEvent('product-options:render', { bubbles: true, detail: { page } }));
      if (focusId) document.getElementById(focusId)?.focus();
    } catch {
      // The pickers still show the choice; the shopper can try again or open the product page.
    } finally {
      this.removeAttribute('aria-busy');
    }
  }
}

if (!customElements.get('product-options')) customElements.define('product-options', ProductOptions);
