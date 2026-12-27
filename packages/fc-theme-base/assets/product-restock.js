// Merchant Kit's signup, through the app proxy on the store's own domain. Shopify signs the request on its way to the
// app, which names the store. See apps/merchant-kit/docs/back-in-stock.md.

/**
 * `<product-restock>`: the back-in-stock form under a sold-out variant's buttons (`snippets/product-restock.liquid`).
 * It signs the email up with Merchant Kit for that variant, then swaps the form for a thank-you line.
 */
class ProductRestock extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('[data-restock-form]');
    this.message = this.querySelector('[data-restock-message]');
    if (!this.form) return;
    this.controller = new AbortController();
    this.form.addEventListener('submit', this.onSubmit);
    const input = this.form.querySelector('input[type="email"]');
    input.disabled = false;
    input.name = 'email';
    const options = this.closest('product-options');
    options?.addEventListener('change', (event) => {
      if (event.target.matches('[data-option-value-id]')) {
        this.controller.abort();
        this.hidden = true;
      }
    }, { signal: this.controller.signal });
    this.notifyPlacement();
    this.test = new URLSearchParams(location.search).get('mk_restock_test');
    if (this.test !== null) {
      input.value = 'signup-test@example.invalid';
      input.readOnly = true;
      this.querySelector('.product-restock__text').textContent = this.dataset.test;
      const button = this.form.querySelector('button');
      button.disabled = true;
      if (this.getClientRects().length && getComputedStyle(this).visibility === 'visible') {
        const signal = this.controller.signal;
        this.post(input, 'visible').catch(() => {
          if (!signal.aborted) this.fail(this.dataset.errorMessage);
        }).finally(() => { if (!signal.aborted) button.disabled = false; });
      }
    }
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.form?.removeEventListener('submit', this.onSubmit);
    this.notifyPlacement();
  }

  notifyPlacement() {
    document.dispatchEvent(new CustomEvent('mk:restock-native', { detail: { product: this.dataset.mkRestockNative } }));
  }

  async post(input, stage) {
    const path = /^\/?(apps|a|tools|community)\/([\w-]+)\/?$/.exec(this.dataset.proxy);
    if (!path) throw new Error('Invalid proxy path');
    const root = (window.Shopify?.routes?.root || '/').replace(/\/$/, '');
    const url = new URL(root + '/' + path[1] + '/' + path[2] + '/restock', location.origin);
    if (url.origin !== location.origin) throw new Error('Invalid storefront root');
    const body = { host: window.location.hostname, root: root || '/', locale: window.Shopify?.locale, product_id: this.dataset.mkRestockNative, variant_id: this.dataset.variantId, email: input.value.trim(), country: this.dataset.country };
    if (this.test !== null) Object.assign(body, { stage, test: this.test, theme_id: window.Shopify?.theme?.id });
    const response = await fetch(url.pathname, {
      method: 'POST', signal: this.controller.signal, redirect: 'error',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok || result?.ok !== true || (this.test !== null && result.stage !== stage)) throw new Error(result?.error);
  }

  onSubmit = async (event) => {
    event.preventDefault();
    const input = this.form.querySelector('input[type="email"]');
    const button = this.form.querySelector('button[type="submit"]');
    const signal = this.controller.signal;
    const choice = new URLSearchParams(location.search).get('variant');
    if (button.disabled || this.hidden || signal.aborted || button.getAttribute('aria-disabled') === 'true') return;
    if (choice && choice !== this.dataset.variantId) return this.fail(this.dataset.errorMessage);
    if (!input.checkValidity()) return this.fail(this.dataset.invalidMessage, input);

    this.clear(input);
    button.setAttribute('aria-disabled', 'true');
    button.classList.add('loading');
    button.querySelector('.loading__spinner')?.classList.remove('hidden');
    try {
      await this.post(input, 'submitted');
      if (signal.aborted || !this.isConnected) return;
      this.form.remove();
      this.message.textContent = this.test !== null ? this.dataset.tested : this.dataset.successMessage;
      this.message.focus();
      this.message.classList.remove('product-restock__message--error');
    } catch (error) {
      if (signal.aborted || !this.isConnected) return;
      if (error.message === 'invalid-email') return this.fail(this.dataset.invalidMessage, input);
      this.fail(this.dataset.errorMessage);
      this.message.focus();
    } finally {
      button.classList.remove('loading');
      button.removeAttribute('aria-disabled');
      button.querySelector('.loading__spinner')?.classList.add('hidden');
    }
  };

  fail(text, input) {
    this.message.textContent = text;
    this.message.classList.add('product-restock__message--error');
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', this.message.id);
      input.focus();
    }
  }

  clear(input) {
    this.message.textContent = '';
    this.message.classList.remove('product-restock__message--error');
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
}

if (!customElements.get('product-restock')) customElements.define('product-restock', ProductRestock);
