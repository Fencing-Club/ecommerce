// Merchant Kit's signup, through the app proxy on the store's own domain. Shopify signs the request on its way to the
// app, which names the store. See apps/merchant-kit/docs/back-in-stock.md.
const SIGNUP_PATH = 'apps/merchant-kit/restock';

/**
 * `<product-restock>`: the back-in-stock form under a sold-out variant's buttons (`snippets/product-restock.liquid`).
 * It signs the email up with Merchant Kit for that variant, then swaps the form for a thank-you line.
 */
class ProductRestock extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('[data-restock-form]');
    this.message = this.querySelector('[data-restock-message]');
    this.form?.addEventListener('submit', this.onSubmit);
  }

  disconnectedCallback() {
    this.form?.removeEventListener('submit', this.onSubmit);
  }

  onSubmit = async (event) => {
    event.preventDefault();
    const input = this.form.querySelector('input[type="email"]');
    const button = this.form.querySelector('button[type="submit"]');
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (!input.checkValidity()) return this.fail(this.dataset.invalidMessage, input);

    this.clear(input);
    button.setAttribute('aria-disabled', 'true');
    button.classList.add('loading');
    button.querySelector('.loading__spinner')?.classList.remove('hidden');
    try {
      const response = await fetch(`${window.Shopify?.routes?.root ?? '/'}${SIGNUP_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ variant_id: this.dataset.variantId, email: input.value.trim() }),
      });
      if (!response.ok) {
        const { error } = await response.json().catch(() => ({}));
        if (error === 'invalid-email') return this.fail(this.dataset.invalidMessage, input);
        throw new Error(`Merchant Kit refused the signup: ${error ?? response.status}`);
      }
      this.form.remove();
      this.message.textContent = this.dataset.successMessage;
      this.message.classList.remove('product-restock__message--error');
    } catch {
      this.fail(this.dataset.errorMessage);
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
