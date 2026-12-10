import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

const row = (rating, frequency) => ({ rating, frequency, percentage: Math.round((frequency / 126) * 100) });

/**
 * `snippets/review-summary.liquid`: the left side of the product page's Reviews. Its eyebrow and heading, the average
 * rating, a bar for each star rating with how many reviews gave it, and Write a review.
 */
export default {
  title: 'Components/Review summary',
  render: snippet('review-summary', { stylesheets: ['section-product-details.css'] }),
  decorators: [(story) => `<div style="max-width: 34rem">${story()}</div>`],
  args: {
    label: 'Reviews',
    heading: 'What athletes say',
    rating: 4.8,
    count: 126,
    histogram: [row(5, 104), row(4, 15), row(3, 4), row(2, 2), row(1, 1)],
    can_write: true,
  },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Rated 4.8 out of 5' })).toBeVisible();
    await expect(canvas.getByText('126 reviews')).toBeVisible();
    await expect(canvas.getAllByRole('listitem').map((item) => item.querySelector('.visually-hidden').textContent)).toEqual([
      '5 stars: 104',
      '4 stars: 15',
      '3 stars: 4',
      '2 stars: 2',
      '1 star: 1',
    ]);
    await expect(canvas.getByRole('button', { name: 'Write a review' })).toBeVisible();
  },
};

/** Without the reviews app's block there's no form, so no Write a review. */
export const NoForm = {
  args: { can_write: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Write a review' })).toBeNull();
  },
};
