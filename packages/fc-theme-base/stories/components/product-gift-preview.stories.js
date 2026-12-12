import { expect, fireEvent, waitFor } from 'storybook/test';
import { giftCardProduct } from '../fixtures.js';
import { loadModule, loadStylesheet, snippet } from '../liquid.js';

const product = giftCardProduct();

/** A day `offset` days from today, as a date field's yyyy-mm-dd. */
const localDay = (offset) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * `snippets/product-gift-preview.liquid`: a gift card's preview, in place of the product page's photos, beside the
 * Send as a gift checkbox it follows. Unticked, it says the card comes to the shopper by email. Ticked, it shows what
 * the recipient gets as the shopper fills in the fields.
 */
export default {
  title: 'Components/Product gift preview',
  loaders: [loadStylesheet('section-main-product.css'), loadStylesheet('section-gift-card.css'), loadModule('product-gift-recipient.js')],
  render: () => `
    <div style="display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 36rem); gap: 4rem; align-items: start">
      ${snippet('product-gift-preview')({ variant: product.selected_or_first_available_variant })}
      <form id="GiftPreviewForm" novalidate>${snippet('product-gift-recipient')({ form_id: 'GiftPreviewForm' })}</form>
    </div>`,
};

/** Unticked, the card comes to the shopper, who can pass it on. */
export const ForYou = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('What you get')).toBeVisible();
    await expect(canvas.getByText('$50')).toBeVisible();
    await expect(canvas.getByText('We email it to you right after checkout.')).toBeVisible();
    await expect(canvas.getByText('Forward it, print it or add it to Apple Wallet.')).toBeVisible();
  },
};

/**
 * Ticked, the preview fills in as the shopper types: the recipient's first name in the label, their full name, the
 * message, and when and where the card is emailed.
 */
export const SendingAsAGift = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Send as a gift' }));
    await expect(canvas.getByText('What they get')).toBeVisible();
    await expect(canvas.getByText('Emailed right after checkout')).toBeVisible();
    await expect(canvas.queryByText('We email it to you right after checkout.')).not.toBeVisible();

    await userEvent.type(canvas.getByRole('textbox', { name: 'Recipient email' }), 'sam@example.com');
    await expect(canvas.getByText('Emailed to sam@example.com right after checkout')).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: 'Recipient name' }), 'Sam Lee');
    await expect(canvas.getByText('What Sam gets')).toBeVisible();
    await expect(canvas.getByText('To Sam Lee')).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: 'Message' }), 'Happy birthday!');
    await expect(canvas.getByText('Happy birthday!')).toBeVisible();

    // A date field takes no typing here, so the story sets the day as the date picker would.
    fireEvent.input(canvas.getByLabelText('Send on'), { target: { value: localDay(7) } });
    await waitFor(() => expect(canvas.getByText(/^Emailed to sam@example\.com on [A-Z][a-z]{2} \d{1,2}$/)).toBeVisible());
  },
};

/** Unticking puts the preview back to the shopper's own card. */
export const UntickedAgain = {
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('checkbox', { name: 'Send as a gift' });
    await userEvent.click(toggle);
    await userEvent.type(canvas.getByRole('textbox', { name: 'Recipient name' }), 'Sam');
    await expect(canvas.getByText('What Sam gets')).toBeVisible();
    await userEvent.click(toggle);
    await expect(canvas.getByText('What you get')).toBeVisible();
    await expect(canvas.getByText('We email it to you right after checkout.')).toBeVisible();
  },
};
