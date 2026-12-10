import { expect, waitFor, within } from 'storybook/test';
import { loadScript, snippet } from '../liquid.js';

/**
 * `snippets/review-toolbar.liquid`: the filter chips and sort over the product page's review list. A chip only shows
 * when some reviews match it. The Reviews block's script applies them.
 */
export default {
  title: 'Components/Review toolbar',
  loaders: [loadScript('ui-select.js')],
  render: snippet('review-toolbar', { stylesheets: ['section-product-details.css'] }),
  args: {
    histogram: [
      { rating: 5, frequency: 104 },
      { rating: 4, frequency: 15 },
      { rating: 3, frequency: 4 },
      { rating: 2, frequency: 2 },
      { rating: 1, frequency: 1 },
    ],
    photos: true,
    sort: 'most_helpful',
  },
};

export const Default = {
  play: async ({ canvas }) => {
    const chips = within(canvas.getByRole('group', { name: 'Filter reviews' })).getAllByRole('button');
    await expect(chips.map((chip) => chip.textContent.trim())).toEqual(['All', 'With photos', '5 stars', '4 stars', '3 stars or less']);
    await expect(chips[0]).toHaveAttribute('aria-pressed', 'true');
    await expect(await waitFor(() => canvas.getByRole('combobox', { name: /Sort reviews/ }))).toHaveTextContent('Most helpful');
  },
};

/** Only five-star reviews and no photos: the other chips don't show. */
export const FewReviews = {
  args: {
    histogram: [
      { rating: 5, frequency: 3 },
      { rating: 4, frequency: 0 },
      { rating: 3, frequency: 0 },
      { rating: 2, frequency: 0 },
      { rating: 1, frequency: 0 },
    ],
    photos: false,
  },
  play: async ({ canvas }) => {
    const chips = within(canvas.getByRole('group', { name: 'Filter reviews' })).getAllByRole('button');
    await expect(chips.map((chip) => chip.textContent.trim())).toEqual(['All', '5 stars']);
  },
};
