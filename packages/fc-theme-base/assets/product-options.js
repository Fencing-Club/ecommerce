/**
 * `<product-options>` wraps a product's option pickers, its add to cart form and what depends on the chosen variant.
 * Every option starts with a value. Picking another names it in the option's label, finds the variant and swaps in the
 * section's fresh markup for it, so price, stock and the button come from Liquid. It announces the variant with a
 * `product-options:variant` event, and the fresh markup with `product-options:render`, whose `detail.page` is the
 * whole fetched section for what sits outside it. With `data-update-url`, as on the product page, the address follows
 * the variant. Each element marked `data-keep-state`, such as the buy box's modules, gets back the `state` it had, so
 * the extras and rows a shopper set stay.
 *
 * Pointing at, touching or tabbing to an option starts fetching the variant it would pick, so the markup is often in
 * hand by the time the shopper picks it. Each variant's markup is kept until the cart changes, since the buy box shows
 * the cart's rewards, and a response that arrives after a later pick is left unused.
 */
class ProductOptions extends HTMLElement {
  sections = new Map();

  connectedCallback() {
    this.addEventListener('change', this.onChange);
    this.addEventListener('pointerover', this.onReach);
    this.addEventListener('focusin', this.onReach);
    this.addEventListener('touchstart', this.onReach, { passive: true });
    if (typeof subscribe === 'function') {
      this.unsubscribe = subscribe(PUB_SUB_EVENTS.cartUpdate, () => this.sections.clear());
    }
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
    this.removeEventListener('pointerover', this.onReach);
    this.removeEventListener('focusin', this.onReach);
    this.removeEventListener('touchstart', this.onReach);
    clearTimeout(this.reachTimer);
    this.unsubscribe?.();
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

  /** The variant that picking this option's value would choose, with the other options as they are. */
  variantFor(input) {
    // Each picker fills its option's position, which a hidden one-value picker keeps too.
    const chosen = [];
    for (const fieldset of this.pickers) {
      const value = fieldset.contains(input) ? input.value : fieldset.querySelector('input:checked')?.value;
      chosen[Number(fieldset.dataset.optionPosition) - 1] = value;
    }
    if (this.pickers.length === 0 || chosen.length !== this.pickers.length || chosen.includes(undefined)) return undefined;
    return this.variants.find((candidate) => candidate.options.every((value, index) => value === chosen[index]));
  }

  onReach = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest('label')?.control ?? target;
    clearTimeout(this.reachTimer);
    if (!(control instanceof HTMLInputElement) || !control.matches('[data-option-value-id]') || control.checked) return;
    const variant = this.variantFor(control);
    if (!variant) return;
    // A pointer sweeping across the options fetches only the one it rests on.
    if (event.type === 'pointerover') this.reachTimer = setTimeout(() => this.fetchSection(variant.id), 80);
    else this.fetchSection(variant.id);
  };

  onChange = (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.matches('[data-option-value-id]')) return;
    const picker = input.closest('fieldset');
    const label = picker?.querySelector('[data-option-selected]');
    if (label) label.textContent = input.dataset.optionLabel ?? input.value;

    const variant = this.variantFor(input);
    if (!variant) return;
    this.dispatchEvent(new CustomEvent('product-options:variant', { bubbles: true, detail: { variant } }));
    this.load(variant.id, input.id);
  };

  /** The section's markup for a variant, fetched once and kept. A failed fetch isn't kept, so the next try fetches again. */
  fetchSection(variantId) {
    if (!this.sections.has(variantId)) {
      const address = new URL(this.dataset.url, window.location.origin);
      address.searchParams.set('variant', variantId);
      address.searchParams.set('section_id', this.dataset.section);
      const request = fetch(address).then((response) => {
        if (!response.ok) throw new Error(`Loading the variant failed with ${response.status}`);
        return response.text();
      });
      request.catch(() => {
        if (this.sections.get(variantId) === request) this.sections.delete(variantId);
      });
      this.sections.set(variantId, request);
    }
    return this.sections.get(variantId);
  }

  async load(variantId, focusId) {
    this.latest = variantId;
    this.setAttribute('aria-busy', 'true');
    try {
      const markup = await this.fetchSection(variantId);
      if (this.latest !== variantId) return;
      const page = new DOMParser().parseFromString(markup, 'text/html');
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
      if (this.latest === variantId) this.removeAttribute('aria-busy');
    }
  }
}

if (!customElements.get('product-options')) customElements.define('product-options', ProductOptions);
