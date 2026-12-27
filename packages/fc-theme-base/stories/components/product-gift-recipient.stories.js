import { expect, fireEvent, waitFor } from 'storybook/test';
import { loadModule, loadScript, loadStylesheet, snippet } from '../liquid.js';

// The $50 gift card the form adds.
const variantId = '96020';

// The recipient properties each add sent. A good add never hears back, so Add to cart keeps showing its progress.
const adds = [];

/**
 * Answers the gift card's adds as Shopify's cart would: an email it can't send to, or a send date past 90 days, comes
 * back as its field's error. Other adds go on to whatever answered before, such as another story's stand-in.
 */
const serveCart = () => {
  if (window.giftRecipientStoryFetch) return;
  window.giftRecipientStoryFetch = true;
  window.routes ??= { cart_add_url: '/cart/add', cart_url: '/cart' };
  const earlierFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.pathname !== '/cart/add' || init?.body?.get?.('id') !== variantId) return earlierFetch(input, init);
    const properties = Object.fromEntries([...init.body.entries()].filter(([name]) => name.startsWith('properties[')));
    adds.push(properties);
    const errors = {};
    if (properties['properties[Recipient email]'] === 'sam@club') errors.email = ['is invalid'];
    if (properties['properties[Send on]'] > localDay(90)) errors.send_on = ['Send on must be within 90 days from now'];
    if (Object.keys(errors).length === 0) return new Promise(() => {});
    return new Response(JSON.stringify({ status: 422, description: errors, errors, message: 'Validation failed' }), { status: 422 });
  };
};

/** A day `offset` days from today, as a date field's yyyy-mm-dd. */
const localDay = (offset) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const buyRow = snippet('product-buy-row');

/**
 * `snippets/product-gift-recipient.liquid`: a gift card's Send as a gift checkbox, in its product form above the buy
 * row. Ticking it opens the recipient fields, which go with the add as Shopify's recipient properties; unticked, the
 * add leaves them out and Shopify emails the card to the shopper. Add to cart checks the email first.
 */
export default {
  title: 'Components/Product gift recipient',
  loaders: [loadStylesheet('section-main-product.css'), loadScript('product-form.js'), loadModule('product-gift-recipient.js'), serveCart],
  render: (args) => `
    <product-form class="product-page__actions">
      <form id="GiftForm" novalidate>
        <input type="hidden" name="id" value="${variantId}">
        ${snippet('product-gift-recipient')(args)}
        ${buyRow({ product: { title: 'Fencing Club gift card' }, variant: { available: true }, form_id: 'GiftForm', quantity_id: 'GiftQuantity' })}
      </form>
      <p class="product-page__error product-form__error-message-wrapper" role="alert" hidden><span class="product-form__error-message"></span></p>
    </product-form>`,
  args: { form_id: 'GiftForm' },
  decorators: [(story) => `<div style="max-width: 40rem">${story()}</div>`],
};

/** Unticked, the recipient fields stay closed and the add sends none of them. */
export const GiftCard = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('checkbox', { name: 'Send as a gift' })).not.toBeChecked();
    await expect(canvas.queryByRole('textbox', { name: 'Recipient email' })).toBeNull();
    const before = adds.length;
    await userEvent.click(canvas.getByRole('button', { name: 'Add to cart' }));
    await waitFor(() => expect(adds).toHaveLength(before + 1));
    await expect(adds.at(-1)).toEqual({});
  },
};

/**
 * Ticked, the recipient fields open: the message counts its characters, and Send on runs from tomorrow to 90 days out,
 * saying to leave it blank to send right after checkout. The add sends them with Shopify's flag and the time zone.
 */
export const SendingAsAGift = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Send as a gift' }));
    const email = canvas.getByRole('textbox', { name: 'Recipient email' });
    await expect(email).toBeRequired();
    await userEvent.type(email, 'sam@example.com');
    await userEvent.type(canvas.getByRole('textbox', { name: 'Recipient name' }), 'Sam Lee');
    const message = canvas.getByRole('textbox', { name: 'Message' });
    await expect(canvas.getByText('0/200')).toBeVisible();
    await userEvent.type(message, 'Happy birthday! See you at the club.');
    await expect(canvas.getByText('36/200')).toBeVisible();
    await expect(message).toHaveAccessibleDescription('36 of 200 characters');

    const date = canvas.getByLabelText('Send on');
    await expect(date).toHaveAttribute('min', localDay(1));
    await expect(date).toHaveAttribute('max', localDay(90));
    await expect(date).toHaveAccessibleDescription('Leave blank to send it right after checkout.');
    await expect(canvas.getByText('Pick a date')).toBeVisible();
    date.value = localDay(12);
    await fireEvent.input(date);
    await expect(canvas.queryByText('Pick a date')).not.toBeVisible();

    const before = adds.length;
    await userEvent.click(canvas.getByRole('button', { name: 'Add to cart' }));
    await waitFor(() => expect(adds).toHaveLength(before + 1));
    await expect(adds.at(-1)).toEqual({
      'properties[__shopify_send_gift_card_to_recipient]': 'true',
      'properties[Recipient email]': 'sam@example.com',
      'properties[Recipient name]': 'Sam Lee',
      'properties[Message]': 'Happy birthday! See you at the club.',
      'properties[Send on]': localDay(12),
      'properties[__shopify_offset]': String(new Date().getTimezoneOffset()),
    });
  },
};

/** Unticking the box takes the recipient out of the add, and ticking it again brings back what was typed. */
export const Unticked = {
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('checkbox', { name: 'Send as a gift' });
    await userEvent.click(toggle);
    await userEvent.type(canvas.getByRole('textbox', { name: 'Recipient email' }), 'sam@example.com');
    await userEvent.click(toggle);
    await expect(canvas.queryByRole('textbox', { name: 'Recipient email' })).toBeNull();
    await userEvent.click(toggle);
    await expect(canvas.getByRole('textbox', { name: 'Recipient email' })).toHaveValue('sam@example.com');
    await userEvent.click(toggle);

    const before = adds.length;
    await userEvent.click(canvas.getByRole('button', { name: 'Add to cart' }));
    await waitFor(() => expect(adds).toHaveLength(before + 1));
    await expect(adds.at(-1)).toEqual({});
  },
};

/**
 * Add to cart checks the email first: without one, the field says so and takes focus, and nothing is added. A
 * malformed one says to enter a valid email, and the error goes once the email is fixed.
 */
export const RecipientEmailMissing = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Send as a gift' }));
    const before = adds.length;
    const add = canvas.getByRole('button', { name: 'Add to cart' });
    await userEvent.click(add);
    const email = canvas.getByRole('textbox', { name: 'Recipient email' });
    await expect(email).toBeInvalid();
    await expect(email).toHaveFocus();
    await expect(email).toHaveAccessibleDescription('Enter the recipient’s email');
    await expect(canvas.getByText('Enter the recipient’s email')).toBeVisible();

    await userEvent.type(email, 'sam@');
    await userEvent.click(add);
    await expect(email).toHaveAccessibleDescription('Enter a valid email address');
    await expect(adds).toHaveLength(before);

    await userEvent.type(email, 'example.com');
    await expect(email).toBeValid();
    await expect(email).not.toHaveAttribute('aria-describedby');
    await expect(canvas.queryByText('Enter a valid email address')).not.toBeVisible();
  },
};

/**
 * An email the browser takes but Shopify can't send to, or a send date past 90 days, comes back from Shopify as its
 * field's error, on the field, with focus on the first.
 */
export const ShopifyTurnsDownTheAdd = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Send as a gift' }));
    const email = canvas.getByRole('textbox', { name: 'Recipient email' });
    await userEvent.type(email, 'sam@club');
    const date = canvas.getByLabelText('Send on');
    date.value = localDay(120);
    await fireEvent.input(date);
    await userEvent.click(canvas.getByRole('button', { name: 'Add to cart' }));

    await waitFor(() => expect(email).toHaveAccessibleDescription('Enter a valid email address'));
    await expect(email).toHaveFocus();
    await expect(date).toBeInvalid();
    await expect(canvas.getByText('Pick a date in the next 90 days')).toBeVisible();
    await expect(canvas.getByRole('alert', { hidden: true })).not.toBeVisible();

    date.value = localDay(30);
    await fireEvent.input(date);
    await expect(canvas.queryByText('Pick a date in the next 90 days')).not.toBeVisible();
  },
};
