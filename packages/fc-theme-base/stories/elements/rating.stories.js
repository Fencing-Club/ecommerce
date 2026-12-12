import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/**
 * `snippets/ui-rating.liquid`: a product's star rating, five stars filled to the rating, then the rating and the
 * review count. Quick view uses the small size; the product page uses the medium one and links the count to the
 * reviews.
 */
export default {
  title: 'Elements/Rating',
  render: snippet('ui-rating'),
  args: { rating: 4.7, count: 88 },
};

export const Small = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Rated 4.7 out of 5' })).toBeVisible();
    await expect(canvas.getByText('88 reviews')).toBeVisible();
  },
};

export const LinkedCount = {
  args: { size: 'md', url: '#reviews' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '88 reviews' })).toHaveAttribute('href', '#reviews');
  },
};

export const OneReview = {
  args: { rating: 5, count: 1 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Rated 5.0 out of 5' })).toBeVisible();
    await expect(canvas.getByText('1 review')).toBeVisible();
  },
};

/** The reviews summary: the rating large, beside the stars over the review count. */
export const Large = {
  args: { rating: 4.8, count: 126, size: 'lg' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Rated 4.8 out of 5' })).toBeVisible();
    await expect(canvas.getByText('4.8')).toBeVisible();
    await expect(canvas.getByText('126 reviews')).toBeVisible();
  },
};

/** Between whole stars, the last star fills part of the way across its shape: 4.3 fills the fifth 30%. */
export const PartialStar = {
  args: { rating: 4.3, count: 7, size: 'md', url: '#reviews' },
  play: async ({ canvas }) => {
    const stars = canvas.getByRole('img', { name: 'Rated 4.3 out of 5' });
    await expect(stars.style.getPropertyValue('--rating')).toBe('4.3');
    await expect(canvas.getByText('4.3')).toBeVisible();
  },
};

/** A single review: only the stars. */
export const StarsOnly = {
  args: { rating: 4, count: 12, stars_only: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Rated 4.0 out of 5' })).toBeVisible();
    await expect(canvas.queryByText('4.0')).toBeNull();
    await expect(canvas.queryByText('12 reviews')).toBeNull();
  },
};
