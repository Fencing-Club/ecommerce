/** A day `offset` days from the shopper's own today, as a date field's yyyy-mm-dd. */
const localDay = (offset) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * `<gift-recipient>`: a gift card's Send as a gift checkbox and recipient fields (`snippets/product-gift-recipient.liquid`).
 * Ticking the box shows the fields and turns them on, with the shopper's time zone offset, so the product form sends
 * them as the line's recipient properties; unticking turns them off, so the add leaves them all out. The message counts
 * its characters, and Send on runs from tomorrow to 90 days out in the shopper's own time zone. When the product form
 * checks the email before an add, a missing or malformed one shows its error under the field until it's fixed. An add
 * Shopify turns down for the email or the date, which it answers field by field, shows the error on that field.
 * `product-options.js` hands back its `state` when a variant loads, so the tick and what the shopper typed stay. Each
 * change announces the tick and the fields in a `gift-recipient:change` event, which the gift card's preview follows.
 */
class GiftRecipient extends HTMLElement {
  connectedCallback() {
    this.toggle = this.querySelector('[data-gift-recipient-toggle]');
    this.fields = this.querySelector('[data-gift-recipient-fields]');
    this.email = this.querySelector('[data-gift-recipient-email]');
    this.message = this.querySelector('[data-gift-recipient-message]');
    this.date = this.querySelector('[data-gift-recipient-date]');
    this.offset = this.querySelector('[data-gift-recipient-offset]');
    this.date.min = localDay(1);
    this.date.max = localDay(90);
    this.addEventListener('change', this.onChange);
    this.addEventListener('input', this.onChange);
    this.addEventListener('invalid', this.onInvalid, true);
    this.unsubscribe = subscribe(PUB_SUB_EVENTS.cartError, this.onCartError);
    this.refresh();
  }

  disconnectedCallback() {
    this.removeEventListener('change', this.onChange);
    this.removeEventListener('input', this.onChange);
    this.removeEventListener('invalid', this.onInvalid, true);
    this.unsubscribe();
  }

  /** The fields the add sends while the box is ticked, the time zone offset included. */
  get inputs() {
    return [...this.fields.querySelectorAll('input, textarea')];
  }

  /** Whether the box is ticked, and what the shopper typed in each field, by its name. */
  get state() {
    return {
      sending: this.toggle.checked,
      values: Object.fromEntries(this.inputs.filter((input) => input.type !== 'hidden').map((input) => [input.name, input.value])),
    };
  }

  /** Whether the box is ticked, and the recipient's name and email, the message and the send date, trimmed. */
  get details() {
    const value = (name) => this.fields.querySelector(`[name="properties[${name}]"]`)?.value.trim() ?? '';
    return { sending: this.toggle.checked, name: value('Recipient name'), email: value('Recipient email'), message: value('Message'), date: this.date.value };
  }

  set state({ sending, values }) {
    this.toggle.checked = sending;
    for (const input of this.inputs) {
      if (input.type !== 'hidden' && input.name in values) input.value = values[input.name];
    }
    this.refresh();
  }

  onChange = (event) => {
    if (event.target === this.toggle) this.open();
    if (event.target === this.message) this.count();
    if (event.target === this.date) {
      this.markDate();
      this.clearError(this.date);
    }
    if (event.target === this.email && this.email.validity.valid) this.clearError(this.email);
    this.announce();
  };

  /** The browser checks the email when the product form asks it to; a field it finds wrong says so itself. */
  onInvalid = (event) => {
    if (event.target !== this.email) return;
    event.preventDefault();
    this.showError(this.email, this.email.validity.valueMissing ? this.dataset.missing : this.dataset.invalid);
  };

  /** Shopify's answer to an add of this form's variant, such as { email: ['is invalid'] }. */
  onCartError = ({ source, productVariantId, errors }) => {
    const variant = this.closest('form')?.querySelector('[name="id"]')?.value;
    if (source !== 'product-form' || String(productVariantId) !== variant || !this.toggle.checked) return;
    if (!errors || typeof errors !== 'object') return;
    const wrong = [];
    if (errors.email) wrong.push([this.email, this.dataset.invalid]);
    if (errors.send_on) wrong.push([this.date, this.dataset.dateInvalid]);
    for (const [field, text] of wrong) this.showError(field, text);
    wrong[0]?.[0].focus();
  };

  refresh() {
    this.open();
    this.count();
    this.markDate();
    this.announce();
  }

  announce() {
    this.dispatchEvent(new CustomEvent('gift-recipient:change', { bubbles: true, detail: this.details }));
  }

  /** Shows the fields and turns them on while the box is ticked, or hides them and turns them off. */
  open() {
    const sending = this.toggle.checked;
    this.fields.hidden = !sending;
    for (const input of this.inputs) input.disabled = !sending;
    this.offset.value = String(new Date().getTimezoneOffset());
    if (!sending) {
      this.clearError(this.email);
      this.clearError(this.date);
    }
  }

  count() {
    const used = String(this.message.value.length);
    this.querySelector('[data-gift-recipient-count]').textContent = this.dataset.count.replace('[count]', used);
    this.querySelector('[data-gift-recipient-count-label]').textContent = this.dataset.countLabel.replace('[count]', used);
  }

  /** A date field can't show a placeholder, so the field's own placeholder shows while it's empty. */
  markDate() {
    this.date.toggleAttribute('data-empty', this.date.value === '');
  }

  /** Shows a field's error under it, which the field reads after its label. */
  showError(field, text) {
    const error = document.getElementById(`${field.id}-error`);
    error.querySelector('.ui-field__error-text').textContent = text;
    error.hidden = false;
    field.setAttribute('aria-invalid', 'true');
    this.describe(field, error, true);
  }

  clearError(field) {
    const error = document.getElementById(`${field.id}-error`);
    error.hidden = true;
    field.removeAttribute('aria-invalid');
    this.describe(field, error, false);
  }

  /** The ids a field reads after its label, with or without its error. */
  describe(field, error, withError) {
    const ids = new Set((field.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean));
    if (withError) ids.add(error.id);
    else ids.delete(error.id);
    if (ids.size) field.setAttribute('aria-describedby', [...ids].join(' '));
    else field.removeAttribute('aria-describedby');
  }
}

if (!customElements.get('gift-recipient')) customElements.define('gift-recipient', GiftRecipient);

/** Fills a translation's [name] placeholders, taking each value as it is. */
const fill = (template, values) => Object.entries(values).reduce((text, [key, value]) => text.replace(`[${key}]`, () => value), template);

/**
 * `<gift-card-preview>`: a gift card's preview (`snippets/product-gift-preview.liquid`). It follows `<gift-recipient>`:
 * unticked, it says the card comes to the shopper by email; ticked, it shows what the recipient gets, under their first
 * name, with their full name, the message and when it's emailed, as the shopper types them. When another amount loads, the card takes its amount from
 * the reloaded section.
 */
class GiftCardPreview extends HTMLElement {
  connectedCallback() {
    this.label = this.querySelector('[data-gift-preview-label]');
    this.amount = this.querySelector('[data-gift-preview-amount]');
    this.self = this.querySelector('[data-gift-preview-self]');
    this.recipient = this.querySelector('[data-gift-preview-recipient]');
    this.to = this.querySelector('[data-gift-preview-to]');
    this.message = this.querySelector('[data-gift-preview-message]');
    this.when = this.querySelector('[data-gift-preview-when]');
    document.addEventListener('gift-recipient:change', this.onRecipient);
    document.addEventListener('product-options:render', this.onRender);
    const form = document.querySelector('gift-recipient');
    if (form instanceof GiftRecipient) this.show(form.details);
  }

  disconnectedCallback() {
    document.removeEventListener('gift-recipient:change', this.onRecipient);
    document.removeEventListener('product-options:render', this.onRender);
  }

  onRecipient = (event) => this.show(event.detail);

  onRender = (event) => {
    const amount = event.detail?.page?.querySelector('[data-gift-preview-amount]');
    if (amount) this.amount.textContent = amount.textContent;
  };

  show({ sending, name, email, message, date }) {
    this.self.hidden = sending;
    this.recipient.hidden = !sending;
    if (!sending) {
      this.label.textContent = this.dataset.self;
      return;
    }
    const [first] = name.split(/\s+/);
    this.label.textContent = name ? fill(this.dataset.recipient, { name: first }) : this.dataset.someone;
    this.to.hidden = !name;
    this.to.textContent = name ? fill(this.dataset.to, { name }) : '';
    this.message.hidden = !message;
    this.message.textContent = message;
    const day = this.day(date);
    const template = email ? (day ? this.dataset.emailedToOn : this.dataset.emailedToNow) : day ? this.dataset.emailedOn : this.dataset.emailedNow;
    this.when.textContent = fill(template, { email, date: day });
  }

  /** A yyyy-mm-dd send date as a short day in the page's language, such as Dec 24, or nothing for no date. */
  day(value) {
    const [year, month, date] = value.split('-').map(Number);
    if (!year || !month || !date) return '';
    return new Intl.DateTimeFormat(document.documentElement.lang || undefined, { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, date));
  }
}

if (!customElements.get('gift-card-preview')) customElements.define('gift-card-preview', GiftCardPreview);
