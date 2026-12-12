import { expect } from 'storybook/test';
import { assetUrl, snippet } from '../liquid.js';

const photo = (file) => `<img src="${assetUrl(file)}" alt="" loading="lazy" width="600" height="420">`;

/**
 * `snippets/ui-mega-card.liquid`: a picture card in the mega menu's Cards layout, with a title, View and a short line
 * of copy. The whole card is the link.
 */
export default {
  title: 'Components/Mega menu card',
  render: (args) =>
    `<div class="fc-mega" style="max-width: 40rem"><div class="fc-mega__cards">${snippet('ui-mega-card', {
      stylesheets: ['component-mega-menu.css'],
    })(args)}</div></div>`,
  args: { url: '#shoes', title: 'Shoes', image: photo('mega-footwear-shoes.jpg'), text: 'Grippy soles and lunge support.', compact: false, current: false },
};

export const Default = {
  play: async ({ canvas }) => {
    const card = canvas.getByRole('link', { name: /Shoes/ });
    await expect(card).toHaveAttribute('href', '#shoes');
    await expect(card).toHaveTextContent('View');
    await expect(card).toHaveTextContent('Grippy soles and lunge support.');
    await expect(card).not.toHaveAttribute('aria-current');
  },
};

/** Four or more cards in a row take the compact copy. */
export const Compact = {
  args: { url: '#scoring', title: 'Scoring systems', image: photo('mega-club-scoring.jpg'), text: 'FIE machines and repeaters.', compact: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /Scoring systems/ })).toHaveTextContent('FIE machines and repeaters.');
  },
};

/** The card for the page the shopper is on. */
export const Current = {
  args: { url: '#wheel-bags', title: 'Wheel bags', image: photo('mega-bags-wheel.jpg'), text: 'Rolling bags for a full kit.', current: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /Wheel bags/ })).toHaveAttribute('aria-current', 'page');
  },
};

/** Without a line of copy, the card is its photo and title. */
export const WithoutText = {
  args: { text: '' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /Shoes/ })).not.toHaveTextContent('Grippy');
  },
};
