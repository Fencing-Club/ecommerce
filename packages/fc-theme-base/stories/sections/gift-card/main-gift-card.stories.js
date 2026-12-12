import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { collectionMenu, giftCard } from '../../fixtures.js';
import { loadModule, loadStylesheet, section, shop } from '../../liquid.js';
import { storeSettings } from '../../templates.js';

// The page also holds the sheet Print gives, hidden on screen, so text checks look for the one a shopper sees.
const shown = (canvas, text) => {
  const matches = canvas.getAllByText(text).filter((element) => element.checkVisibility());
  if (matches.length !== 1) throw new Error(`${matches.length} visible matches for ${text}`);
  return matches[0];
};

const story = (changes, globals = {}) =>
  section('main-gift-card', {
    variables: { gift_card: giftCard(changes) },
    globals: { settings: storeSettings, routes: collectionMenu.routes, request: { page_type: 'gift_card' }, ...globals },
  });

/**
 * `sections/main-gift-card.liquid`, the page Shopify's gift card email links to, which `templates/gift_card.liquid`
 * renders: the card and the buyer's message on a dark hero, the code with Copy, Start shopping, Apple Wallet and Print,
 * four things to know, then Where to start with the first three Popular collections. Each story is a state on the Pen's
 * Recipient page boards.
 */
export default {
  title: 'Sections/Gift card/Recipient page',
  parameters: { layout: 'fullscreen' },
  loaders: [
    loadStylesheet('component-gift-card-face.css'),
    loadStylesheet('component-popular-tiles.css'),
    loadStylesheet('section-main-gift-card.css'),
    loadModule('gift-card-page.js'),
  ],
  render: story(),
};

export const SentAsAGift = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Here’s to your next bout, Sam.' })).toBeVisible();
    await expect(canvas.getByText('Balance: $50')).toBeInTheDocument();
    await expect(shown(canvas, 'To Sam Lee')).toBeVisible();
    await expect(shown(canvas, 'Happy birthday! See you at the club.')).toBeVisible();
    await expect(shown(canvas, 'GZ7K 4MPX 9QTR WH2D')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Copy gift card code' })).toBeVisible();
    await expect(canvas.getByText('At checkout, enter it under “Discount code or gift card.”')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Start shopping' })).toHaveAttribute('href', '/');
    await expect(canvas.getByRole('link', { name: 'Add to Apple Wallet' })).toHaveAttribute('href', '/gift_cards/1/pass');
    await expect(canvas.getByRole('button', { name: 'Print' })).toBeVisible();
  },
};

/** Four things to know, the last with the store's email from Settings > Store details. */
export const GoodToKnow = {
  play: async ({ canvas }) => {
    const tips = within(canvas.getByRole('list', { name: 'Good to know' })).getAllByRole('listitem');
    await expect(tips.map((tip) => tip.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Never expires Use it whenever you’re ready.',
      'Spend it over several orders What’s left stays on the card.',
      'Pay the rest your way If your order costs more, pay the difference at checkout.',
      `Questions about your card? ${shop.email}`,
    ]);
    await expect(canvas.getByRole('link', { name: shop.email })).toHaveAttribute('href', `mailto:${shop.email}`);
  },
};

export const WhereToStart = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Where to start' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop all gear' })).toHaveAttribute('href', '/collections/all');
    for (const name of ['Starter Kits', 'Clothing', 'Weapons']) await expect(canvas.getByRole('link', { name })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Masks' })).toBeNull();
  },
};

/** Bought for themselves: no name in the heading and no note. */
export const ForYourself = {
  render: story({ recipient: null, message: null }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Here’s to your next bout.' })).toBeVisible();
    await expect(canvas.queryByText(/^To /)).toBeNull();
    await expect(canvas.getByText('Spend it on anything, over as many orders as you like.')).toBeVisible();
  },
};

/** Copy puts the code on the clipboard without its spaces, then reads Copied and tells screen readers. */
export const CodeCopied = {
  play: async ({ canvas }) => {
    const writeText = fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await userEvent.click(canvas.getByRole('button', { name: 'Copy gift card code' }));
    await expect(writeText).toHaveBeenCalledWith('GZ7K4MPX9QTRWH2D');
    const status = canvas.getByRole('status');
    const button = within(canvas.getByRole('button', { name: /^Cop/ }));
    await expect(status).toHaveTextContent('Code copied.');
    await expect(button.getByText('Copied')).toBeVisible();
    await waitFor(() => expect(status).toBeEmptyDOMElement(), { timeout: 3000 });
    await expect(button.getByText('Copy')).toBeVisible();
  },
};

/** Print opens the browser's print dialog. */
export const Print = {
  play: async ({ canvas }) => {
    const print = fn();
    const original = window.print;
    window.print = print;
    await userEvent.click(canvas.getByRole('button', { name: 'Print' }));
    window.print = original;
    await expect(print).toHaveBeenCalledOnce();
  },
};

/** Some spent: the card shows what's left over its starting amount. */
export const PartlySpent = {
  render: story({ balance: 3250 }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Balance: $32.50 left of $50')).toBeInTheDocument();
    await expect(shown(canvas, 'Left of $50')).toBeVisible();
    await expect(shown(canvas, '$32.50')).toBeVisible();
  },
};

/** Nothing left: only the card, the heading and Start shopping, then Where to start. */
export const UsedUp = {
  render: story({ balance: 0 }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'You’ve spent it all.' })).toBeVisible();
    await expect(canvas.getByText('Balance: $0 left of $50')).toBeInTheDocument();
    await expect(canvas.queryByText('GZ7K 4MPX 9QTR WH2D')).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Print' })).toBeNull();
    await expect(canvas.queryByRole('list', { name: 'Good to know' })).toBeNull();
    await expect(canvas.queryByText('Happy birthday! See you at the club.')).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Start shopping' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Where to start' })).toBeVisible();
  },
};

/** Turned off in Shopify: the code is hidden, and the page asks them to email the store with the card's last four. */
export const TurnedOff = {
  render: story({ enabled: false }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'This gift card no longer works.' })).toBeVisible();
    await expect(canvas.getByText(/with the card ending in WH2D, and we’ll sort it out\./)).toBeVisible();
    await expect(canvas.getByRole('link', { name: shop.email })).toHaveAttribute('href', `mailto:${shop.email}`);
    await expect(canvas.queryByText('GZ7K 4MPX 9QTR WH2D')).toBeNull();
  },
};

/** Past its expiry date: the page says when it expired. */
export const Expired = {
  render: story({ expired: true, expires_on: '2026-05-03T12:00:00Z' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'This gift card has expired.' })).toBeVisible();
    await expect(canvas.getByText(/^It expired on May 3, 2026\. Email/)).toBeVisible();
    await expect(canvas.queryByText('GZ7K 4MPX 9QTR WH2D')).toBeNull();
  },
};

/** A card with an expiry date says when to use it by, in place of Never expires. */
export const HasAnExpiryDate = {
  render: story({ expires_on: '2027-05-03T12:00:00Z' }),
  play: async ({ canvas }) => {
    const tips = within(canvas.getByRole('list', { name: 'Good to know' }));
    await expect(tips.getByText('Use it by May 3, 2027')).toBeVisible();
    await expect(tips.getByText('It stops working after that day.')).toBeVisible();
    await expect(tips.queryByText('Never expires')).toBeNull();
  },
};

/** Without a store email, the page leaves out the email tip and the line asking them to write. */
export const NoStoreEmail = {
  render: story({ enabled: false }, { shop: { ...shop, email: '' } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'This gift card no longer works.' })).toBeVisible();
    await expect(canvas.queryByText(/sort it out/)).toBeNull();
  },
};
